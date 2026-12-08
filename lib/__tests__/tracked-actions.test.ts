import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { runMigrations } from '@/lib/db'
import {
  MAX_ACTIVE_ITEMS, MAX_NEW_PER_RUN, TrackedItemError, applyTrackingRun, getActiveItems, getRecentlyClosed, getTimeline,
} from '@/lib/tracked-items'
import { parseTrackedAction, runTrackedAction } from '@/lib/tracked-actions'

const TODAY = '2026-11-23'

const newItem = (id: string, importance = 2) => ({
  id, title: `標題 ${id}`, kind: 'event', why: '原因', nextTrigger: '下一步', resolution: '結案', importance, source: `來源 ${id}`,
})

const open = (db: Database.Database, id: string, importance = 2, date = '2026-11-20') =>
  applyTrackingRun(date, { newItems: [newItem(id, importance)] }, db)

/** Fills the list to the cap with importance-2 items, three per day so none of them go stale. */
function fillToCap(db: Database.Database): void {
  for (let i = 0; i < MAX_ACTIVE_ITEMS; i += MAX_NEW_PER_RUN) {
    const batch = Array.from({ length: MAX_NEW_PER_RUN }, (_, k) => newItem(`item-${String(i + k + 1).padStart(2, '0')}`))
    applyTrackingRun(`2026-11-${20 + i / MAX_NEW_PER_RUN}`, { newItems: batch }, db)
  }
}

describe('parseTrackedAction', () => {
  it.each(['pin', 'unpin', 'drop', 'reopen'])('accepts %s', action => {
    expect(parseTrackedAction({ id: 'nvidia-ceo', action })).toEqual({ id: 'nvidia-ceo', action })
  })

  it('rejects anything that is not a known action on a well-formed id', () => {
    for (const bad of [null, 'x', [], {}, { id: 'nvidia-ceo' }, { action: 'pin' }, { id: 'Bad Id', action: 'pin' },
      { id: 'nvidia-ceo', action: 'delete' }, { id: 'nvidia-ceo', action: 'resolve' }, { id: 7, action: 'pin' }]) {
      expect(() => parseTrackedAction(bad)).toThrow(TrackedItemError)
    }
  })

  it('ignores extra fields so the caller cannot smuggle in a reason or date', () => {
    expect(parseTrackedAction({ id: 'nvidia-ceo', action: 'drop', reason: 'x', date: '2020-01-01' })).toEqual({ id: 'nvidia-ceo', action: 'drop' })
  })
})

describe('runTrackedAction', () => {
  let db: Database.Database
  beforeEach(() => {
    db = new Database(':memory:')
    runMigrations(db)
  })

  it('pins and unpins', () => {
    open(db, 'nvidia-ceo')
    runTrackedAction({ id: 'nvidia-ceo', action: 'pin' }, TODAY, db)
    expect(getActiveItems(db)[0].pinned).toBe(true)
    runTrackedAction({ id: 'nvidia-ceo', action: 'unpin' }, TODAY, db)
    expect(getActiveItems(db)[0].pinned).toBe(false)
  })

  it('drops an active item with a fixed manual reason dated today', () => {
    open(db, 'nvidia-ceo')
    runTrackedAction({ id: 'nvidia-ceo', action: 'drop' }, TODAY, db)
    expect(getActiveItems(db)).toEqual([])
    expect(getRecentlyClosed(10, db)[0]).toMatchObject({
      id: 'nvidia-ceo', status: 'dropped', closedDate: TODAY, closeReason: expect.stringContaining('手動'),
    })
  })

  it('reopens a closed item and records the manual reopen on its timeline', () => {
    open(db, 'nvidia-ceo')
    runTrackedAction({ id: 'nvidia-ceo', action: 'drop' }, '2026-11-22', db)
    runTrackedAction({ id: 'nvidia-ceo', action: 'reopen' }, TODAY, db)
    expect(getActiveItems(db)[0]).toMatchObject({ id: 'nvidia-ceo', status: 'active', lastUpdateDate: TODAY, closedDate: null })
    expect(getTimeline('nvidia-ceo', db).at(-1)).toMatchObject({ date: TODAY, source: 'manual-reopen' })
  })

  it('records a drop and a reopen on the same day as two separate timeline entries', () => {
    open(db, 'nvidia-ceo')
    runTrackedAction({ id: 'nvidia-ceo', action: 'drop' }, TODAY, db)
    runTrackedAction({ id: 'nvidia-ceo', action: 'reopen' }, TODAY, db)
    expect(getTimeline('nvidia-ceo', db)).toHaveLength(3)
    expect(getActiveItems(db)[0].latestNote).toContain('重新開啟')
  })

  it('tells the user to refresh when the item is gone or its state already changed', () => {
    open(db, 'nvidia-ceo')
    expect(() => runTrackedAction({ id: 'ghost-item', action: 'pin' }, TODAY, db)).toThrow(/狀態已變更/)
    expect(() => runTrackedAction({ id: 'nvidia-ceo', action: 'reopen' }, TODAY, db)).toThrow(/狀態已變更/)
    runTrackedAction({ id: 'nvidia-ceo', action: 'drop' }, TODAY, db)
    expect(() => runTrackedAction({ id: 'nvidia-ceo', action: 'drop' }, TODAY, db)).toThrow(/狀態已變更/)
  })

  it('refuses to reopen into a full list and leaves the item closed', () => {
    open(db, 'closed-one', 1, '2026-11-19')
    runTrackedAction({ id: 'closed-one', action: 'drop' }, '2026-11-19', db)
    fillToCap(db)
    expect(() => runTrackedAction({ id: 'closed-one', action: 'reopen' }, TODAY, db)).toThrow(/已滿/)
    expect(getRecentlyClosed(10, db).map(i => i.id)).toEqual(['closed-one'])
    expect(getActiveItems(db)).toHaveLength(MAX_ACTIVE_ITEMS)
  })

  it('never evicts another item to make room for a manual reopen', () => {
    open(db, 'closed-one', 2, '2026-11-19')
    runTrackedAction({ id: 'closed-one', action: 'drop' }, '2026-11-19', db)
    fillToCap(db)
    expect(() => runTrackedAction({ id: 'closed-one', action: 'reopen' }, TODAY, db)).toThrow(/已滿/)
    expect(getActiveItems(db)).toHaveLength(MAX_ACTIVE_ITEMS)
    expect(getRecentlyClosed(10, db).map(i => i.id)).toEqual(['closed-one'])
  })

  it('surfaces only TrackedItemError for state problems, so the route can map it to a 400', () => {
    expect(() => runTrackedAction({ id: 'ghost-item', action: 'drop' }, TODAY, db)).toThrow(TrackedItemError)
  })
})
