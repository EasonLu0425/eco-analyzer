/**
 * Open-ended events the daily analysis decided are worth following: opened from the day's news,
 * updated as news arrives, resolved when their stated end condition is met, and dropped
 * automatically when nothing has happened for a while.
 *
 * The analysis command makes the judgement; this module validates what it produced (the input is
 * untrusted LLM output) and enforces the caps. Nothing here feeds `signal` or `sentimentScore`.
 */
import type Database from 'better-sqlite3'
import { getDb } from './db'
import { WATCH_KEYS, daysSince, isIsoDate } from './watch-keys'
import {
  ID_PATTERN, IMPORTANCE_LEVELS, MAX_ACTIVE_ITEMS, MAX_ID_LENGTH, MAX_NEW_PER_RUN, MAX_TEXT_LENGTH,
  MAX_TITLE_LENGTH, STALE_DROP_AFTER_DAYS, TRACKED_KINDS, UPDATE_ACTIONS,
  type Importance, type NewTrackedItem, type TimelineEntry, type TrackedItem, type TrackedItemWithLatest,
  type TrackedKind, type TrackedStatus, type TrackedUpdate, type TrackingResult, type UpdateAction,
} from './tracked-constants'

export * from './tracked-constants'

/** The request cannot be applied because of the item's current state (missing, wrong status, list full). */
export class TrackedItemError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TrackedItemError'
  }
}

export interface TrackingRunInput {
  newItems?: unknown
  updates?: unknown
}

// ---------------------------------------------------------------------------------------------
// Validation of untrusted input
// ---------------------------------------------------------------------------------------------

type Raw = Record<string, unknown>

const includes = (list: readonly unknown[], v: unknown): boolean => list.includes(v)

function asObject(raw: unknown, what: string): Raw {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(`${what} must be an object`)
  return raw as Raw
}

function readId(raw: Raw): string {
  const id = raw.id
  if (typeof id !== 'string' || id.length > MAX_ID_LENGTH || !ID_PATTERN.test(id)) {
    throw new Error(`invalid id: ${String(id)} (lowercase words joined by hyphens, up to ${MAX_ID_LENGTH} characters)`)
  }
  return id
}

function readText(raw: Raw, field: string, id: string, max = MAX_TEXT_LENGTH): string {
  const value = raw[field]
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length === 0 || text.length > max) throw new Error(`invalid ${field} for ${id}: need 1-${max} characters`)
  return text
}

function assertUnique(ids: readonly string[]): void {
  const dup = ids.find((id, i) => ids.indexOf(id) !== i)
  if (dup !== undefined) throw new Error(`duplicate id: ${dup}`)
}

function parseNewItem(raw: unknown): NewTrackedItem {
  const obj = asObject(raw, 'new item')
  const id = readId(obj)
  if (includes(WATCH_KEYS, id)) throw new Error(`id ${id} is a fixed watch signal; update that signal instead of opening an item`)
  if (!includes(TRACKED_KINDS, obj.kind)) throw new Error(`invalid kind for ${id}: ${String(obj.kind)}`)
  if (!includes(IMPORTANCE_LEVELS, obj.importance)) throw new Error(`invalid importance for ${id}: need 1, 2 or 3`)
  return {
    id,
    title: readText(obj, 'title', id, MAX_TITLE_LENGTH),
    kind: obj.kind as TrackedKind,
    why: readText(obj, 'why', id),
    nextTrigger: readText(obj, 'nextTrigger', id),
    resolution: readText(obj, 'resolution', id),
    importance: obj.importance as Importance,
    source: readText(obj, 'source', id),
  }
}

/** Validate the items the analysis wants to open; throws naming the offending field. */
export function parseNewItems(input: unknown): NewTrackedItem[] {
  if (!Array.isArray(input)) throw new Error('new items must be an array')
  if (input.length > MAX_NEW_PER_RUN) throw new Error(`open at most ${MAX_NEW_PER_RUN} new items per run`)
  const items = input.map(parseNewItem)
  assertUnique(items.map(i => i.id))
  return items
}

