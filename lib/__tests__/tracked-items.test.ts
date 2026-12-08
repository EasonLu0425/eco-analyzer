import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { runMigrations } from '@/lib/db'
import {
  applyTrackingRun, dropItem, getActiveItems, getRecentlyClosed, getTimeline,
  parseItemUpdates, parseNewItems, setPinned,
} from '@/lib/tracked-items'
import { MAX_ACTIVE_ITEMS, MAX_NEW_PER_RUN } from '@/lib/tracked-constants'

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `標題 ${id}`,
  kind: 'event',
  why: '會影響輝達供應鏈',
  nextTrigger: '董事會公布新任 CEO',
  resolution: '新任 CEO 就任',
  importance: 2,
  source: `來源標題 ${id}`,
  ...over,
})

const upd = (id: string, action: string, note = '有新進展', source = `進展 ${id}`) => ({ id, action, note, source })

/** Opens item-01..item-NN in batches of MAX_NEW_PER_RUN, one batch per day from 2026-11-10. */
function seed(db: Database.Database, count: number, importance: (n: number) => number = () => 2): void {
  for (let i = 0; i < count; i += MAX_NEW_PER_RUN) {
    const size = Math.min(MAX_NEW_PER_RUN, count - i)
    const batch = Array.from({ length: size }, (_, k) => {
      const n = i + k + 1
      return item(`item-${String(n).padStart(2, '0')}`, { importance: importance(n) })
    })
    applyTrackingRun(`2026-11-${10 + i / MAX_NEW_PER_RUN}`, { newItems: batch }, db)
  }
}

describe('parseNewItems', () => {
  it('accepts a valid item and trims its text', () => {
    const [out] = parseNewItems([item('nvidia-ceo', { why: '  原因  ' })])
    expect(out).toMatchObject({ id: 'nvidia-ceo', kind: 'event', importance: 2, why: '原因' })
  })

  it('rejects ids that are not lowercase slugs', () => {
    for (const id of ['Bad Id', 'UPPER', '-lead', 'trail-', 'a--b', '', 'x'.repeat(49)]) {
      expect(() => parseNewItems([item(id)])).toThrow(/id/)
    }
  })

  it('rejects an id that is one of the fixed watch signals', () => {
    expect(() => parseNewItems([item('hyperscaler-capex')])).toThrow(/watch signal/)
  })

  it('rejects unknown kinds and out-of-range or non-integer importance', () => {
    expect(() => parseNewItems([item('a-b', { kind: 'rumor' })])).toThrow(/kind/)
    for (const importance of [0, 4, 2.5, '2', null]) {
      expect(() => parseNewItems([item('a-b', { importance })])).toThrow(/importance/)
    }
  })

  it('requires non-empty, bounded text fields', () => {
    for (const field of ['title', 'why', 'nextTrigger', 'resolution', 'source']) {
      expect(() => parseNewItems([item('a-b', { [field]: '  ' })])).toThrow(new RegExp(field))
      expect(() => parseNewItems([item('a-b', { [field]: 'x'.repeat(201) })])).toThrow(new RegExp(field))
    }
  })

  it('rejects duplicate ids, non-arrays and too many new items at once', () => {
    expect(() => parseNewItems([item('a-b'), item('a-b')])).toThrow(/duplicate/)
    expect(() => parseNewItems('x')).toThrow()
    expect(() => parseNewItems([null])).toThrow()
    const many = Array.from({ length: MAX_NEW_PER_RUN + 1 }, (_, i) => item(`item-${i}`))
    expect(() => parseNewItems(many)).toThrow(/at most/)
  })
})

describe('parseItemUpdates', () => {
  it('accepts update, resolve and reopen', () => {
    const out = parseItemUpdates([upd('a-b', 'update'), upd('c-d', 'resolve'), upd('e-f', 'reopen')])
    expect(out.map(u => u.action)).toEqual(['update', 'resolve', 'reopen'])
  })

  it('rejects unknown actions, empty notes, missing or oversized sources, and duplicate ids', () => {
    expect(() => parseItemUpdates([upd('a-b', 'delete')])).toThrow(/action/)
    expect(() => parseItemUpdates([upd('a-b', 'update', ' ')])).toThrow(/note/)
    expect(() => parseItemUpdates([{ id: 'a-b', action: 'update', note: 'x' }])).toThrow(/source/)
    expect(() => parseItemUpdates([upd('a-b', 'update', 'x', 'y'.repeat(201))])).toThrow(/source/)
    expect(() => parseItemUpdates([upd('a-b', 'update'), upd('a-b', 'resolve')])).toThrow(/duplicate/)
  })
})

