import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import StatusTag from '../../components/StatusTag'
import PriorityTag from '../../components/PriorityTag'
import IssueGroupHeader from './IssueGroupHeader'
import IssueListHeader from './IssueListHeader'
import { groupByStatus, type Sort } from './ordering'
import { listStateFor } from './listUrl'
import { relativeTime } from '../../lib/format'
import { COL, ROW } from './columns'
import RowActionsMenu from './RowActionsMenu'
import { MoreIcon } from '../../components/Icon'
import type { Issue } from '../../api/types'

interface Props {
  issues: Issue[]
  sort: Sort
  onSortChange: (sort: Sort) => void
  /**
   * True when what is rendered is only part of what the reader asked for, so
   * every group count is a lower bound. Both paths can hit this for different
   * reasons: a capped list fetch, or query hits the index cannot resolve.
   */
  truncated: boolean
  /** Says what is missing and why. Rendered above the column header. */
  notice?: ReactNode
}

/**
 * The list body: a notice bar, the sort header, and the status groups.
 *
 * Shared by both paths into the list, full-text search and a TDQ query, both
 * through /v1/issues, so that a query result is not a second kind of row with
 * its own drift. Same objects, same grouping, same sort, same markup.
 *
 * A row whose issue carries available_transitions gets an actions toggle at
 * its end, opening td's transitions as a menu there. One menu at a time: a
 * second toggle moves it rather than stacking two.
 */
export default function IssueRows({ issues, sort, onSortChange, truncated, notice }: Props) {
  const groups = groupByStatus(issues, sort)
  // The filter the reader is looking at, handed to the detail view so its
  // back link returns to this list rather than an unfiltered one.
  const fromList = listStateFor(useLocation().search)
  const [openId, setOpenId] = useState<string | null>(null)
  const toggles = useRef(new Map<string, HTMLButtonElement>())
  /** Closes the menu, handing focus back to the toggle that opened it. */
  const close = useCallback((id: string, returnFocus = true) => {
    setOpenId(current => (current === id ? null : current))
    if (returnFocus) toggles.current.get(id)?.focus()
  }, [])
  return (
    <>
      {notice && (
        <p className="border-b border-line bg-surface-inset px-4 py-1.5 text-[11px] text-ink-muted">
          {notice}
        </p>
      )}
      <IssueListHeader sort={sort} onChange={onSortChange} />
      {groups.map(group => (
        <section key={group.status} aria-label={group.status}>
          <IssueGroupHeader
            status={group.status}
            count={group.issues.length}
            truncated={truncated}
          />
          <ul>
            {group.issues.map(issue => {
              const open = openId === issue.id
              return (
              <li key={issue.id} className="relative">
                <Link
                  to={`/issues/${issue.id}`}
                  state={fromList}
                  // While its menu is open the row keeps the hover look, so
                  // the menu reads as belonging to it.
                  data-actions-open={open || undefined}
                  className={`${ROW} hover:bg-surface-hover hover:shadow-[inset_2px_0_0_var(--color-accent)] ${open ? 'bg-surface-hover shadow-[inset_2px_0_0_var(--color-accent)]' : ''}`}
                >
                  <span className={`${COL.id} font-mono text-ink-faint`}>{issue.id}</span>
                  <span className={`${COL.title} text-ink`}>{issue.title}</span>
                  <span className={COL.priority}><PriorityTag priority={issue.priority} /></span>
                  <time
                    dateTime={issue.updated_at}
                    title={issue.updated_at}
                    className={`${COL.updated} text-ink-faint`}
                  >
                    {relativeTime(issue.updated_at)}
                  </time>
                  <span className={COL.status}><StatusTag status={issue.status} /></span>
                  <span className={COL.actions} />
                </Link>
                {/* Over the row's reserved actions cell rather than inside the
                    link: a button cannot nest in an anchor. Absent when td
                    reported no transitions, the same rule TransitionBar keeps. */}
                {issue.available_transitions?.length ? (
                  <button
                    type="button"
                    ref={el => {
                      if (el) toggles.current.set(issue.id, el)
                      else toggles.current.delete(issue.id)
                    }}
                    aria-label={`Actions for ${issue.id}`}
                    aria-haspopup="menu"
                    aria-expanded={open}
                    onClick={() => (open ? close(issue.id) : setOpenId(issue.id))}
                    className={`absolute right-4 top-0 flex h-row w-6 items-center justify-center ${open ? 'text-accent' : 'text-ink-faint hover:text-ink'}`}
                  >
                    <MoreIcon />
                  </button>
                ) : null}
                {open && (
                  <RowActionsMenu
                    issue={issue}
                    isAnchor={target => toggles.current.get(issue.id)?.contains(target) ?? false}
                    onClose={returnFocus => close(issue.id, returnFocus)}
                  />
                )}
              </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}