function parseUpdate(raw: unknown): TrackedUpdate {
  const obj = asObject(raw, 'update')
  const id = readId(obj)
  if (!includes(UPDATE_ACTIONS, obj.action)) throw new Error(`invalid action for ${id}: ${String(obj.action)}`)
  return { id, action: obj.action as UpdateAction, note: readText(obj, 'note', id), source: readText(obj, 'source', id) }
}

/** Validate progress reports on items that are already tracked. */
export function parseItemUpdates(input: unknown): TrackedUpdate[] {
  if (!Array.isArray(input)) throw new Error('updates must be an array')
  const updates = input.map(parseUpdate)
  assertUnique(updates.map(u => u.id))
  return updates
}

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

interface ItemRow {
  id: string
  title: string
  kind: string
  why: string
  next_trigger: string
  resolution: string
  importance: number
  status: string
  pinned: number
  opened_date: string
  last_update_date: string
  closed_date: string | null
  close_reason: string | null
}

interface ItemWithLatestRow extends ItemRow {
  latest_note: string
  latest_source: string
}

const rowToItem = (row: ItemRow): TrackedItem => ({
  id: row.id,
  title: row.title,
  kind: row.kind as TrackedKind,
  why: row.why,
  nextTrigger: row.next_trigger,
  resolution: row.resolution,
  importance: row.importance as Importance,
  status: row.status as TrackedStatus,
  pinned: row.pinned === 1,
  openedDate: row.opened_date,
  lastUpdateDate: row.last_update_date,
  closedDate: row.closed_date,
  closeReason: row.close_reason,
})

const rowToItemWithLatest = (row: ItemWithLatestRow): TrackedItemWithLatest => ({
  ...rowToItem(row),
  latestNote: row.latest_note,
  latestSource: row.latest_source,
})

const LATEST_UPDATE = (column: 'note' | 'source') =>
  `COALESCE((SELECT u.${column} FROM tracked_item_updates u WHERE u.item_id = i.id ORDER BY u.date DESC, u.rowid DESC LIMIT 1), '')`

const SELECT_WITH_LATEST =
  `SELECT i.*, ${LATEST_UPDATE('note')} AS latest_note, ${LATEST_UPDATE('source')} AS latest_source FROM tracked_items i`

/** Items being followed, most important first, then most recently updated. */
export function getActiveItems(db?: Database.Database): TrackedItemWithLatest[] {
  const rows = (db ?? getDb())
    .prepare(`${SELECT_WITH_LATEST} WHERE i.status = 'active' ORDER BY i.importance DESC, i.last_update_date DESC, i.id ASC`)
    .all() as ItemWithLatestRow[]
  return rows.map(rowToItemWithLatest)
}

/** Resolved or dropped items, newest closure first. */
export function getRecentlyClosed(limit: number, db?: Database.Database): TrackedItemWithLatest[] {
  if (!Number.isInteger(limit) || limit < 1) throw new Error(`invalid limit: ${limit}`)
  const rows = (db ?? getDb())
    .prepare(`${SELECT_WITH_LATEST} WHERE i.status != 'active' ORDER BY i.closed_date DESC, i.id ASC LIMIT ?`)
    .all(limit) as ItemWithLatestRow[]
  return rows.map(rowToItemWithLatest)
}

export function getTimeline(id: string, db?: Database.Database): TimelineEntry[] {
  return (db ?? getDb())
    .prepare('SELECT date, note, source FROM tracked_item_updates WHERE item_id = ? ORDER BY date ASC, rowid ASC')
    .all(id) as TimelineEntry[]
}

// ---------------------------------------------------------------------------------------------
// Writing (all of these run inside the caller's transaction)
// ---------------------------------------------------------------------------------------------

const getItemRow = (d: Database.Database, id: string): ItemRow | undefined =>
  d.prepare('SELECT * FROM tracked_items WHERE id = ?').get(id) as ItemRow | undefined

