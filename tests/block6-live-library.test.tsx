import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient } from '../src/api'
import { HomeworkLibrary } from '../src/HomeworkLibrary'

function client(get: ReturnType<typeof vi.fn>) {
  const user = { id: 'therapist-id' }
  return {
    getUser: () => user,
    getSessionKey: () => 1,
    subscribe: () => () => undefined,
    get,
  } as unknown as ApiClient
}

const page = (data: unknown[]) => ({ data: { data, last_page: 1 } })

beforeEach(() => {
  vi.stubEnv('VITE_DEMO_MODE', 'false')
  window.history.replaceState({}, '', '/homework')
})

describe('Block 6 — live Additional Content entry', () => {
  it('lists the therapist content from the server instead of a false empty library', async () => {
    const get = vi.fn().mockResolvedValue(
      page([
        {
          id: 'c1',
          title: 'QA Atlas Note',
          content_type: 'text',
          body: 'x',
          url: null,
          assigned_patients: [{ id: 'p1', name: 'A', assigned_at: null }],
        },
      ]),
    )
    render(<HomeworkLibrary navigate={vi.fn()} api={client(get)} />)
    expect(await screen.findByText('QA Atlas Note')).toBeInTheDocument()
    expect(screen.getByText('مُسند إلى 1')).toBeInTheDocument()
    expect(screen.queryByText('لا توجد قوالب واجبات بعد')).not.toBeInTheDocument()
    expect(get.mock.calls[0][0]).toContain('/therapists/content?per_page=100')
  })

  it('routes creation to the working clinical-record flow, never an "unavailable" notice', async () => {
    const navigate = vi.fn()
    render(<HomeworkLibrary navigate={navigate} api={client(vi.fn().mockResolvedValue(page([])))} />)
    expect(await screen.findByText('لا يوجد محتوى بعد')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /إنشاء واجب من سجل عميل/ }))
    expect(navigate).toHaveBeenCalledWith('/clients')
    expect(screen.queryByText(/غير متاحة في API المعالج/)).not.toBeInTheDocument()
  })

  it('shows a load failure with retry, distinct from the empty state', async () => {
    const get = vi.fn().mockRejectedValue(new Error('503'))
    render(<HomeworkLibrary navigate={vi.fn()} api={client(get)} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل المحتوى')
    expect(screen.queryByText('لا يوجد محتوى بعد')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إعادة المحاولة' })).toBeInTheDocument()
  })
})
