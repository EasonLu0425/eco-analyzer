'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ManualAction, TrackedStatus } from '@/lib/tracked-constants'

interface Props {
  id: string
  title: string
  status: TrackedStatus
  pinned: boolean
}

const NETWORK_ERROR = '網路錯誤，請稍後再試'

/** Resolves to an error message, or null on success. */
async function send(id: string, action: ManualAction): Promise<string | null> {
  try {
    const res = await fetch('/api/tracked', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    })
    const json = await res.json().catch(() => null)
    if (res.ok && json?.success) return null
    return typeof json?.error === 'string' ? json.error : `請求失敗（${res.status}）`
  } catch {
    return NETWORK_ERROR
  }
}

const BUTTON =
  'rounded border border-zinc-700 px-2.5 py-1.5 font-mono text-xs text-zinc-400 transition-colors ' +
  'hover:border-zinc-500 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-50'

export function TrackedItemControls({ id, title, status, pinned }: Props) {
  const router = useRouter()
  const [isBusy, setIsBusy] = useState(false)
  const [isConfirmingDrop, setIsConfirmingDrop] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: ManualAction): Promise<void> {
    setIsBusy(true)
    setError(null)
    const message = await send(id, action)
    setIsBusy(false)
    if (message) {
      setError(message)
      return
    }
    setIsConfirmingDrop(false)
    router.refresh()
  }

  if (status !== 'active') {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={BUTTON} disabled={isBusy} aria-label={`重新開啟：${title}`} onClick={() => run('reopen')}>
          重新開啟
        </button>
        {error && <span role="alert" className="text-xs text-rose-400">{error}</span>}
      </div>
    )
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={BUTTON}
        disabled={isBusy}
        aria-pressed={pinned}
        aria-label={`${pinned ? '取消釘選' : '釘選'}：${title}`}
        onClick={() => run(pinned ? 'unpin' : 'pin')}
      >
        {pinned ? '取消釘選' : '釘選'}
      </button>
      {isConfirmingDrop ? (
        <>
          <span className="text-xs text-zinc-400">確定剔除？</span>
          <button type="button" className={BUTTON} disabled={isBusy} aria-label={`確定剔除：${title}`} onClick={() => run('drop')}>
            確定
          </button>
          <button type="button" className={BUTTON} disabled={isBusy} onClick={() => setIsConfirmingDrop(false)}>
            取消
          </button>
        </>
      ) : (
        <button type="button" className={BUTTON} disabled={isBusy} aria-label={`剔除：${title}`} onClick={() => setIsConfirmingDrop(true)}>
          剔除
        </button>
      )}
      {error && <span role="alert" className="text-xs text-rose-400">{error}</span>}
    </div>
  )
}
