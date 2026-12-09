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
      // One row, no heading: the row above already names the issue, and the
      // accent bar it carries while this is open says which row that is.
      // The left padding is the row's own padding, id column and gap, so the
      // buttons start under the title they act on.
      className="flex items-start gap-3 border-b border-line bg-surface-inset py-2.5 pr-4 pl-[calc(1rem+74px+0.75rem)]"
    >
      {/* A block, not the flex row itself: TransitionBar renders its buttons,
          reason form and error as siblings, and they stack here. */}
      <div className="min-w-0 flex-1">
        <TransitionBar
          issueId={issue.id}
          available={issue.available_transitions}
          revision={issue.revision}
          // One question, answered: the panel goes, and the row shows td's
          // new status once the list refetches.
          onDone={onClose}
        />
      </div>
      <button
        type="button" onClick={onClose}
        className="shrink-0 rounded-sm border border-line px-2.5 py-1 text-[11px] text-ink-muted"
      >
        Dismiss
      </button>
    </div>
  )
}
