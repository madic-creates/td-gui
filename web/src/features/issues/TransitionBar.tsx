import type { Transition } from '../../api/types'
import { transitionLabels } from './transitions'
import TransitionForm from './TransitionForm'
import { useTransitionFlow } from './useTransitionFlow'

const tone: Partial<Record<Transition, string>> = {
  approve: 'border-success/40 text-success',
  reject: 'border-danger/40 text-danger',
  block: 'border-danger/40 text-danger',
}

interface Props {
  issueId: string
  /** Absent means td did not tell us — render nothing rather than guess. */
  available?: Transition[]
  /**
   * The issue's revision as on screen, sent as If-Match so td refuses the
   * action if the issue changed in the meantime. Absent sends none.
   */
  revision?: string
  /**
   * Fires once td has accepted a transition or recorded a review. For a host
   * that exists only to ask the question — the board's transition panel —
   * that is the cue to dismiss itself. The issue detail page has no such cue
   * to take and leaves it absent.
   */
  onDone?: () => void
}

export default function TransitionBar({ issueId, available, revision, onDone }: Props) {
  const flow = useTransitionFlow(issueId, revision, onDone)

  if (!available?.length) return null

  return (
    /* Three siblings, not a wrapper around them: IssueDetail's control row is
       a grid, and it puts this button row and IssueActions' buttons in two
       columns of one row so all seven read as one bar. That only works if the
       reason form and the error panel are separate grid items able to claim a
       full-width row of their own — inside a wrapper they would be trapped in
       the button row's column, and td's rejection wording would render at the
       width of four buttons. The column and span classes are inert outside a
       grid, so BoardTransitionPanel, which stacks these three in a plain
       block, is unaffected.

       No margin and no rule above the buttons either. Both are the host's to
       decide, and the hosts want different things: a margin here would drop
       IssueDetail's two button groups out of alignment, while
       BoardTransitionPanel wants a separator and supplies its own. A rule
       here would also split one control bar into two. */
    <>
      <div className="col-start-1 flex flex-wrap gap-1.5">
        {available.map(action => (
          <button
            key={action}
            className={`rounded-sm border px-2.5 py-1 text-[11px] disabled:opacity-40 ${
              tone[action] ?? 'border-line text-ink'
            }`}
            disabled={flow.busy}
            onClick={() => flow.choose(action)}
          >
            {transitionLabels[action] ?? action}
          </button>
        ))}
      </div>

      <TransitionForm flow={flow} idPrefix="transition" />
    </>
  )
}
