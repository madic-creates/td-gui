import { useIssues, type IssueListParams } from '../../api/queries'
import { ApiError } from '../../api/client'
import ErrorPanel from '../../components/ErrorPanel'
import EmptyState from '../../components/EmptyState'
import SkeletonRows from '../../components/SkeletonRows'
import IssueRows from './IssueRows'
import type { Sort } from './ordering'

interface Props {
  /** `params.query` decides the set; the status chips narrow it. */
  params: IssueListParams & { query: string }
  sort: Sort
  onSortChange: (sort: Sort) => void
}

/**
 * The list, for a TDQ query.
 *
 * td serve runs the expression itself (`GET /v1/issues?q=`), so the rows are
 * the same issue objects the plain list carries, available_transitions
 * included. The status chips ride along as `status=`, which td applies to the
 * query's result: the expression decides the set and the chips narrow it,
 * both on td's side.
 *
 * Unlike the plain list, a query includes closed issues unless it says
 * otherwise. That is td's reading of TDQ, the same as `td query`.
 */
export default function QueryResults({ params, sort, onSortChange }: Props) {
  const { data, error, isPending } = useIssues(params)

  if (isPending) return <SkeletonRows />

  if (error) {
    // No link to the grammar here: IssueFilters already shows one directly
    // under the input, which is where the reader's eye and cursor are, and
    // it stays on screen for as long as the box holds a query.
    return (
      <div className="p-4">
        <ErrorPanel
          label="Query failed"
          message={error instanceof ApiError ? error.message : String(error)}
        />
      </div>
    )
  }

  if (data.issues.length === 0) {
    return (
      <EmptyState
        message="No issues match this query."
        hint={
          params.status
            ? 'Try clearing the status filters.'
            : 'Widen it, or drop the leading ? to search the text instead.'
        }
      />
    )
  }

  // Read from td's own `has_more` rather than inferred from a full page:
  // whether the answer is complete is td's to say.
  return (
    <IssueRows
      issues={data.issues}
      sort={sort}
      onSortChange={onSortChange}
      truncated={data.has_more}
      notice={
        data.has_more && (
          <>
            Showing {data.issues.length} of {data.total}, narrow the query to see
            the rest.
          </>
        )
      }
    />
  )
}
