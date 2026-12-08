/** Pure constants and types for tracked items; safe to import from client or server code (no DB). */

export const TRACKED_KINDS = ['event', 'indicator', 'thread'] as const
export type TrackedKind = (typeof TRACKED_KINDS)[number]

export const TRACKED_STATUSES = ['active', 'resolved', 'dropped'] as const
export type TrackedStatus = (typeof TRACKED_STATUSES)[number]

export const IMPORTANCE_LEVELS = [1, 2, 3] as const
export type Importance = (typeof IMPORTANCE_LEVELS)[number]

export const UPDATE_ACTIONS = ['update', 'resolve', 'reopen'] as const
export type UpdateAction = (typeof UPDATE_ACTIONS)[number]

/** What the dashboard lets the user do to an item by hand. */
export const MANUAL_ACTIONS = ['pin', 'unpin', 'drop', 'reopen'] as const
export type ManualAction = (typeof MANUAL_ACTIONS)[number]

/** How many items may be tracked at once; pinned items count toward it but are never evicted. */
export const MAX_ACTIVE_ITEMS = 12
/** How many new items a single analysis run may open. */
export const MAX_NEW_PER_RUN = 3
/** An unpinned active item with no news for more than this many days is dropped automatically. */
export const STALE_DROP_AFTER_DAYS = 14

/** How many resolved or dropped items the dashboard and CLI list. */
export const CLOSED_LIST_LIMIT = 10

export const MAX_ID_LENGTH = 48
export const MAX_TITLE_LENGTH = 60
export const MAX_TEXT_LENGTH = 200

/** Lowercase words joined by single hyphens, e.g. `nvidia-ceo-succession`. */
export const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

export interface NewTrackedItem {
  id: string
  title: string
  kind: TrackedKind
  why: string          // why this is worth tracking
  nextTrigger: string  // what the next piece of news would look like
  resolution: string   // what counts as "this is over"
  importance: Importance
  source: string       // headline the item was opened from, so it can be audited against the day's news
}

export interface TrackedUpdate {
  id: string
  action: UpdateAction
  note: string
  source: string
}

export interface TrackedItem {
  id: string
  title: string
  kind: TrackedKind
  why: string
  nextTrigger: string
  resolution: string
  importance: Importance
  status: TrackedStatus
  pinned: boolean
  openedDate: string
  lastUpdateDate: string
  closedDate: string | null
  closeReason: string | null
}

export interface TrackedItemWithLatest extends TrackedItem {
  latestNote: string
  latestSource: string
}

export interface TimelineEntry {
  date: string
  note: string
  source: string
}

export interface Rejection {
  id: string
  reason: string
}

export interface TrackingResult {
  opened: string[]
  updated: string[]
  resolved: string[]
  reopened: string[]
  dropped: Rejection[]
  rejected: Rejection[]
}
