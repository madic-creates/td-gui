import ErrorPanel from '../../components/ErrorPanel'
import { AttributionFieldset, ReasonField } from './TransitionInputs'
import type { TransitionFlow } from './useTransitionFlow'

interface FormProps {
  flow: TransitionFlow
  /** Namespaces the form's ids; see AttributionFieldset. */
  idPrefix: string
  /**
   * The defaults suit TransitionBar's hosts: `col-span-full` claims a whole
   * row of IssueDetail's control grid and is inert anywhere else.
   */
  formClassName?: string
  errorClassName?: string
}

/** The open action's form, and td's refusal of the last request. */
export default function TransitionForm({
  flow, idPrefix, formClassName = 'col-span-full mt-3', errorClassName = 'col-span-full mt-2',
}: FormProps) {
  return (
    <>
      {flow.pending && (
        <form
          className={formClassName}
          onSubmit={e => {
            e.preventDefault()
            flow.submit()
          }}
        >
          {flow.pending === 'approve' && (
            <AttributionFieldset
              idPrefix={idPrefix}
              mode={flow.mode}
              onMode={flow.setMode}
              reviewedBy={flow.reviewedBy}
              onReviewedBy={flow.setReviewedBy}
            >
              {/* Attest without closing, so the implementer or orchestrator
                  closes later. td calls the note a summary and requires it. */}
              <label className="mt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={flow.recordOnly}
                  onChange={e => flow.setRecordOnly(e.target.checked)}
                />
                <span>Record only, do not close</span>
              </label>
            </AttributionFieldset>
          )}

          <ReasonField idPrefix={idPrefix} value={flow.reason} onChange={flow.setReason} />
          <div className="mt-2 flex gap-1.5">
            <button
              type="submit"
              disabled={flow.busy || flow.incomplete}
              className="rounded-sm border border-accent px-3 py-1 text-[11px] text-accent disabled:opacity-40"
            >
              {flow.recordOnly ? 'Record review' : `Confirm ${flow.pending}`}
            </button>
            <button
              type="button"
              onClick={flow.close}
              className="rounded-sm border border-line px-3 py-1 text-[11px] text-ink-muted"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {flow.panelError && (
        // td phrases policy rejections and validation errors precisely. Show
        // its message unchanged; a generic "not allowed" would lose the reason.
        <div className={errorClassName}>
          <ErrorPanel label="Transition rejected" message={flow.panelError} />
        </div>
      )}
    </>
  )
}