describe('applyTrackingRun', () => {
  let db: Database.Database
  beforeEach(() => {
    db = new Database(':memory:')
    runMigrations(db)
  })

  it('opens a new item as active with its opening note on the timeline', () => {
    const res = applyTrackingRun('2026-11-20', { newItems: [item('nvidia-ceo')] }, db)
    expect(res.opened).toEqual(['nvidia-ceo'])
    expect(getActiveItems(db)).toHaveLength(1)
    expect(getActiveItems(db)[0]).toMatchObject({
      id: 'nvidia-ceo', status: 'active', openedDate: '2026-11-20', lastUpdateDate: '2026-11-20',
      pinned: false, importance: 2, closedDate: null, closeReason: null,
    })
    expect(getTimeline('nvidia-ceo', db)).toEqual([
      { date: '2026-11-20', note: '會影響輝達供應鏈', source: '來源標題 nvidia-ceo' },
    ])
  })

  it('treats a missing or empty run as a no-op', () => {
    expect(applyTrackingRun('2026-11-20', {}, db)).toMatchObject({ opened: [], updated: [], resolved: [], dropped: [], rejected: [] })
  })

  it('rejects a malformed date', () => {
    expect(() => applyTrackingRun('2026-1-5', {}, db)).toThrow(/date/)
    expect(() => applyTrackingRun('2026-02-31', {}, db)).toThrow(/date/)
  })

  it('refreshes the last update and latest note, and ignores the same source twice', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('nvidia-ceo')] }, db)
    const run = { updates: [upd('nvidia-ceo', 'update', '董事會開會', 'S1')] }
    expect(applyTrackingRun('2026-11-21', run, db).updated).toEqual(['nvidia-ceo'])
    expect(applyTrackingRun('2026-11-21', run, db).updated).toEqual([])
    expect(getTimeline('nvidia-ceo', db)).toHaveLength(2)
    expect(getActiveItems(db)[0]).toMatchObject({ lastUpdateDate: '2026-11-21', latestNote: '董事會開會', latestSource: 'S1' })
  })

  it('does not move the last update date backwards when an older date is replayed', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('nvidia-ceo')] }, db)
    applyTrackingRun('2026-11-18', { updates: [upd('nvidia-ceo', 'update')] }, db)
    expect(getActiveItems(db)[0].lastUpdateDate).toBe('2026-11-20')
  })

  it('resolves an item with a reason and moves it to the closed list', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('nvidia-ceo')] }, db)
    const res = applyTrackingRun('2026-11-22', { updates: [upd('nvidia-ceo', 'resolve', '新任 CEO 已就任')] }, db)
    expect(res.resolved).toEqual(['nvidia-ceo'])
    expect(getActiveItems(db)).toEqual([])
    expect(getRecentlyClosed(10, db)[0]).toMatchObject({
      id: 'nvidia-ceo', status: 'resolved', closedDate: '2026-11-22', closeReason: '新任 CEO 已就任',
    })
    expect(getTimeline('nvidia-ceo', db).at(-1)).toMatchObject({ date: '2026-11-22', note: '新任 CEO 已就任' })
  })

  it('rejects updates to unknown or closed items without failing the run', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('nvidia-ceo'), item('oracle-debt')] }, db)
    applyTrackingRun('2026-11-21', { updates: [upd('nvidia-ceo', 'resolve')] }, db)
    const res = applyTrackingRun('2026-11-22', {
      updates: [upd('nvidia-ceo', 'update'), upd('ghost-item', 'update'), upd('oracle-debt', 'update')],
    }, db)
    expect(res.updated).toEqual(['oracle-debt'])
    expect(res.rejected).toEqual([
      { id: 'nvidia-ceo', reason: expect.stringMatching(/not active/) },
      { id: 'ghost-item', reason: expect.stringMatching(/unknown/) },
    ])
  })

  it('reopens a closed item, and rejects reopening one that is already active', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('nvidia-ceo'), item('oracle-debt')] }, db)
    applyTrackingRun('2026-11-21', { updates: [upd('nvidia-ceo', 'resolve')] }, db)
    const res = applyTrackingRun('2026-11-25', { updates: [upd('nvidia-ceo', 'reopen', '調查有新進展'), upd('oracle-debt', 'reopen')] }, db)
    expect(res.reopened).toEqual(['nvidia-ceo'])
    expect(res.rejected).toEqual([{ id: 'oracle-debt', reason: expect.stringMatching(/already active/) }])
    expect(getActiveItems(db).find(i => i.id === 'nvidia-ceo')).toMatchObject({
      status: 'active', closedDate: null, closeReason: null, lastUpdateDate: '2026-11-25',
    })
  })

  it('does not let a new item reuse the id of a tracked or closed one', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('nvidia-ceo'), item('oracle-debt')] }, db)
    applyTrackingRun('2026-11-21', { updates: [upd('oracle-debt', 'resolve')] }, db)
    const res = applyTrackingRun('2026-11-22', { newItems: [item('nvidia-ceo'), item('oracle-debt')] }, db)
    expect(res.opened).toEqual([])
    expect(res.rejected).toEqual([
      { id: 'nvidia-ceo', reason: expect.stringMatching(/already tracked/) },
      { id: 'oracle-debt', reason: expect.stringMatching(/reopen/) },
    ])
  })

  it('writes nothing when any entry in the run is malformed', () => {
    expect(() => applyTrackingRun('2026-11-20', { newItems: [item('good-one'), item('Bad Id')] }, db)).toThrow(/id/)
    expect(getActiveItems(db)).toEqual([])
    expect(() => applyTrackingRun('2026-11-20', { newItems: [item('good-one')], updates: [{ id: 'good-one' }] }, db)).toThrow()
    expect(getActiveItems(db)).toEqual([])
  })

  describe('stale items', () => {
    it('keeps an item for 14 days without news and drops it on day 15', () => {
      applyTrackingRun('2026-11-09', { newItems: [item('old-thing')] }, db)
      expect(applyTrackingRun('2026-11-23', {}, db).dropped).toEqual([])
      expect(getActiveItems(db)).toHaveLength(1)
      const res = applyTrackingRun('2026-11-24', {}, db)
      expect(res.dropped).toEqual([{ id: 'old-thing', reason: expect.stringMatching(/stale/) }])
      expect(getRecentlyClosed(10, db)[0]).toMatchObject({ id: 'old-thing', status: 'dropped', closedDate: '2026-11-24' })
    })

    it('never drops a pinned item for being stale', () => {
      applyTrackingRun('2026-11-01', { newItems: [item('old-thing')] }, db)
      setPinned('old-thing', true, db)
      applyTrackingRun('2026-12-31', {}, db)
      expect(getActiveItems(db)[0]).toMatchObject({ id: 'old-thing', pinned: true })
    })

    it('applies updates before the stale check so a refreshed item survives', () => {
      applyTrackingRun('2026-11-01', { newItems: [item('old-thing')] }, db)
      const res = applyTrackingRun('2026-11-20', { updates: [upd('old-thing', 'update')] }, db)
      expect(res.dropped).toEqual([])
      expect(getActiveItems(db)).toHaveLength(1)
    })
  })

  describe('the active cap', () => {
    it('evicts the lowest importance item first when full', () => {
      seed(db, MAX_ACTIVE_ITEMS, n => (n === 5 ? 1 : 2))
      const res = applyTrackingRun('2026-11-14', { newItems: [item('fresh-one')] }, db)
      expect(res.opened).toEqual(['fresh-one'])
      expect(res.dropped).toEqual([{ id: 'item-05', reason: expect.stringMatching(/evict/) }])
      expect(getActiveItems(db)).toHaveLength(MAX_ACTIVE_ITEMS)
    })

    it('breaks importance ties by evicting the least recently updated item', () => {
      seed(db, MAX_ACTIVE_ITEMS)
      const res = applyTrackingRun('2026-11-14', { newItems: [item('fresh-one')] }, db)
      expect(res.dropped.map(d => d.id)).toEqual(['item-01'])
    })

    it('rejects a newcomer that matters less than everything already tracked', () => {
      seed(db, MAX_ACTIVE_ITEMS)
      const res = applyTrackingRun('2026-11-14', { newItems: [item('minor-one', { importance: 1 })] }, db)
      expect(res.opened).toEqual([])
      expect(res.rejected).toEqual([{ id: 'minor-one', reason: expect.stringMatching(/cap full/) }])
      expect(getActiveItems(db)).toHaveLength(MAX_ACTIVE_ITEMS)
    })

    it('never evicts pinned items, so a fully pinned list rejects newcomers', () => {
      seed(db, MAX_ACTIVE_ITEMS)
      for (const i of getActiveItems(db)) setPinned(i.id, true, db)
      const res = applyTrackingRun('2026-11-14', { newItems: [item('fresh-one', { importance: 3 })] }, db)
      expect(res.rejected).toEqual([{ id: 'fresh-one', reason: expect.stringMatching(/pinned/) }])
    })

    it('frees slots from stale items before evicting anything useful', () => {
      seed(db, MAX_ACTIVE_ITEMS)
      const res = applyTrackingRun('2026-11-26', { newItems: [item('fresh-one')] }, db)
      expect(res.opened).toEqual(['fresh-one'])
      expect(res.dropped.length).toBeGreaterThan(0)
      expect(res.dropped.every(d => /stale/.test(d.reason))).toBe(true)
    })

    it('applies the same cap when reopening a closed item', () => {
      seed(db, MAX_ACTIVE_ITEMS - 1)
      applyTrackingRun('2026-11-14', { newItems: [item('minor-one', { importance: 1 })] }, db)
      applyTrackingRun('2026-11-14', { updates: [upd('minor-one', 'resolve')] }, db)
      applyTrackingRun('2026-11-14', { newItems: [item('filler-one')] }, db)
      const res = applyTrackingRun('2026-11-15', { updates: [upd('minor-one', 'reopen')] }, db)
      expect(res.reopened).toEqual([])
      expect(res.rejected).toEqual([{ id: 'minor-one', reason: expect.stringMatching(/cap full/) }])
    })
  })
})

