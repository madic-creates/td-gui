import { useRef, useState } from 'react'
import { unboundMessage } from '../../api/client'
import { useRecordReview, useTransition, type Attribution } from '../../api/mutations'
import type { Transition } from '../../api/types'
import {
  attributionIncomplete, attributionOf, takesReason, type ApproveMode,
} from './transitions'

/**
 * The state behind acting on one issue through td's transitions: which
 * action's form is open, what it holds, and which request owns the error.
 *
 * Shared by the two places that offer transitions, the detail page's
 * TransitionBar and the list's row menu, so they cannot drift on what a
 * transition sends or how td's refusal is shown. Each renders its own
 * choices and calls `choose`; both render the form with TransitionForm.
 *
 * `onDone` fires once td has accepted a transition or recorded a review.
 */
export function useTransitionFlow(issueId: string, revision: string | undefined, onDone?: () => void) {
  const transition = useTransition(issueId)
  const record = useRecordReview(issueId)
  const [pending, setPending] = useState<Transition | null>(null)
  const [reason, setReason] = useState('')
  const [mode, setMode] = useState<ApproveMode>('independent')
  const [reviewedBy, setReviewedBy] = useState('')
  const [recordOnly, setRecordOnly] = useState(false)

  // Which of the two mutations owns the panel. Selecting the outcome this way
  // rather than reset()ing the sibling matters: MutationObserver.reset()
  // detaches the observer from a *pending* mutation, so td's answer never
  // arrives — and here that answer is a policy rejection the user has to read.
  // See IssueActions and DependencyPanel for the same pattern.
  const [lastAction, setLastAction] = useState<'transition' | 'record' | null>(null)

  // submit()'s button disables on `busy` (mutation.isPending), but dispatching
  // `submit` on the form bypasses that: two submits landing before a render
  // commits both read busy as false and both mutate. A ref isn't tied to
  // render timing, so it closes that gap. Same fix as IssueForm/IssueEditForm/
  // CommentForm. (The plain action buttons above don't need this: a disabled
  // <button> blocks its own next click natively, so there's no window there.)
  const submitting = useRef(false)

  const busy = transition.isPending || record.isPending
  const incomplete = pending === 'approve' && attributionIncomplete(mode, reviewedBy)
  const error =
    lastAction === 'transition' ? transition.error
    : lastAction === 'record' ? record.error
    : null
  const panelError = unboundMessage(error)

  /**
   * Empties the shared form. Every field belongs to the action that opened it —
   * `recordOnly` most sharply, because its checkbox unmounts with the approve
   * fieldset and a leftover `true` would silently record an approval on
   * whatever action came next.
   */
  const resetForm = () => {
    setReason('')
    setMode('independent')
    setReviewedBy('')
    setRecordOnly(false)
    // Both mutations feed one panel, so a settled failure must not outlive its
    // form. A request still in flight has no stale outcome yet — dismissing the
    // form is not a way to un-ask td, and its reply keeps its claim on the panel.
    if (!busy) setLastAction(null)
  }

  const open = (action: Transition) => {
    resetForm()
    setPending(action)
  }

  const close = () => {
    resetForm()
    setPending(null)
  }

  /** What td accepting an action means here: the form goes, and the host — if
   *  it asked to be told — learns the question has been answered. */
  const done = () => {
    close()
    onDone?.()
  }

  const attribution = (): Omit<Attribution, 'reason'> =>
    pending === 'approve' ? attributionOf(mode, reviewedBy) : {}

  const submit = () => {
    if (submitting.current || incomplete) return
    submitting.current = true
    const note = reason.trim()
    if (recordOnly) {
      // td requires the summary here and says so itself if it is missing.
      setLastAction('record')
      record.mutate(
        { summary: note, ...attribution(), revision },
        { onSuccess: done, onSettled: () => { submitting.current = false } },
      )
      return
    }
    setLastAction('transition')
    transition.mutate(
      { action: pending!, ...(note ? { reason: note } : {}), ...attribution(), revision },
      { onSuccess: done, onSettled: () => { submitting.current = false } },
    )
  }

  /**
   * What clicking one of td's actions does: an action that confirms through
   * a form opens it, any other fires at once.
   */
  const choose = (action: Transition) => {
    if (takesReason[action]) {
      open(action)
      return
    }
    // Fires at once, so any form still open belongs to an action the user has
    // just walked away from: it goes with it. The claim on the panel is staked
    // after close(), which clears it.
    close()
    setLastAction('transition')
    transition.mutate({ action, revision }, { onSuccess: () => onDone?.() })
  }

  return {
    busy, pending, incomplete, panelError, reason, setReason, mode, setMode,
    reviewedBy, setReviewedBy, recordOnly, setRecordOnly, choose, close, submit,
  }
}

export type TransitionFlow = ReturnType<typeof useTransitionFlow>
