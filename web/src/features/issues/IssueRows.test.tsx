import { describe, expect, it, beforeAll, afterAll, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { setupServer } from 'msw/node'
import { http, HttpResponse } from 'msw'
import IssueRows from './IssueRows'
import { makeIssue } from './issue.fixture'
import { projectHandler } from '../../testing/project'
import type { Issue } from '../../api/types'

const server = setupServer(projectHandler)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

function renderRows(issues: Issue[]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <IssueRows
          issues={issues}
          sort={{ key: 'priority', direction: 'asc' }}
          onSortChange={() => {}}
          truncated={false}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const startable = makeIssue({
  id: 'td-a1b2', title: 'An issue td lets this session start', status: 'open',
  available_transitions: ['start', 'block'], revision: 'rev-1',
})

describe('IssueRows actions', () => {
  it("offers td's transitions for a row without leaving the list", async () => {
    renderRows([startable])

    await userEvent.click(screen.getByRole('button', { name: 'Actions for td-a1b2' }))

    const panel = screen.getByRole('dialog', { name: 'Actions for td-a1b2' })
    expect(within(panel).getByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Block' })).toBeInTheDocument()
    // Exactly what td reported: no close, no review.
    expect(within(panel).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Request review' })).not.toBeInTheDocument()
  })

  it('renders no actions button when td reported no transitions', () => {
    renderRows([
      makeIssue({ id: 'td-none', available_transitions: undefined }),
      makeIssue({ id: 'td-empty', available_transitions: [] }),
    ])

    expect(screen.queryByRole('button', { name: /^Actions for/ })).not.toBeInTheDocument()
  })

  it('sends the transition to td with the row revision, then closes', async () => {
    let ifMatch: string | null = null
    server.use(http.post('/v1/issues/td-a1b2/start', ({ request }) => {
      ifMatch = request.headers.get('If-Match')
      return HttpResponse.json({ ok: true, data: { issue: startable } })
    }))
    renderRows([startable])

    await userEvent.click(screen.getByRole('button', { name: 'Actions for td-a1b2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Start' }))

    await expect.poll(() => ifMatch).toBe('"rev-1"')
    expect(await screen.findByRole('button', { name: 'Actions for td-a1b2' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it("shows td's refusal verbatim and keeps the panel open", async () => {
    server.use(http.post('/v1/issues/td-a1b2/start', () =>
      HttpResponse.json({
        ok: false,
        error: { code: 'forbidden', message: 'you implemented this issue, so you cannot approve it' },
      }, { status: 403 })))
    renderRows([startable])

    await userEvent.click(screen.getByRole('button', { name: 'Actions for td-a1b2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Start' }))

    expect(await screen.findByText('you implemented this issue, so you cannot approve it')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Actions for td-a1b2' })).toBeInTheDocument()
  })

  it('closes on Escape and gives focus back to the button that opened it', async () => {
    renderRows([startable])
    const toggle = screen.getByRole('button', { name: 'Actions for td-a1b2' })

    await userEvent.click(toggle)
    expect(screen.getByRole('dialog')).toHaveFocus()
    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(toggle).toHaveFocus()
  })

  it('keeps one panel open at a time', async () => {
    const other = makeIssue({ id: 'td-c3d4', status: 'open', available_transitions: ['start'] })
    renderRows([startable, other])

    await userEvent.click(screen.getByRole('button', { name: 'Actions for td-a1b2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Actions for td-c3d4' }))

    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: 'Actions for td-c3d4' })).toBeInTheDocument()
  })

  it('puts the transitions and Dismiss on one row, without repeating the id', async () => {
    renderRows([startable])

    await userEvent.click(screen.getByRole('button', { name: 'Actions for td-a1b2' }))

    const panel = screen.getByRole('dialog', { name: 'Actions for td-a1b2' })
    expect(within(panel).queryByText(/Actions:/)).not.toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
  })

  it('marks the row whose panel is open', async () => {
    const other = makeIssue({
      id: 'td-c3d4', title: 'A second row nobody opened', status: 'open', available_transitions: ['start'],
    })
    renderRows([startable, other])

    await userEvent.click(screen.getByRole('button', { name: 'Actions for td-a1b2' }))

    const open = screen.getByRole('link', { name: /An issue td lets this session start/ })
    const closed = screen.getByRole('link', { name: /A second row nobody opened/ })
    expect(open).toHaveAttribute('data-actions-open')
    expect(closed).not.toHaveAttribute('data-actions-open')
  })

  it('still opens the issue from the row itself', () => {
    renderRows([startable])

    expect(screen.getByRole('link', { name: /An issue td lets this session start/ }))
      .toHaveAttribute('href', '/issues/td-a1b2')
  })
})
