import { describe, expect, it, beforeAll, afterAll, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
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

describe('IssueRows actions menu', () => {
  const toggle = (id = 'td-a1b2') => screen.getByRole('button', { name: `Actions for ${id}` })

  it("lists exactly td's transitions in a menu at the toggle", async () => {
    renderRows([startable])

    expect(toggle()).toHaveAttribute('aria-haspopup', 'menu')
    await userEvent.click(toggle())

    const menu = screen.getByRole('menu', { name: 'Actions for td-a1b2' })
    const items = within(menu).getAllByRole('menuitem').map(i => i.textContent)
    expect(items).toEqual(['Start', 'Block'])
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
  })

  it('renders no toggle when td reported no transitions', () => {
    renderRows([
      makeIssue({ id: 'td-none', available_transitions: undefined }),
      makeIssue({ id: 'td-empty', available_transitions: [] }),
    ])

    expect(screen.queryByRole('button', { name: /^Actions for/ })).not.toBeInTheDocument()
  })

  it('fires a plain transition with the row revision, then closes', async () => {
    let ifMatch: string | null = null
    server.use(http.post('/v1/issues/td-a1b2/start', ({ request }) => {
      ifMatch = request.headers.get('If-Match')
      return HttpResponse.json({ ok: true, data: { issue: startable } })
    }))
    renderRows([startable])

    await userEvent.click(toggle())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Start' }))

    await expect.poll(() => ifMatch).toBe('"rev-1"')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
  })

  it('turns into the reason form for an action that takes one', async () => {
    let sent: unknown
    server.use(http.post('/v1/issues/td-a1b2/block', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ ok: true, data: { issue: startable } })
    }))
    renderRows([startable])

    await userEvent.click(toggle())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Block' }))

    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Reason')).toHaveFocus()
    await userEvent.type(screen.getByLabelText('Reason'), 'waiting on upstream')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm block' }))

    await expect.poll(() => sent).toEqual({ reason: 'waiting on upstream' })
    await waitFor(() => expect(screen.queryByLabelText('Reason')).not.toBeInTheDocument())
  })

  it('goes back to the choices when the form is cancelled', async () => {
    renderRows([startable])

    await userEvent.click(toggle())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Block' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.getByRole('menuitem', { name: 'Start' })).toHaveFocus()
  })

  it("shows td's refusal verbatim and stays open", async () => {
    server.use(http.post('/v1/issues/td-a1b2/start', () =>
      HttpResponse.json({
        ok: false,
        error: { code: 'forbidden', message: 'you implemented this issue, so you cannot approve it' },
      }, { status: 403 })))
    renderRows([startable])

    await userEvent.click(toggle())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Start' }))

    expect(await screen.findByText('you implemented this issue, so you cannot approve it')).toBeInTheDocument()
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('moves between items with the arrow keys, starting on the first', async () => {
    renderRows([startable])

    await userEvent.click(toggle())
    expect(screen.getByRole('menuitem', { name: 'Start' })).toHaveFocus()

    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Block' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Start' })).toHaveFocus()
    await userEvent.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Block' })).toHaveFocus()
  })

  // One highlight, not two: the item under the pointer takes focus, so the
  // first item does not stay lit beside the one being pointed at.
  it('moves focus to the item under the pointer', async () => {
    renderRows([startable])

    await userEvent.click(toggle())
    expect(screen.getByRole('menuitem', { name: 'Start' })).toHaveFocus()
    await userEvent.hover(screen.getByRole('menuitem', { name: 'Block' }))

    expect(screen.getByRole('menuitem', { name: 'Block' })).toHaveFocus()
    // And the arrow keys carry on from there.
    await userEvent.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Start' })).toHaveFocus()
  })

  it('closes on Escape and gives focus back to the toggle', async () => {
    renderRows([startable])

    await userEvent.click(toggle())
    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(toggle()).toHaveFocus()
  })

  it('closes on a click anywhere else', async () => {
    renderRows([startable])

    await userEvent.click(toggle())
    await userEvent.click(screen.getByText('An issue td lets this session start'))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('closes when its own toggle is clicked again', async () => {
    renderRows([startable])

    await userEvent.click(toggle())
    await userEvent.click(toggle())

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('keeps one menu open at a time', async () => {
    const other = makeIssue({ id: 'td-c3d4', status: 'open', available_transitions: ['start'] })
    renderRows([startable, other])

    await userEvent.click(toggle())
    await userEvent.click(toggle('td-c3d4'))

    expect(screen.getAllByRole('menu')).toHaveLength(1)
    expect(screen.getByRole('menu', { name: 'Actions for td-c3d4' })).toBeInTheDocument()
  })

  it('marks the row whose menu is open', async () => {
    const other = makeIssue({
      id: 'td-c3d4', title: 'A second row nobody opened', status: 'open', available_transitions: ['start'],
    })
    renderRows([startable, other])

    await userEvent.click(toggle())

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