/** Returns false when this exact (item, date, source) entry already exists, which makes reruns idempotent. */
function addTimelineEntry(d: Database.Database, id: string, date: string, note: string, source: string): boolean {
  const info = d
    .prepare('INSERT OR IGNORE INTO tracked_item_updates (item_id, date, note, source) VALUES (?, ?, ?, ?)')
    .run(id, date, note, source)
  return info.changes > 0
}

/** Move the last-update date forward only, so replaying an older date never rewinds it. */
function touch(d: Database.Database, row: ItemRow, date: string): void {
  const latest = row.last_update_date > date ? row.last_update_date : date
  d.prepare('UPDATE tracked_items SET last_update_date = ? WHERE id = ?').run(latest, row.id)
}

function closeItem(d: Database.Database, id: string, status: 'resolved' | 'dropped', date: string, reason: string): void {
  d.prepare('UPDATE tracked_items SET status = ?, closed_date = ?, close_reason = ? WHERE id = ?').run(status, date, reason, id)
}

type Room = { ok: true; evicted: { id: string; reason: string } | null } | { ok: false; reason: string }

/**
 * Free one active slot when the list is full by evicting the least important, then least recently
 * updated, unpinned item — but only if it matters no more than the newcomer. The active count never
 * exceeds MAX_ACTIVE_ITEMS, so one eviction is always enough.
 */
function makeRoom(d: Database.Database, date: string, importance: Importance): Room {
  const { n } = d.prepare("SELECT COUNT(*) AS n FROM tracked_items WHERE status = 'active'").get() as { n: number }
  if (n < MAX_ACTIVE_ITEMS) return { ok: true, evicted: null }

  const lowest = d
    .prepare("SELECT id, importance FROM tracked_items WHERE status = 'active' AND pinned = 0 ORDER BY importance ASC, last_update_date ASC, id ASC LIMIT 1")
    .get() as { id: string; importance: number } | undefined
  if (!lowest) return { ok: false, reason: 'cap full: every tracked item is pinned' }
  if (lowest.importance > importance) return { ok: false, reason: 'cap full: every tracked item matters more' }

  const reason = `evicted: made room for a newer item (importance ${importance})`
  closeItem(d, lowest.id, 'dropped', date, reason)
  return { ok: true, evicted: { id: lowest.id, reason } }
}

const reject = (out: TrackingResult, id: string, reason: string): void => {
  out.rejected.push({ id, reason })
}

function applyProgress(d: Database.Database, date: string, u: TrackedUpdate, out: TrackingResult): void {
  const row = getItemRow(d, u.id)
  if (!row) return reject(out, u.id, 'unknown item')
  if (row.status !== 'active') return reject(out, u.id, `not active (${row.status}); use reopen`)

  const isNew = addTimelineEntry(d, u.id, date, u.note, u.source)
  if (u.action === 'update') {
    if (!isNew) return
    touch(d, row, date)
    out.updated.push(u.id)
    return
  }
  closeItem(d, u.id, 'resolved', date, u.note)
  touch(d, row, date)
  out.resolved.push(u.id)
}

function dropStale(d: Database.Database, date: string, out: TrackingResult): void {
  const rows = d
    .prepare("SELECT id, last_update_date FROM tracked_items WHERE status = 'active' AND pinned = 0")
    .all() as Array<{ id: string; last_update_date: string }>
  for (const row of rows) {
    const idleDays = daysSince(row.last_update_date, date)
    if (idleDays <= STALE_DROP_AFTER_DAYS) continue
    const reason = `stale: no news for ${idleDays} days`
    closeItem(d, row.id, 'dropped', date, reason)
    out.dropped.push({ id: row.id, reason })
  }
}