describe('manual controls and queries', () => {
  let db: Database.Database
  beforeEach(() => {
    db = new Database(':memory:')
    runMigrations(db)
  })

  it('orders active items by importance, then most recent update', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('low-one', { importance: 1 }), item('high-old', { importance: 3 })] }, db)
    applyTrackingRun('2026-11-21', { newItems: [item('high-new', { importance: 3 })] }, db)
    expect(getActiveItems(db).map(i => i.id)).toEqual(['high-new', 'high-old', 'low-one'])
  })

  it('lists closed items newest first and honours the limit', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('aaa-one'), item('bbb-two')] }, db)
    applyTrackingRun('2026-11-21', { updates: [upd('aaa-one', 'resolve')] }, db)
    applyTrackingRun('2026-11-22', { updates: [upd('bbb-two', 'resolve')] }, db)
    expect(getRecentlyClosed(10, db).map(i => i.id)).toEqual(['bbb-two', 'aaa-one'])
    expect(getRecentlyClosed(1, db)).toHaveLength(1)
  })

  it('pins and unpins, and fails loudly on an unknown id', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('aaa-one')] }, db)
    setPinned('aaa-one', true, db)
    expect(getActiveItems(db)[0].pinned).toBe(true)
    setPinned('aaa-one', false, db)
    expect(getActiveItems(db)[0].pinned).toBe(false)
    expect(() => setPinned('ghost-item', true, db)).toThrow(/unknown/)
  })

  it('drops an active item by hand with a reason, and refuses anything else', () => {
    applyTrackingRun('2026-11-20', { newItems: [item('aaa-one')] }, db)
    dropItem('aaa-one', '2026-11-22', '不再相關', db)
    expect(getRecentlyClosed(10, db)[0]).toMatchObject({ id: 'aaa-one', status: 'dropped', closedDate: '2026-11-22', closeReason: '不再相關' })
    expect(() => dropItem('aaa-one', '2026-11-23', 'x', db)).toThrow(/not active/)
    expect(() => dropItem('ghost-item', '2026-11-23', 'x', db)).toThrow(/unknown/)
    expect(() => dropItem('aaa-one', '2026-11-23', '  ', db)).toThrow(/reason/)
  })
})
