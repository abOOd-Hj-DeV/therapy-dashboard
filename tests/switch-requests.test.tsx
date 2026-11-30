import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SwitchRequests } from '../src/SwitchRequests'
import { ApiError, type ApiClient } from '../src/api'

const id = '0190a000-0000-7000-8000-000000000001'
const page = (data: unknown[]) => ({ data, pagination: { current_page: 1, last_page: 1, per_page: 15, total: data.length } })
const request = { id, patient_name: 'مريض اصطناعي', old_therapist_name: 'معالج سابق', reason: 'أفضّل أسلوباً علاجياً مختلفاً', requested_at: '2026-10-01T07:00:00Z' }

function client(mutate: ReturnType<typeof vi.fn>) {
  let rows: unknown[] = [request]
  const user = { id: 'alternative-therapist' }
  const get = vi.fn(async () => page(rows))
  const api = { getUser: () => user, getSessionKey: () => 1, subscribe: () => () => undefined, get, mutate } as unknown as ApiClient
  return { api, get, answered: () => { rows = [] } }
}

describe('alternative therapist switch requests', () => {
  it.each([
    ['قبول استقبال المريض', 'accept', /بانتظار القرار النهائي من الإدارة/],
    ['رفض الطلب', 'decline', /بقي المريض مع معالجه الحالي/],
  ] as const)('%s sends one decision and explains that nothing is reassigned', async (label, action, message) => {
    const mutate = vi.fn()
    const { api, answered } = client(mutate)
    mutate.mockImplementation(async () => { answered(); return {} })
    render(<SwitchRequests api={api} navigate={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'مريض اصطناعي' })).toBeInTheDocument()
    expect(screen.getByText('أفضّل أسلوباً علاجياً مختلفاً')).toBeInTheDocument()
    const button = screen.getByRole('button', { name: label })
    fireEvent.click(button)
    fireEvent.click(button)

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(mutate).toHaveBeenCalledTimes(1)
    expect(mutate).toHaveBeenCalledWith(`/therapists/me/switch-requests/${id}/decide`, { action }, { idempotencyKey: `switch-${id}-${action}` })
    expect(await screen.findByText('لا توجد طلبات تحويل بانتظار ردّك.')).toBeInTheDocument()
  })

  it('reports an already-answered request and refreshes instead of claiming success', async () => {
    const mutate = vi.fn()
    const { api, answered } = client(mutate)
    mutate.mockImplementation(async () => { answered(); throw new ApiError(409) })
    render(<SwitchRequests api={api} navigate={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'قبول استقبال المريض' }))

    expect(await screen.findByText('لا توجد طلبات تحويل بانتظار ردّك.')).toBeInTheDocument()
    expect(screen.queryByText(/تم تسجيل/)).not.toBeInTheDocument()
  })

  it('distinguishes a failed load from an empty list', async () => {
    const { api, get } = client(vi.fn())
    get.mockRejectedValue(new ApiError(500))
    render(<SwitchRequests api={api} navigate={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('تعذر تحميل طلبات التحويل.')
    expect(screen.queryByText('لا توجد طلبات تحويل بانتظار ردّك.')).not.toBeInTheDocument()
  })
})