function applyReopen(d: Database.Database, date: string, u: TrackedUpdate, out: TrackingResult): void {
  const row = getItemRow(d, u.id)
  if (!row) return reject(out, u.id, 'unknown item')
  if (row.status === 'active') return reject(out, u.id, 'already active')

  const room = makeRoom(d, date, row.importance as Importance)
  if (!room.ok) return reject(out, u.id, room.reason)
  if (room.evicted) out.dropped.push(room.evicted)

  d.prepare("UPDATE tracked_items SET status = 'active', closed_date = NULL, close_reason = NULL WHERE id = ?").run(u.id)
  addTimelineEntry(d, u.id, date, u.note, u.source)
  touch(d, row, date)
  out.reopened.push(u.id)
}

function applyOpen(d: Database.Database, date: string, item: NewTrackedItem, out: TrackingResult): void {
  const existing = getItemRow(d, item.id)
  if (existing) {
    return reject(out, item.id, existing.status === 'active' ? 'already tracked' : `closed (${existing.status}); use reopen`)
  }
  const room = makeRoom(d, date, item.importance)
  if (!room.ok) return reject(out, item.id, room.reason)
  if (room.evicted) out.dropped.push(room.evicted)

  d.prepare(
    `INSERT INTO tracked_items
       (id, title, kind, why, next_trigger, resolution, importance, status, pinned, opened_date, last_update_date, closed_date, close_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, NULL, NULL)`,
  ).run(item.id, item.title, item.kind, item.why, item.nextTrigger, item.resolution, item.importance, date, date)
  addTimelineEntry(d, item.id, date, item.why, item.source)
  out.opened.push(item.id)
}

/**
 * Apply one analysis run on `date`. Malformed input throws before anything is written; items that are
 * merely not applicable (unknown id, already closed, cap full) are reported in `rejected` while the
 * rest of the run goes through. Order matters: progress first so a refreshed item survives the stale
 * check, then stale drops so they free slots before anything useful is evicted, then reopens and new items.
 */
export function applyTrackingRun(date: string, run: TrackingRunInput, db?: Database.Database): TrackingResult {
  if (!isIsoDate(date)) throw new Error(`invalid date: ${date}`)
  const newItems = parseNewItems(run.newItems ?? [])
  const updates = parseItemUpdates(run.updates ?? [])
  const d = db ?? getDb()

  return d.transaction((): TrackingResult => {
    const out: TrackingResult = { opened: [], updated: [], resolved: [], reopened: [], dropped: [], rejected: [] }
    for (const u of updates.filter(x => x.action !== 'reopen')) applyProgress(d, date, u, out)
    dropStale(d, date, out)
    for (const u of updates.filter(x => x.action === 'reopen')) applyReopen(d, date, u, out)
    for (const item of newItems) applyOpen(d, date, item, out)
    return out
  })()
}

// ---------------------------------------------------------------------------------------------
// Manual controls (reached from the dashboard through lib/tracked-actions.ts)
// ---------------------------------------------------------------------------------------------

const MANUAL_DROP_SOURCE = 'manual-drop'

function requireItem(d: Database.Database, id: string): ItemRow {
  const row = getItemRow(d, id)
  if (!row) throw new TrackedItemError(`unknown tracked item: ${id}`)
  return row
}

export function setPinned(id: string, pinned: boolean, db?: Database.Database): void {
  const d = db ?? getDb()
  requireItem(d, id)
  d.prepare('UPDATE tracked_items SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id)
}

/** Drop an active item by hand (pinned or not); the reason is kept on the item and its timeline. */
export function dropItem(id: string, date: string, reason: string, db?: Database.Database): void {
  if (!isIsoDate(date)) throw new Error(`invalid date: ${date}`)
  const text = reason.trim()
  if (text.length === 0 || text.length > MAX_TEXT_LENGTH) throw new Error(`invalid reason: need 1-${MAX_TEXT_LENGTH} characters`)

  const d = db ?? getDb()
  d.transaction(() => {
    const row = requireItem(d, id)
    if (row.status !== 'active') throw new TrackedItemError(`not active (${row.status}): ${id}`)
    closeItem(d, id, 'dropped', date, text)
    addTimelineEntry(d, id, date, text, MANUAL_DROP_SOURCE)
    touch(d, row, date)
  })()
}
