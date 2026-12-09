import { useEffect, useRef, type KeyboardEvent } from 'react'
import { transitionLabels } from './transitions'
import TransitionForm from './TransitionForm'
import { useTransitionFlow } from './useTransitionFlow'
import type { Issue, Transition } from '../../api/types'

const tone: Partial<Record<Transition, string>> = {
  approve: 'text-success',
  reject: 'text-danger',
  block: 'text-danger',
}

interface Props {
  issue: Issue
  /**
   * Whether a click landed on the toggle that opened the menu, which is not
   * "elsewhere": its own click toggles, and closing here first would reopen it.
   */
  isAnchor: (target: Node) => boolean
  /**
   * `returnFocus` is false when the reader clicked somewhere else: focus is
   * already where they put it, and pulling it back to the toggle would undo
   * that click.
   */
  onClose: (returnFocus: boolean) => void
}

/**
 * td's transitions for one list row, as a menu at the row's ⋯.
 *
 * Since td v0.70.0 list issues carry available_transitions, so this fetches
 * nothing: the items are exactly what the row says td offers, and a write
 * sends the row's revision as If-Match. An action that fires at once does so
 * from the item. One that confirms through a form (a reason, an approval's
 * attribution) turns the menu into that form in place, so the whole exchange
 * stays at the toggle. td's refusal is shown here, word for word, and the
 * menu stays open on it.
 */
export default function RowActionsMenu({ issue, isAnchor, onClose }: Props) {
  const flow = useTransitionFlow(issue.id, issue.revision, () => onClose(true))
  const popover = useRef<HTMLDivElement>(null)
  const available = issue.available_transitions ?? []

  // Closing on a click anywhere else is what makes this a menu.
  useEffect(() => {
    const away = (event: MouseEvent) => {
      const target = event.target as Node
      if (popover.current?.contains(target) || isAnchor(target)) return
      onClose(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [isAnchor, onClose])

  // Focus follows what the popover shows: the first item while choosing, the
  // form's first field once an action asked for one, so a keyboard reader
  // never has to go looking for where they are.
  useEffect(() => {
    const first = flow.pending
      ? popover.current?.querySelector<HTMLElement>('form input, form textarea')
      : popover.current?.querySelector<HTMLElement>('[role="menuitem"]')
    first?.focus()
  }, [flow.pending])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose(true)
      return
    }
    if (flow.pending) return
    const items = [...(popover.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step !== undefined) {
      e.preventDefault()
      items[(at + step + items.length) % items.length]?.focus()
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      items[e.key === 'Home' ? 0 : items.length - 1]?.focus()
    }
  }

  return (
    <div
      ref={popover}
      onKeyDown={onKeyDown}
      // Under the toggle, right edges aligned, so it opens toward the row it
      // belongs to rather than off the side of the page. Narrow while it is a
      // list of short labels, wide once it holds a reason field and an
      // approval's attribution.
      className={`absolute right-4 top-full z-10 -mt-1.5 rounded-sm border border-line bg-surface py-1 text-[13px] shadow-lg ${flow.pending ? 'w-72' : 'w-44'}`}
    >
      {flow.pending ? (
        <div className="px-3 pt-1 pb-2">
          <p className="text-[11px] uppercase tracking-widest text-ink-muted">
            {transitionLabels[flow.pending]} <span className="font-mono normal-case tracking-normal">{issue.id}</span>
          </p>
          <TransitionForm
            flow={flow}
            idPrefix={`row-${issue.id}`}
            formClassName="mt-2"
            errorClassName="mt-2"
          />
        </div>
      ) : (
        <>
          <div role="menu" aria-label={`Actions for ${issue.id}`}>
            {available.map(action => (
              <button
                key={action}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={flow.busy}
                onClick={() => flow.choose(action)}
                // The pointer moves focus, as in a native menu, and only focus
                // is highlighted: one lit item, wherever the keyboard or the
                // mouse last put it.
                onMouseMove={e => { if (document.activeElement !== e.currentTarget) e.currentTarget.focus() }}
                className={`block w-full px-3 py-1.5 text-left hover:bg-transparent focus:bg-surface-inset focus:outline-none disabled:opacity-40 ${tone[action] ?? 'text-ink'}`}
              >
                {transitionLabels[action] ?? action}
              </button>
            ))}
          </div>
          {/* The form's own error slot is not mounted while choosing, so a
              refusal of an action fired from an item is shown here. */}
          <div className="px-3">
            <TransitionForm flow={flow} idPrefix={`row-${issue.id}`} errorClassName="mt-1 mb-1.5" />
          </div>
        </>
      )}
    </div>
  )
}
