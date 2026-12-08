import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiClient, type ApiSession } from '../src/api'
import { ClientProfile } from '../src/ClientProfile'

const id = '22222222-2222-4222-8222-222222222222'
const actor = '11111111-1111-4111-8111-111111111111'
const session: ApiSession = {
  user: {
    id: actor, name: 'Actual therapist', email: null, whatsapp_number: '', role: 'therapist',
    is_active: true, phone_verified_at: '2025-01-01T00:00:00Z', timezone: 'Asia/Riyadh',
  },
  access_token: 'test-access', refresh_token: 'r'.repeat(64), token_type: 'Bearer',
  expires_at: '2099-01-01T00:00:00Z', refresh_expires_at: '2099-02-01T00:00:00Z',
}
const json = (body: unknown) => new Response(JSON.stringify(body), {
  status: 200, headers: { 'Content-Type': 'application/json' },
})
async function harness(
  status = 'active',
  profileId = id,
  enrollment: unknown = { status: 'active', program_name: 'Anxiety program', package_name: 'Core 8' },
) {
  const paths: string[] = []
  const writes: unknown[] = []
  const api = new ApiClient('https://api.example.test/api/v1', vi.fn(async (input, init) => {
    const path = new URL(String(input)).pathname.replace('/api/v1', '')
    paths.push(path)
    if (init?.method === 'POST') {
      writes.push(JSON.parse(String(init.body)))
      return json({ success: true })
    }
    if (path === '/therapists/clients') return json({
      data: [{ id, full_name: 'Current client', age: 29, gender: 'female', language: 'ar', status, completed_sessions_count: 7 }],
      pagination: { current_page: 1, last_page: 1, total: 1 },
    })
    if (path.endsWith('/care-context')) return json({
      active_enrollment: enrollment,
      subscription: { verification_status: 'verified', start_date: '2026-01-01', end_date: '2026-03-01' },
    })
    if (path.endsWith('/mood')) return json({
      data: [
        { score: 3, log_date: '2026-01-01', note: null, created_at: '2026-01-01T08:00:00Z' },
        { score: 7, log_date: '2026-01-02', note: 'Better day', created_at: '2026-01-02T18:30:00Z' },
      ],
    })
    if (path.endsWith('/notes')) return json({
      notes: [{ id: 'note-1', body: 'Private observation', created_at: '2026-01-03T12:00:00Z' }],
      session_reports: [{ session_id: 'session-1', session_date: '2026-01-02', summary: 'Shared report' }],
    })
    return json({
      client: { id: profileId, full_name: 'Current client', age: 29, gender: 'female', language: 'ar' },
      clinical: { assessment_score: 11, safety_flag: false, compliance_level: 'high', latest_assessment: null },
      stats: { total_sessions: 9, completed: 7, cancelled: 2 }, sessions: [],
    })
  }) as typeof fetch)
  await api.establish(session)
  return { api, paths, writes }
}
beforeEach(() => {
  window.history.replaceState({}, '', `/clients/profile?id=${id}`)
})
describe('client profile contract and privacy', () => {
  it('rejects invalid route ids without requesting client records', async () => {
    const { api, paths } = await harness()
    window.history.replaceState({}, '', '/clients/profile?id=..%2Fother')
    render(<ClientProfile api={api} navigate={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('اختر عميلاً')
    expect(paths.filter((path) => path.startsWith('/therapists/clients'))).toEqual([])
  })
  it('does not request current clinical information for a former client', async () => {
    const { api, paths } = await harness('past')
    render(<ClientProfile api={api} navigate={vi.fn()} />)
    await screen.findByText('المعلومات الإكلينيكية الحالية غير متاحة لعميل سابق.')
    fireEvent.click(screen.getByRole('tab', { name: 'الملاحظات' }))
    expect(paths).not.toContain(`/therapists/clients/${id}`)
    expect(paths).not.toContain(`/therapists/clients/${id}/notes`)
    expect(paths).not.toContain(`/therapists/clients/${id}/care-context`)
    expect(screen.queryByLabelText('ملاحظة جديدة')).not.toBeInTheDocument()
  })
  it('reads nested program and package names from care context', async () => {
    const { api } = await harness('active', id, {
      status: 'active',
      program: { name: 'Depression program' },
      package: { name: 'Core 4' },
    })
    render(<ClientProfile api={api} navigate={vi.fn()} />)
    expect(await screen.findByText(/Depression program · Core 4 · نشط/)).toBeInTheDocument()
  })
  it('shows only real server stats and keeps unsupported calls and booking disabled', async () => {
    const { api } = await harness()
    const navigate = vi.fn()
    render(<ClientProfile api={api} navigate={navigate} />)
    await screen.findByText('درجة التقييم')
    expect(screen.getByText('9')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('مخططات التقدم والاستنتاجات الإكلينيكية غير متاحة حالياً.')).toBeInTheDocument()
    expect(await screen.findByText(/Anxiety program · Core 8 · نشط/)).toBeInTheDocument()
    expect(screen.getByText(/معتمد · من/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^حجز موعد$/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'اتصال' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'مراسلة العميل' }))
    expect(navigate).toHaveBeenCalledWith(`/chats?client=${id}`)
  })
  it('charts the patient mood with the feeling and the time it was logged', async () => {
    const { api, paths } = await harness()
    render(<ClientProfile api={api} navigate={vi.fn()} />)
    const chart = await screen.findByRole('img', { name: 'رسم المزاج لآخر 2 تسجيلات' })
    expect(chart.querySelectorAll('circle')).toHaveLength(2)
    expect(chart).toHaveTextContent('سعيد 10')
    expect(chart.querySelector('circle title')).toHaveTextContent('مكتئب · 3 / 10')
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('مرتاح · 7 / 10')
    expect(items[0]).toHaveTextContent('Better day')
    expect(items[0].querySelector('time')).toHaveTextContent('9:30 م')
    expect(screen.getByText('3 / 10')).toHaveAttribute('dir', 'ltr')
    expect(paths).toContain(`/therapists/clients/${id}/mood`)
  })
  it('separates private notes and patient-visible reports and validates the note length', async () => {
    const { api, paths, writes } = await harness()
    render(<ClientProfile api={api} navigate={vi.fn()} />)
    await screen.findByText('درجة التقييم')
    expect(paths).not.toContain(`/therapists/clients/${id}/notes`)
    fireEvent.click(screen.getByRole('tab', { name: 'الملاحظات' }))
    await screen.findByText('Private observation')
    expect(screen.getByText('ملاحظة المعالج الخاصة')).toBeInTheDocument()
    expect(screen.getByText('تقارير الجلسات (مرئية للمريض)')).toBeInTheDocument()
    expect(screen.getByText('Shared report')).toBeInTheDocument()
    const field = screen.getByLabelText('ملاحظة جديدة')
    expect(field).toHaveAttribute('maxlength', '5000')
    fireEvent.change(field, { target: { value: 'ab' } })
    expect(screen.getByRole('button', { name: 'إضافة الملاحظة' })).toBeDisabled()
    fireEvent.change(field, { target: { value: 'x'.repeat(5001) } })
    fireEvent.submit(field.closest('form')!)
    expect(writes).toEqual([])
    fireEvent.change(field, { target: { value: '  A valid private note  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'إضافة الملاحظة' }))
    await waitFor(() => expect(writes).toEqual([{ body: 'A valid private note' }]))
    await waitFor(() => expect(field).toHaveValue(''))
  })
  it('rejects mismatched server identity instead of displaying another client clinical data', async () => {
    const { api } = await harness('active', actor)
    render(<ClientProfile api={api} navigate={vi.fn()} />)
    await screen.findByText('الملف المعاد لا يطابق هذا العميل.')
    expect(screen.queryByText('درجة التقييم')).not.toBeInTheDocument()
  })
})
