import { useEffect, useRef } from 'react'
import TransitionBar from './TransitionBar'
import type { Issue } from '../../api/types'

interface Props {
  issue: Issue
  onClose: () => void
}

/**
 * td's transitions for one list row, opened under the row.
 *
 * Since td v0.70.0 list issues carry available_transitions, so unlike the
 * board's drop panel this one fetches nothing: it renders exactly what the
 * row already says td offers, with the row's revision as If-Match. The host
 * only opens it for a row that has transitions.
 */
export default function RowActionsPanel({ issue, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)

  // Focus moves in so Escape reaches the handler below. Giving it back is the
  // host's job: it knows which toggle opened this panel, which a captured
  // activeElement does not when one panel replaces another.
  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-label={`Actions for ${issue.id}`}
      tabIndex={-1}
      onKeyDown={e => { if (e.key === 'Escape') onClose() }}
      className="border-b border-line bg-surface-inset px-4 py-3"
    >
      <div className="flex items-center gap-2.5">
        <p className="truncate text-[11px] uppercase tracking-widest text-ink-muted">
          Actions: <span className="font-mono normal-case tracking-normal">{issue.id}</span>
        </p>
        <span className="flex-1" />
        <button
          type="button" onClick={onClose}
          className="rounded-sm border border-line px-2.5 py-1 text-[11px] text-ink-muted"
        >
          Dismiss
        </button>
      </div>
      <div className="mt-3 border-t border-line-subtle pt-3">
        <TransitionBar
          issueId={issue.id}
          available={issue.available_transitions}
          revision={issue.revision}
          // One question, answered: the panel goes, and the row shows td's
          // new status once the list refetches.
          onDone={onClose}
        />
      </div>
    </div>
  )
}
