import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient } from '../src/api'
import { HomeworkLibrary } from '../src/HomeworkLibrary'

function client(get: ReturnType<typeof vi.fn>, mutate = vi.fn().mockResolvedValue({})) {
  const user = { id: 'therapist-id' }
  return {
    getUser: () => user,
    getSessionKey: () => 1,
    subscribe: () => () => undefined,
    get,
    mutate,
  } as unknown as ApiClient
}
const contentId = '11111111-1111-4111-8111-111111111111'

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

  it('routes creation to the live wizard, never an "unavailable" notice', async () => {
    const navigate = vi.fn()
    render(<HomeworkLibrary navigate={navigate} api={client(vi.fn().mockResolvedValue(page([])))} />)
    expect(await screen.findByText('لا يوجد محتوى بعد')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /إنشاء واجب جديد/ }))
    expect(navigate).toHaveBeenCalledWith('/homework/create')
    expect(screen.queryByText(/غير متاحة في API المعالج/)).not.toBeInTheDocument()
  })

  it('opens the wizard to edit an item and deletes it only after confirmation', async () => {
    const navigate = vi.fn()
    const mutate = vi.fn().mockResolvedValue({})
    const get = vi.fn().mockResolvedValue(
      page([
        { id: contentId, title: 'Sleep note', content_type: 'link', body: null, url: 'https://example.com', assigned_patients: [] },
      ]),
    )
    render(<HomeworkLibrary navigate={navigate} api={client(get, mutate)} />)
    await userEvent.click(await screen.findByRole('button', { name: 'تعديل Sleep note' }))
    expect(navigate).toHaveBeenCalledWith(`/homework/create?id=${contentId}`)
    await userEvent.click(screen.getByRole('button', { name: 'حذف Sleep note' }))
    expect(mutate).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Delete template' }))
    expect(mutate.mock.calls[0][0]).toBe(`/therapists/content/${contentId}`)
    expect(mutate.mock.calls[0][3]).toBe('DELETE')
    expect(await screen.findByText('حُذف المحتوى من المكتبة.')).toBeInTheDocument()
  })

  it('shows a load failure with retry, distinct from the empty state', async () => {
    const get = vi.fn().mockRejectedValue(new Error('503'))
    render(<HomeworkLibrary navigate={vi.fn()} api={client(get)} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل المحتوى')
    expect(screen.queryByText('لا يوجد محتوى بعد')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إعادة المحاولة' })).toBeInTheDocument()
  })
})
