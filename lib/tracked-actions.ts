/**
 * What the dashboard may do to a tracked item by hand: pin, unpin, drop, reopen. The request body is
 * untrusted browser input, so it is validated here; the date and reasons are fixed server-side and
 * never taken from the caller.
 */
import type Database from 'better-sqlite3'
import { ID_PATTERN, MANUAL_ACTIONS, MAX_ACTIVE_ITEMS, MAX_ID_LENGTH, type ManualAction } from './tracked-constants'
import { TrackedItemError, applyTrackingRun, dropItem, getActiveItems, setPinned } from './tracked-items'

export interface TrackedAction {
  id: string
  action: ManualAction
}

const BAD_REQUEST = '請求內容不正確'
const STATE_CHANGED = '這個項目不存在或狀態已變更，請重新整理頁面'
const LIST_FULL = '追蹤清單已滿，請先剔除一項再重新開啟'
const MANUAL_DROP_REASON = '手動剔除（儀表板）'
const MANUAL_REOPEN_NOTE = '手動重新開啟（儀表板）'
/** Distinct from the drop's source: the timeline dedupes on (item, date, source), so a same-day drop and reopen must not collide. */
const MANUAL_REOPEN_SOURCE = 'manual-reopen'

/** Validate a request body; anything other than a known action on a well-formed id is rejected. */
export function parseTrackedAction(input: unknown): TrackedAction {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new TrackedItemError(BAD_REQUEST)
  const { id, action } = input as Record<string, unknown>
  if (typeof id !== 'string' || id.length > MAX_ID_LENGTH || !ID_PATTERN.test(id)) throw new TrackedItemError(BAD_REQUEST)
  if (!(MANUAL_ACTIONS as readonly unknown[]).includes(action)) throw new TrackedItemError(BAD_REQUEST)
  return { id, action: action as ManualAction }
}

/** Needs a free slot: unlike the analysis run, a manual reopen must never evict some other item. */
function reopenByHand(id: string, today: string, db?: Database.Database): void {
  if (getActiveItems(db).length >= MAX_ACTIVE_ITEMS) throw new TrackedItemError(LIST_FULL)
  const { rejected } = applyTrackingRun(today, { updates: [{ id, action: 'reopen', note: MANUAL_REOPEN_NOTE, source: MANUAL_REOPEN_SOURCE }] }, db)
  if (rejected.length > 0) throw new TrackedItemError(rejected[0].reason)
}

function apply({ id, action }: TrackedAction, today: string, db?: Database.Database): void {
  if (action === 'reopen') return reopenByHand(id, today, db)
  if (action === 'drop') return dropItem(id, today, MANUAL_DROP_REASON, db)
  setPinned(id, action === 'pin', db)
}

/** Apply one validated action. State problems surface as a TrackedItemError with a message safe to show the user. */
export function runTrackedAction(action: TrackedAction, today: string, db?: Database.Database): void {
  try {
    apply(action, today, db)
  } catch (err: unknown) {
    if (!(err instanceof TrackedItemError)) throw err
    throw new TrackedItemError(err.message === LIST_FULL ? LIST_FULL : STATE_CHANGED)
  }
}
