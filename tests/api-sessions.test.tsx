import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiClient, type ApiSession } from '../src/api'
import { Dashboard } from '../src/Dashboard'
import { Sessions } from '../src/Sessions'
import { SessionDetails } from '../src/SessionDetails'
import {
  careCategory,
  careDate,
  careMeetingUrl,
  type CareClient,
  type CareContent,
  type CareSession,
} from '../src/api-sessions-and-clinical-support'

const therapistId = '11111111-1111-4111-8111-111111111111'
const patientId = '22222222-2222-4222-8222-222222222222'
const sessionId = '33333333-3333-4333-8333-333333333333'
const contentId = '44444444-4444-4444-8444-444444444444'
const moduleId = '55555555-5555-4555-8555-555555555555'
const secondId = '66666666-6666-4666-8666-666666666666'
const depressionCategoryId = '77777777-7777-4777-8777-777777777777'
const addictionCategoryId = '88888888-8888-4888-8888-888888888888'
const alternativePackageId = '99999999-9999-4999-8999-999999999999'
const addictionPackageId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const userSession: ApiSession = {
  user: {
    id: therapistId,
    name: 'Real therapist',
    email: null,
    whatsapp_number: '',
    role: 'therapist',
    is_active: true,
    phone_verified_at: '2025-01-01T00:00:00Z',
    timezone: 'Asia/Riyadh',
  },
  access_token: 'test-access',
  refresh_token: 'r'.repeat(64),
  token_type: 'Bearer',
  expires_at: '2099-01-01T00:00:00Z',
  refresh_expires_at: '2099-02-01T00:00:00Z',
}
const canonical: CareSession = {
  id: sessionId,
  patient_id: patientId,
  therapist_id: therapistId,
  session_date: '2025-01-01',
  session_time: '10:00:00',
  starts_at: '2025-01-01T10:00:00Z',
  local: { date: '2025-01-01', time: '13:00', timezone: 'Asia/Riyadh' },
  medium: 'meet',
  price: '0.00',
  status: 'confirmed',
  is_initial: false,
  payment_status: 'free',
  link: 'https://meet.google.com/abc-defg-hij',
  summary: null,
  report_revision: 0,
  attendance_confirmed_at: '2025-01-01T10:00:00Z',
  reschedule: null,
  cancellation: null,
}
const client: CareClient = {
  id: patientId,
  full_name: 'Actual client',
  age: 34,
  gender: 'female',
  language: 'ar',
  status: 'active',
  completed_sessions_count: 7,
}
const content: CareContent = {
  id: contentId,
  title: 'Real library exercise',
  content_type: 'text',
  body: '<script>not executable</script>',
  url: null,
  assigned_patients: [],
}
const depressionCategory = {
  id: depressionCategoryId,
  key: 'depression',
  name_ar: 'اكتئاب',
  name_en: null,
}
const addictionCategory = {
  id: addictionCategoryId,
  key: 'addiction',
  name_ar: 'إدمان',
  name_en: null,
}
const depressionPackage = {
  id: contentId,
  name: 'Depression package',
  program_id: secondId,
  program_name: 'Depression program',
  number_of_sessions: 8,
  duration_days: 56,
  price: '400.00',
  therapeutic_category_id: depressionCategoryId,
  therapeutic_category: depressionCategory,
}
const depressionAlternativePackage = {
  ...depressionPackage,
  id: alternativePackageId,
  name: 'Depression alternative package',
  number_of_sessions: 0,
  price: '120.00',
}
const addictionPackage = {
  ...depressionPackage,
  id: addictionPackageId,
  name: 'Addiction package',
  program_id: moduleId,
  program_name: 'Addiction program',
  therapeutic_category_id: addictionCategoryId,
  therapeutic_category: addictionCategory,
}
const packageOptionGroups = [
  {
    program_id: secondId,
    program_name: 'Depression program',
    therapeutic_category_id: depressionCategoryId,
    therapeutic_category: depressionCategory,
    packages: [depressionPackage, depressionAlternativePackage],
  },
  {
    program_id: moduleId,
    program_name: 'Addiction program',
    therapeutic_category_id: addictionCategoryId,
    therapeutic_category: addictionCategory,
    packages: [addictionPackage],
  },
]
const emptyCareContext = {
  patient_id: patientId,
  diagnosis: null,
  current_recommendation: null,
  active_enrollment: null,
  subscription: null,
  progress_summary: null,
}
function careContextFixture(overrides: Record<string, unknown>) {
  return { ...emptyCareContext, ...overrides }
}
type Call = {
  path: string
  method: string
  body: unknown
  key: string | null
  signal: AbortSignal | null | undefined
}
type Override = (call: Call) => Response | Promise<Response> | undefined
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function harness(
  options: {
    session?: Partial<CareSession>
    past?: boolean
    pagination?: boolean
    override?: Override
  } = {},
) {
  let current = { ...canonical, ...options.session }
  let shared = false
  let created = false
  let hidden = false
  let careContext = {
    patient_id: patientId,
    diagnosis: null as null | {
      id: string
      status: string
      severity_text: string | null
      note: string | null
      created_at: string
      category: { id: string; key: string; name_ar: string; name_en: null }
    },
    current_recommendation: null as null | {
      id: string
      status: string
      note: string | null
      decision_reason: string | null
      package: { id: string; name: string; number_of_sessions: number; duration_days: number; price: string }
      selected_package: null | { id: string; name: string; number_of_sessions: number; duration_days: number; price: string }
      program: { id: string; name: string }
    },
    active_enrollment: null as null | {
      id: string
      status: string
      sessions_total: number
      sessions_used: number
      sessions_remaining: number
      completed_at: string | null
      package: { id: string; name: string; number_of_sessions: number; duration_days: number; price: string }
      program: { id: string; name: string }
    },
    subscription: null as null | {
      verification_status: string
      start_date: string
      end_date: string
    },
    progress_summary: null as null | {
      status: string
      completed_modules: number
      total_modules: number
      completion_percentage: number
    },
  }
  const notes: { id: string; session_id: string | null; body: string; created_at: string }[] = []
  const calls: Call[] = []
  const transport = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const headers = new Headers(init?.headers)
    const call = {
      path: url.pathname.replace('/api/v1', '') + url.search,
      method: init?.method || 'GET',
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined,
      key: headers.get('Idempotency-Key'),
      signal: init?.signal,
    }
    calls.push(call)
    const custom = options.override?.(call)
    if (custom) return custom
    const path = url.pathname.replace('/api/v1', '')
    if (path === '/therapists/me/dashboard')
      return json({
        therapist: {
          id: therapistId,
          full_name: 'Real therapist',
          rating: 4.2,
          approval_status: 'approved',
        },
        clients_count: 1,
        clients_limit: 10,
        can_accept_clients: true,
        stats: { pending: 2, confirmed: 3, completed: 7, today: 4 },
        timezone: 'Asia/Riyadh',
        upcoming_sessions: [{ summary: 'raw rows must not be used as canonical cards' }],
      })
    if (path === '/therapists/me/sessions')
      return json({
        data:
          options.pagination && url.searchParams.get('page') === '2'
            ? [{ ...current, id: secondId, status: 'completed' }]
            : [current],
        pagination: {
          current_page: Number(url.searchParams.get('page')),
          last_page: options.pagination ? 2 : 1,
          total: options.pagination ? 2 : 1,
        },
      })
    if (path === '/therapists/clients')
      return json({
        data: [{ ...client, status: options.past ? 'past' : 'active' }],
        pagination: { current_page: 1, last_page: 1, total: 1 },
      })
    if (path === `/therapists/clients/${patientId}`)
      return json({
        client,
        clinical: {
          assessment_score: 9,
          safety_flag: false,
          compliance_level: 'medium',
          latest_assessment: { type: 'phq9', score: 9, completed_at: '2025-01-01T00:00:00Z' },
        },
        sessions: [current],
        stats: { total_sessions: 1, completed: 0, cancelled: 0 },
      })
    if (path === `/therapists/clients/${patientId}/notes`) {
      if (call.method === 'POST') {
        const payload = call.body as { body: string; session_id?: string }
        notes.push({
          id: contentId,
          session_id: payload.session_id || null,
          body: payload.body,
          created_at: '2025-01-01T00:00:00Z',
        })
        return json({ message: 'Note added.', note: notes[notes.length - 1] }, 201)
      }
      return json({ notes, session_reports: [] })
    }
    if (path === `/therapists/clients/${patientId}/modules`)
      return json({
        patient_id: patientId,
        has_active_subscription: true,
        programs: [
          {
            id: secondId,
            name: 'Real program',
            modules: [
              {
                id: moduleId,
                title: 'Real module',
                is_hideable: true,
                is_hidden: hidden,
                locked: false,
                lock_reason: null,
                status: 'pending',
                completed_at: null,
                homework_prompt: 'Describe your day',
                homework: { response: 'Actual patient response' },
                homework_submitted_at: '2025-01-01T00:00:00Z',
              },
            ],
          },
        ],
      })
    if (path === `/therapists/clients/${patientId}/modules/${moduleId}/hide`) {
      hidden = call.method === 'POST'
      return json({ message: 'Visibility updated.', module: { id: moduleId, is_hidden: hidden } })
    }
    if (path === '/therapists/content') {
      if (call.method === 'POST') {
        created = true
        shared = true
        return json({ content }, 201)
      }
      const item = {
        ...content,
        assigned_patients: shared
          ? [{ id: patientId, name: client.full_name, assigned_at: null }]
          : [],
      }
      return json({
        data: {
          data:
            url.searchParams.has('patient_id') && !shared
              ? []
              : created
                ? [item, { ...item, id: secondId, title: 'New created content' }]
                : [item],
          current_page: 1,
          last_page: 1,
          total: 1,
        },
      })
    }
    if (path === `/therapists/content/${contentId}/assign` && call.method === 'POST') {
      shared = true
      return json({ content })
    }
    if (
      path === `/therapists/content/${contentId}/assign/${patientId}` &&
      call.method === 'DELETE'
    ) {
      shared = false
      return json({ content })
    }
    if (path === `/therapists/clients/${patientId}/care-context`)
      return json(careContext)
    if (path === '/therapists/package-options') {
      const category = url.searchParams.get('therapeutic_category_id')
      return json({
        programs: packageOptionGroups.filter(
          (group) => !category || group.therapeutic_category_id === category,
        ),
      })
    }
    if (path === `/sessions/${sessionId}/recommendation` && call.method === 'POST') {
      const payload = call.body as {
        diagnosis: { therapeutic_category_id: string; severity_text: string | null; note: string | null }
        package_id: string
        note: string | null
      }
      const selected = [depressionPackage, depressionAlternativePackage, addictionPackage].find(
        (item) => item.id === payload.package_id,
      )
      if (!selected || selected.therapeutic_category_id !== payload.diagnosis.therapeutic_category_id)
        return json({ message: 'Package does not match diagnosis.', errors: { package_id: ['mismatch'] } }, 422)
      careContext = {
        ...careContext,
        diagnosis: {
          id: moduleId,
          status: 'active',
          severity_text: payload.diagnosis.severity_text,
          note: payload.diagnosis.note,
          created_at: '2025-01-02T00:00:00Z',
          category: depressionCategory,
        },
        current_recommendation: {
          id: secondId,
          status: 'pending',
          note: payload.note,
          decision_reason: null,
          package: selected,
          selected_package: null,
          program: { id: selected.program_id, name: selected.program_name },
        },
      }
      return json({ recommendation: careContext.current_recommendation }, 201)
    }
    if (path === `/sessions/${sessionId}`) return json({ session: current, status_log: [] })
    if (path.startsWith(`/sessions/${sessionId}/`) && call.method === 'POST') {
      if (path.endsWith('/confirm')) current = { ...current, status: 'confirmed' }
      if (path.endsWith('/complete') || path.endsWith('/report'))
        current = {
          ...current,
          status: 'completed',
          summary: (call.body as { summary: string }).summary,
        }
      if (path.endsWith('/cancel') || path.endsWith('/cancel/decide'))
        current = { ...current, status: 'cancelled', cancellation: null }
      if (path.endsWith('/reschedule/decide')) current = { ...current, reschedule: null }
      if (path.endsWith('/link'))
        current = { ...current, link: (call.body as { link: string }).link }
      return json({ session: current })
    }
    return json({ message: 'not available' }, 404)
  })
  const api = new ApiClient('https://api.example.test/api/v1', transport as typeof fetch)
  await api.establish(userSession)
  return { api, calls, transport, writes: () => calls.filter((call) => call.method !== 'GET') }
}

beforeEach(() => {
  window.history.replaceState({}, '', `/sessions/upcoming?id=${sessionId}`)
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
})

function expectNoPatientActions(calls: Call[]) {
  expect(
    calls.some(
      (call) =>
        call.path === '/sessions' ||
        call.path.startsWith('/sessions?') ||
        call.path === '/sessions/book' ||
        /\/(attendance|proof)$/.test(call.path) ||
        /\/sessions\/[^/]+\/reschedule$/.test(call.path) ||
        call.path.startsWith('/patients/'),
    ),
  ).toBe(false)
}

describe('live therapist sessions and clinical records', () => {
  it('loads all owned session pages, joins real clients, and routes by UUID', async () => {
    const state = await harness({ pagination: true })
    const navigate = vi.fn()
    render(<Sessions api={state.api} navigate={navigate} />)
    expect(await screen.findByRole('heading', { name: 'كل الجلسات' })).toBeInTheDocument()
    expect(
      state.calls.some((call) => call.path === '/therapists/me/sessions?per_page=50&page=2'),
    ).toBe(true)
    expect(screen.getAllByText('Actual client')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'حجز جلسة جديدة' })).toBeDisabled()
    expect(screen.queryByText('أحمد محمد')).not.toBeInTheDocument()
    await userEvent.click(
      screen.getAllByRole('button', { name: 'فتح جلسة Actual client' })[0],
    )
    expect(navigate).toHaveBeenCalledWith(`/sessions/upcoming?id=${sessionId}`)
    expectNoPatientActions(state.calls)
  })

  it('uses dashboard counts, not raw dashboard sessions or fictional attendance/trends', async () => {
    const state = await harness()
    render(<Dashboard api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByRole('heading', { name: 'Real therapist' })).toBeInTheDocument()
    expect(screen.getByText('لديك اليوم 4 من الجلسات المؤكدة أو التي تنتظر التأكيد.')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'جلسات مكتملة' }).parentElement,
    ).toHaveTextContent('7')
    expect(screen.queryByText(/نسبة الحضور: 95%/)).not.toBeInTheDocument()
    expect(screen.queryByText(/raw rows must/)).not.toBeInTheDocument()
    expectNoPatientActions(state.calls)
  })

  it('direct-client routes load the actual clinical record and post a private note without a fake session', async () => {
    window.history.replaceState({}, '', `/sessions/upcoming?client=${patientId}`)
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    const input = await screen.findByRole('textbox', { name: 'ملاحظة جديدة' })
    await userEvent.type(input, 'Actual private clinical note')
    await waitFor(() => expect(screen.getByRole('button', { name: 'إضافة الملاحظة' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'إضافة الملاحظة' }))
    await screen.findByText('Actual private clinical note')
    expect(state.writes()[0]).toMatchObject({
      path: `/therapists/clients/${patientId}/notes`,
      body: { body: 'Actual private clinical note' },
    })
    expect(state.calls.some((call) => call.path.startsWith('/sessions/'))).toBe(false)
    expect(screen.getByText('Actual patient response', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).toBeDisabled()
    expectNoPatientActions(state.calls)
  })

  it('never substitutes a name/client query for the patient on the canonical session', async () => {
    window.history.replaceState(
      {},
      '',
      `/sessions/upcoming?id=${sessionId}&client=${secondId}&patient=Fake`,
    )
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await screen.findByRole('heading', { name: 'Actual client' })
    await userEvent.click(screen.getByRole('tab', { name: 'سجل الجلسة' }))
    await userEvent.type(screen.getByLabelText('ملاحظة جديدة'), 'Session-bound private note')
    await waitFor(() => expect(screen.getByRole('button', { name: 'إضافة الملاحظة' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'إضافة الملاحظة' }))
    await waitFor(() => expect(state.writes()).toHaveLength(1))
    expect(state.writes()[0].body).toEqual({
      body: 'Session-bound private note',
      session_id: sessionId,
    })
    expect(state.calls.some((call) => call.path.includes(`/clients/${secondId}`))).toBe(false)
  })

  it('keeps former-client current assessments/homework private and disables new clinical writes', async () => {
    const state = await harness({ past: true })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByText(/هذا عميل سابق\. لا تُحمَّل التقييمات والواجبات الحالية؛ تبقى سجلات الجلسات السابقة متاحة\. الإضافات الإكلينيكية الجديدة تتطلب إسناداً حالياً\./)).toBeInTheDocument()
    expect(
      state.calls.some(
        (call) =>
          call.path.startsWith(`/therapists/clients/${patientId}`) ||
          call.path.startsWith('/therapists/content'),
      ),
    ).toBe(false)
    expect(screen.queryByRole('button', { name: 'إضافة الملاحظة' })).not.toBeInTheDocument()
    expectNoPatientActions(state.calls)
  })

  it('does not load or edit clinical recommendations for a former client completed session', async () => {
    const state = await harness({
      past: true,
      session: { status: 'completed', summary: 'Historical shared report' },
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await screen.findByText('السجل الإكلينيكي غير متاح')
    expect(screen.getByText('Historical shared report', { selector: 'p' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'تعديل التوصية' })).not.toBeInTheDocument()
    expect(state.calls.some((call) => call.path.endsWith('/recommendation'))).toBe(false)
    expect(state.writes()).toHaveLength(0)
  })

  it('confirms only payment-eligible sessions and does not fabricate patient attendance', async () => {
    const state = await harness({ session: { status: 'pending', attendance_confirmed_at: null } })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'تأكيد الجلسة' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'تأكيد الجلسة' }))
    await waitFor(() => expect(state.writes()[0]?.path).toBe(`/sessions/${sessionId}/confirm`))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إنهاء الجلسة' })).toBeDisabled(),
    )
    expect(screen.getByText(/بانتظار أن يؤكد المريض حضوره/)).toBeInTheDocument()
    expectNoPatientActions(state.calls)
  })

  it('requires an explicit destructive warning for cancellation rejection, which also cancels', async () => {
    const state = await harness({
      session: {
        cancellation: { pending: true, requested_at: '2025-01-01T00:00:00Z', forfeited: false },
      },
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'الإلغاء مع خصم الجلسة' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'الإلغاء مع خصم الجلسة' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('يُلغي الجلسة أيضاً')
    expect(dialog).toHaveTextContent('لا يبقي الموعد')
    expect(state.writes()).toHaveLength(0)
    await userEvent.click(within(dialog).getByRole('button', { name: 'تأكيد' }))
    await waitFor(() =>
      expect(state.writes()[0]).toMatchObject({
        path: `/sessions/${sessionId}/cancel/decide`,
        body: { approve: false },
      }),
    )
    expectNoPatientActions(state.calls)
  })

  it('uses therapist reschedule decisions instead of a patient-only reschedule proposal', async () => {
    const state = await harness({
      session: {
        reschedule: { date: '2098-01-01', time: '09:00:00', local: null, requested_at: null },
      },
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'رفض إعادة الجدولة' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'رفض إعادة الجدولة' }))
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'تأكيد' }),
    )
    await waitFor(() =>
      expect(state.writes()[0]).toMatchObject({
        path: `/sessions/${sessionId}/reschedule/decide`,
        body: { action: 'reject' },
      }),
    )
    expectNoPatientActions(state.calls)
  })

  it('refreshes the clean report and completion clock but preserves a dirty draft', async () => {
    vi.useFakeTimers()
    try {
      const startsAt = new Date(Date.now() + 5_000).toISOString()
      let saved = 'Initial saved report'
      const state = await harness({
        override: (call) => call.path === `/sessions/${sessionId}`
          ? json({ session: { ...canonical, starts_at: startsAt,
              attendance_confirmed_at: startsAt, summary: saved }, status_log: [] })
          : undefined,
      })
      render(<SessionDetails api={state.api} navigate={vi.fn()} />)
      await act(async () => { await vi.advanceTimersByTimeAsync(0) })
      const report = screen.getByLabelText('تقرير الجلسة (يراه المريض)')
      const complete = screen.getByRole('button', { name: 'إنهاء الجلسة' })
      expect(report).toHaveValue(saved)
      expect(complete).toBeDisabled()
      await act(async () => { await vi.advanceTimersByTimeAsync(5_100) })
      expect(complete).toBeEnabled()
      saved = 'New saved report'
      await act(async () => { await vi.advanceTimersByTimeAsync(25_000) })
      expect(report).toHaveValue(saved)
      fireEvent.change(report, { target: { value: 'My unsaved draft' } })
      saved = 'Another saved report'
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
      expect(screen.getByText(saved)).toBeInTheDocument()
      expect(report).toHaveValue('My unsaved draft')
    } finally {
      vi.useRealTimers()
    }
  })

  it('labels report submission as patient-visible completion and saves only the server report schema', async () => {
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await userEvent.type(
      await screen.findByLabelText('تقرير الجلسة (يراه المريض)'),
      'A patient-visible clinical report',
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إرسال التقرير وإنهاء الجلسة' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إرسال التقرير وإنهاء الجلسة' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('وإنهاء الجلسة')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'تأكيد' }),
    )
    await waitFor(() =>
      expect(state.writes()[0]).toMatchObject({
        path: `/sessions/${sessionId}/report`,
        body: { summary: 'A patient-visible clinical report' },
      }),
    )
    expectNoPatientActions(state.calls)
  })

  it('creates a first-session diagnosis and recommendation from filtered same-tag packages', async () => {
    const state = await harness({ session: { status: 'completed', is_initial: true } })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إنشاء توصية' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إنشاء توصية' }))
    const tag = await screen.findByLabelText('الفئة العلاجية للتشخيص')
    await waitFor(() =>
      expect(within(tag).getByRole('option', { name: 'اكتئاب' })).toBeInTheDocument(),
    )
    await userEvent.selectOptions(tag, depressionCategoryId)
    fireEvent.change(screen.getByLabelText('شدة الحالة'), { target: { value: 'moderate' } })
    fireEvent.change(screen.getByLabelText('ملاحظة التشخيص'), {
      target: { value: 'Initial clinical formulation' },
    })
    const packageSelect = screen.getByLabelText('الباقة')
    await waitFor(() =>
      expect(
        within(packageSelect).getByRole('option', {
          name: 'Depression program — Depression package · عدد الجلسات: 8',
        }),
      ).toBeInTheDocument(),
    )
    expect(
      within(packageSelect).getByRole('option', {
        name: 'Depression program — Depression alternative package · برنامج فقط بلا جلسات',
      }),
    ).toBeInTheDocument()
    expect(
      within(packageSelect).queryByRole('option', { name: /Addiction package/ }),
    ).not.toBeInTheDocument()
    await userEvent.selectOptions(packageSelect, contentId)
    fireEvent.change(screen.getByLabelText('ملاحظة التوصية'), {
      target: { value: 'Start the depression program' },
    })
    await userEvent.click(screen.getByRole('button', { name: 'حفظ التوصية' }))
    await waitFor(() =>
      expect(state.writes()[0]).toMatchObject({
        path: `/sessions/${sessionId}/recommendation`,
        method: 'POST',
        body: {
          diagnosis: {
            therapeutic_category_id: depressionCategoryId,
            severity_text: 'moderate',
            note: 'Initial clinical formulation',
          },
          package_id: contentId,
          note: 'Start the depression program',
        },
      }),
    )
    await waitFor(() =>
      expect(screen.getAllByText('بانتظار قرار المريض').length).toBeGreaterThan(0),
    )
    expectNoPatientActions(state.calls)
  })

  it('locks an existing diagnosis tag and never renders cross-tag package choices', async () => {
    const state = await harness({
      session: { status: 'completed', is_initial: true },
      override: (call) =>
        call.path === `/therapists/clients/${patientId}/care-context`
          ? json(
              careContextFixture({
                diagnosis: {
                  id: moduleId,
                  status: 'active',
                  severity_text: 'moderate',
                  note: null,
                  created_at: '2025-01-02T00:00:00Z',
                  category: depressionCategory,
                },
              }),
            )
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إنشاء توصية' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إنشاء توصية' }))
    expect(screen.queryByLabelText('الفئة العلاجية للتشخيص')).not.toBeInTheDocument()
    const packageSelect = screen.getByLabelText('الباقة')
    await waitFor(() =>
      expect(
        within(packageSelect).getByRole('option', { name: /Depression package/ }),
      ).toBeInTheDocument(),
    )
    expect(
      within(packageSelect).queryByRole('option', { name: /Addiction package/ }),
    ).not.toBeInTheDocument()
    expect(
      state.calls.some(
        (call) =>
          call.path ===
          `/therapists/package-options?therapeutic_category_id=${depressionCategoryId}`,
      ),
    ).toBe(true)
    expect(
      state.calls.some((call) => call.path === '/therapists/package-options'),
    ).toBe(false)
  })

  it('surfaces server package/category validation without marking the recommendation saved', async () => {
    const state = await harness({
      session: { status: 'completed', is_initial: true },
      override: (call) =>
        call.path === `/sessions/${sessionId}/recommendation` && call.method === 'POST'
          ? json(
              { message: 'Package mismatch.', errors: { package_id: ['cross-tag'] } },
              422,
            )
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إنشاء توصية' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إنشاء توصية' }))
    const tag = await screen.findByLabelText('الفئة العلاجية للتشخيص')
    await waitFor(() =>
      expect(within(tag).getByRole('option', { name: 'اكتئاب' })).toBeInTheDocument(),
    )
    await userEvent.selectOptions(tag, depressionCategoryId)
    const packageSelect = screen.getByLabelText('الباقة')
    await waitFor(() =>
      expect(
        within(packageSelect).getByRole('option', { name: /Depression package/ }),
      ).toBeInTheDocument(),
    )
    await userEvent.selectOptions(packageSelect, contentId)
    await userEvent.click(screen.getByRole('button', { name: 'حفظ التوصية' }))
    await screen.findByText(/راجع: الباقة/)
    expect(screen.getByLabelText('الباقة')).toBeInTheDocument()
    expect(screen.queryByText('حُفظت توصية البرنامج والباقة على الخادم.')).not.toBeInTheDocument()
    expect(state.writes()[0]).toMatchObject({
      path: `/sessions/${sessionId}/recommendation`,
      method: 'POST',
    })
  })

  it('shows the patient decision and selected same-program alternative', async () => {
    const state = await harness({
      session: { status: 'completed', is_initial: true },
      override: (call) =>
        call.path === `/therapists/clients/${patientId}/care-context`
          ? json(
              careContextFixture({
                diagnosis: {
                  id: moduleId,
                  status: 'active',
                  severity_text: 'moderate',
                  note: null,
                  created_at: '2025-01-02T00:00:00Z',
                  category: depressionCategory,
                },
                current_recommendation: {
                  id: secondId,
                  status: 'alternative_selected',
                  note: 'Start the depression program',
                  decision_reason: 'Preferred fewer sessions',
                  package: depressionPackage,
                  selected_package: depressionAlternativePackage,
                  program: { id: secondId, name: 'Depression program' },
                },
              }),
            )
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(
        screen.getAllByText('اختار المريض باقة بديلة لنفس البرنامج').length,
      ).toBeGreaterThan(0),
    )
    expect(
      screen.getAllByText(/الباقة البديلة التي اختارها المريض: Depression alternative package · برنامج فقط بلا جلسات/)
        .length,
    ).toBeGreaterThan(0)
    expect(screen.getAllByText(/سبب قرار المريض: Preferred fewer sessions/).length).toBeGreaterThan(0)
  })

  it('shows completed enrollment, package, subscription, and progress in care context', async () => {
    const state = await harness({
      override: (call) =>
        call.path === `/therapists/clients/${patientId}/care-context`
          ? json(
              careContextFixture({
                active_enrollment: {
                  id: moduleId,
                  status: 'completed',
                  sessions_total: 8,
                  sessions_used: 8,
                  sessions_remaining: 0,
                  completed_at: '2025-02-01T10:00:00Z',
                  package: depressionPackage,
                  program: { id: secondId, name: 'Depression program' },
                },
                subscription: {
                  verification_status: 'approved',
                  start_date: '2025-01-01',
                  end_date: '2025-03-01',
                },
                progress_summary: {
                  status: 'completed',
                  completed_modules: 8,
                  total_modules: 8,
                  completion_percentage: 100,
                },
              }),
            )
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await screen.findByRole('heading', { name: 'سياق الرعاية والبرنامج' })
    await screen.findByText('Depression program')
    expect(screen.getByText(/Depression package · عدد الجلسات: 8/)).toBeInTheDocument()
    expect(screen.getByText(/المستخدمة: 8 من أصل 8 · المتبقية: 0/)).toBeInTheDocument()
    expect(screen.getAllByText(/مكتمل ·/).length).toBeGreaterThan(0)
    expect(screen.getByText(/الاشتراك: معتمد/)).toBeInTheDocument()
    expect(screen.getByText(/الوحدات المكتملة: 8 من أصل 8 · 100%/)).toBeInTheDocument()
  })

  it('reads the flat enrollment names and module count the backend returns', async () => {
    const state = await harness({
      override: (call) =>
        call.path === `/therapists/clients/${patientId}/care-context`
          ? json(
              careContextFixture({
                active_enrollment: {
                  id: moduleId,
                  status: 'active',
                  program_name: 'Anxiety program',
                  package_name: 'Core 8',
                  sessions_total: 8,
                  sessions_used: 2,
                  sessions_remaining: 6,
                  completed_at: null,
                },
                progress_summary: { completed_modules: 3 },
              }),
            )
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByText('Anxiety program')).toBeInTheDocument()
    expect(screen.getByText('Core 8')).toBeInTheDocument()
    expect(screen.getByText(/الوحدات المكتملة: 3/)).toBeInTheDocument()
  })

  it('shows care-context permission errors and blocks composer/package option access', async () => {
    const state = await harness({
      session: { status: 'completed', is_initial: true },
      override: (call) =>
        call.path === `/therapists/clients/${patientId}/care-context`
          ? json({ message: 'forbidden' }, 403)
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getAllByText('هذا الإجراء غير مسموح لحسابك.').length).toBeGreaterThan(0),
    )
    expect(screen.queryByRole('button', { name: 'إنشاء توصية' })).not.toBeInTheDocument()
    expect(state.calls.some((call) => call.path.startsWith('/therapists/package-options'))).toBe(false)
  })

  it('uses nested library pagination, escaped text, correct content schema and a stable key on retry', async () => {
    let failed = false
    const state = await harness({
      override: (call) => {
        if (call.path === '/therapists/content' && call.method === 'POST' && !failed) {
          failed = true
          return json({ message: 'SECRET raw exception' }, 503)
        }
      },
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إضافة واجب جديد' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إضافة واجب جديد' }))
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText('<script>not executable</script>')).toBeInTheDocument()
    expect(dialog.querySelector('script')).toBeNull()
    await userEvent.click(within(dialog).getByRole('tab', { name: 'إنشاء جديد' }))
    await userEvent.type(within(dialog).getByLabelText('عنوان الواجب'), 'Real text homework')
    await userEvent.type(within(dialog).getByLabelText('نص المحتوى'), 'Read this text')
    await userEvent.click(within(dialog).getByRole('button', { name: 'إنشاء المحتوى وإسناده' }))
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent('تعذّر إكمال الطلب الآن'),
    )
    expect(screen.queryByText(/SECRET raw exception/)).not.toBeInTheDocument()
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'إنشاء المحتوى وإسناده' }),
      ).toBeEnabled(),
    )
    await userEvent.click(within(dialog).getByRole('button', { name: 'إنشاء المحتوى وإسناده' }))
    await waitFor(() => expect(state.writes()).toHaveLength(2))
    expect(state.writes()[0].body).toEqual({
      title: 'Real text homework',
      content_type: 'text',
      body: 'Read this text',
      url: null,
      patient_ids: [patientId],
    })
    expect(state.writes()[0].key).toMatch(/^[0-9a-f-]{36}$/)
    expect(state.writes()[1].key).toBe(state.writes()[0].key)
    expect(state.writes()[1].body).toEqual(state.writes()[0].body)
    expectNoPatientActions(state.calls)
  })

  it('does not report a failed note as saved, retains drafts, and blocks duplicate/in-flight submissions', async () => {
    let rejectRequest: ((response: Response) => void) | undefined
    const state = await harness({
      override: (call) =>
        call.method === 'POST' && call.path.endsWith('/notes')
          ? new Promise<Response>((resolve) => {
              rejectRequest = resolve
            })
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await userEvent.click(await screen.findByRole('tab', { name: 'سجل الجلسة' }))
    await userEvent.type(await screen.findByLabelText('ملاحظة جديدة'), 'Keep this failed draft')
    await waitFor(() => expect(screen.getByRole('button', { name: 'إضافة الملاحظة' })).toBeEnabled())
    const button = screen.getByRole('button', { name: 'إضافة الملاحظة' })
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(state.writes()).toHaveLength(1))
    await act(async () =>
      rejectRequest?.(
        json({ message: 'raw-secret', errors: { body: ['sensitive server field'] } }, 422),
      ),
    )
    await screen.findByText('تحقق من المعلومات المُدخلة. راجع: النص.')
    expect(screen.getByLabelText('ملاحظة جديدة')).toHaveValue('Keep this failed draft')
    expect(
      screen.queryByText(/raw-secret|sensitive server field|Private therapist note added/),
    ).not.toBeInTheDocument()
  })

  it('unmounts drafts and aborts pending writes when the actor logs out', async () => {
    const state = await harness({
      override: (call) =>
        call.method === 'POST' && call.path.endsWith('/notes')
          ? new Promise<Response>(() => {})
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await userEvent.click(await screen.findByRole('tab', { name: 'سجل الجلسة' }))
    await userEvent.type(await screen.findByLabelText('ملاحظة جديدة'), 'Sensitive unsaved draft')
    await waitFor(() => expect(screen.getByRole('button', { name: 'إضافة الملاحظة' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'إضافة الملاحظة' }))
    const pending = state.writes()[0]
    act(() => state.api.clear())
    expect(screen.queryByLabelText('ملاحظة جديدة')).not.toBeInTheDocument()
    expect(screen.queryByText('Actual client')).not.toBeInTheDocument()
    expect(pending.signal?.aborted).toBe(true)
    expect(screen.getByRole('alert')).toHaveTextContent('سجّل الدخول')
  })

  it('shows sanitized permission errors rather than a demo fallback', async () => {
    const state = await harness({
      override: (call) =>
        call.path.startsWith('/therapists/me/sessions')
          ? json({ message: 'private server exception' }, 403)
          : undefined,
    })
    render(<Sessions api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('هذا الإجراء غير مسموح لحسابك')
    expect(screen.queryByText('أحمد محمد')).not.toBeInTheDocument()
    expect(screen.queryByText('private server exception')).not.toBeInTheDocument()
    expectNoPatientActions(state.calls)
  })

  it('explains unsafe meeting hosts and server field rejection next to the link', async () => {
    const state = await harness({
      override: (call) => call.path.endsWith('/link')
        ? json({ errors: { link: ['private field details'] } }, 422)
        : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    const input = await screen.findByRole('textbox', { name: 'رابط الاجتماع' })
    const save = screen.getByRole('button', { name: 'حفظ رابط الاجتماع' })
    fireEvent.change(input, { target: { value: 'https://meet.google.com.example.test/meeting' } })
    expect(save).toBeDisabled()
    expect(input).toHaveAccessibleDescription('استخدم رابط غوغل ميت لهذه الجلسة.')
    expect(state.writes()).toHaveLength(0)
    fireEvent.change(input, { target: { value: 'https://meet.google.com/valid' } })
    await userEvent.click(save)
    await waitFor(() => expect(input).toHaveAccessibleDescription('لم يُقبل رابط الاجتماع. تحقق من صحته ومن أنه يخص وسيلة هذه الجلسة.'))
    expect(screen.queryByText(/private field details|حُفظ رابط الاجتماع على الخادم/)).not.toBeInTheDocument()
  })

  it('saves a real permitted meeting link and immediately cancels only after confirmation', async () => {
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    const input = await screen.findByRole('textbox', { name: 'رابط الاجتماع' })
    fireEvent.change(input, { target: { value: 'https://meet.google.com/fresh-link' } })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'حفظ رابط الاجتماع' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'حفظ رابط الاجتماع' }))
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'الانضمام إلى الجلسة' })).toHaveAttribute(
        'href',
        'https://meet.google.com/fresh-link',
      ),
    )
    expect(state.writes()[0]).toMatchObject({
      path: `/sessions/${sessionId}/link`,
      body: { link: 'https://meet.google.com/fresh-link' },
    })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إلغاء الجلسة' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إلغاء الجلسة' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('يبقى السجل محفوظاً')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'تأكيد' }),
    )
    await waitFor(() =>
      expect(state.writes()[1]).toMatchObject({
        path: `/sessions/${sessionId}/cancel`,
        method: 'POST',
        body: undefined,
      }),
    )
    expectNoPatientActions(state.calls)
  })

  it('completes an attendance-confirmed started session without fabricating attendance', async () => {
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إنهاء الجلسة' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إنهاء الجلسة' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('التقرير مرئي للمريض')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'تأكيد' }),
    )
    await waitFor(() =>
      expect(state.writes()[0]).toMatchObject({
        path: `/sessions/${sessionId}/complete`,
        body: { summary: null },
      }),
    )
    expectNoPatientActions(state.calls)
  })

  it('assigns existing content additively, then removes only this patient share', async () => {
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إضافة واجب جديد' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إضافة واجب جديد' }))
    const add = await within(screen.getByRole('dialog')).findByRole('button', {
      name: 'إضافة Real library exercise',
    })
    await waitFor(() => expect(add).toBeEnabled())
    await userEvent.click(add)
    await within(screen.getByRole('dialog')).findByRole('button', {
      name: 'أُضيف Real library exercise',
    })
    expect(state.writes()[0]).toMatchObject({
      path: `/therapists/content/${contentId}/assign`,
      body: { patient_ids: [patientId] },
    })
    expect(state.writes()[0].key).toBeTruthy()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'إغلاق' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إلغاء الإسناد' })).toBeEnabled(),
    )
    await userEvent.click(screen.getByRole('button', { name: 'إلغاء الإسناد' }))
    await waitFor(() =>
      expect(state.writes()[1]).toMatchObject({
        path: `/therapists/content/${contentId}/assign/${patientId}`,
        method: 'DELETE',
      }),
    )
    expect(state.writes().some((call) => call.path === `/therapists/content/${contentId}`)).toBe(
      false,
    )
    expectNoPatientActions(state.calls)
  })

  it('changes only module visibility; completion and submitted homework stay patient-owned', async () => {
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'إخفاء الوحدة' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'إخفاء الوحدة' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'إظهار الوحدة' })).toBeEnabled())
    expect(state.writes()[0]).toMatchObject({
      path: `/therapists/clients/${patientId}/modules/${moduleId}/hide`,
      method: 'POST',
    })
    await userEvent.click(screen.getByRole('button', { name: 'إظهار الوحدة' }))
    await waitFor(() =>
      expect(state.writes()[1]).toMatchObject({
        path: `/therapists/clients/${patientId}/modules/${moduleId}/hide`,
        method: 'DELETE',
      }),
    )
    expect(screen.getByRole('checkbox')).toBeDisabled()
    expectNoPatientActions(state.calls)
  })

  it('refetches after an uncertain non-idempotent note and never blindly duplicates it', async () => {
    const state = await harness({
      override: (call) =>
        call.method === 'POST' && call.path.endsWith('/notes')
          ? json({ message: 'hidden exception' }, 503)
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await userEvent.click(await screen.findByRole('tab', { name: 'سجل الجلسة' }))
    await userEvent.type(await screen.findByLabelText('ملاحظة جديدة'), 'Retain this uncertain note')
    await waitFor(() => expect(screen.getByRole('button', { name: 'إضافة الملاحظة' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'إضافة الملاحظة' }))
    await screen.findByText(/لم يصل تأكيد تنفيذ العملية/)
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'راجعتُ البيانات المحدّثة' }),
      ).toBeEnabled(),
    )
    expect(screen.getByRole('button', { name: 'إضافة الملاحظة' })).toBeDisabled()
    expect(screen.getByLabelText('ملاحظة جديدة')).toHaveValue('Retain this uncertain note')
    expect(state.writes()).toHaveLength(1)
    expect(state.writes()[0].key).toBeNull()
    expect(
      state.calls.filter((call) => call.path.endsWith('/notes') && call.method === 'GET').length,
    ).toBeGreaterThan(1)
    expectNoPatientActions(state.calls)
  })

  it('invalid UUID routes never fetch a patient/session or choose a demo patient', async () => {
    window.history.replaceState({}, '', '/sessions/upcoming?id=session-1&patient=Ahmed')
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('الرابط غير صالح')
    expect(state.calls).toHaveLength(0)
    expect(screen.queryByText('أحمد محمد')).not.toBeInTheDocument()
  })
})

describe('canonical timing and safe meeting controls', () => {
  it('takes starts_at as authoritative and classifies today in the account timezone', () => {
    const value = {
      ...canonical,
      starts_at: '2026-01-01T22:00:00Z',
      session_date: '1999-01-01',
      local: null,
    }
    expect(careCategory(value, 'Asia/Riyadh', Date.parse('2026-01-02T01:00:00Z'))).toBe('Today')
    expect(careDate(value, 'Asia/Riyadh')).toContain('02\u200f/01\u200f/2026')
    expect(careDate(value, 'Asia/Riyadh')).toContain('1:00 ص')
    expect(careCategory({ ...value, status: 'completed' }, 'Asia/Riyadh')).toBe('Previous')
  })
  it('files a missed session under previous even on its own day and offers no actions', async () => {
    const value = { ...canonical, status: 'missed' as const, starts_at: '2026-01-01T22:00:00Z' }
    expect(careCategory(value, 'Asia/Riyadh', Date.parse('2026-01-02T01:00:00Z'))).toBe('Previous')
    expect(careCategory(value, 'Asia/Riyadh', Date.parse('2025-12-01T00:00:00Z'))).toBe('Previous')
    const state = await harness({ session: { status: 'missed' } })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByText('لم تنعقد')).toBeInTheDocument()
    for (const name of [/تأكيد الجلسة/, /إنهاء الجلسة/, /Reschedule/, /Cancel/])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'الانضمام إلى الجلسة' })).toBeDisabled()
    expect(state.writes()).toHaveLength(0)
  })
  it('formats the server-local fallback without shifting it or exposing invalid timestamps', () => {
    const value = {
      ...canonical,
      starts_at: 'unavailable',
      local: { date: '2026-01-02', time: '00:15:00', timezone: 'Asia/Riyadh' },
    }
    expect(careDate(value, 'America/Los_Angeles')).toBe('02\u200f/01\u200f/2026، 00:15 · التوقيت العربي')
    expect(careDate({ ...value, local: null, session_date: null }, 'America/Los_Angeles')).toBe('الموعد غير متاح')
  })
  it('accepts only confirmed HTTPS links with the correct medium host and no URL credentials', () => {
    expect(careMeetingUrl(canonical)).toBe('https://meet.google.com/abc-defg-hij')
    for (const value of [
      'javascript:alert(1)',
      'http://meet.google.com/a',
      'https://meet.google.com.evil.test/a',
      'https://name:pass@meet.google.com/a',
      'https://zoom.us/a',
    ])
      expect(careMeetingUrl({ ...canonical, link: value })).toBeNull()
    expect(careMeetingUrl({ ...canonical, status: 'pending' })).toBeNull()
    expect(careMeetingUrl({ ...canonical, status: 'completed' })).toBeNull()
  })
})

describe('patient activity surfaced to the therapist', () => {
  const rejectedContext = careContextFixture({
    diagnosis: {
      id: moduleId,
      status: 'active',
      severity_text: 'moderate',
      note: null,
      created_at: '2025-01-02T00:00:00Z',
      category: depressionCategory,
    },
    current_recommendation: {
      id: secondId,
      status: 'rejected',
      needs_new_recommendation: true,
      note: 'Start the depression program',
      decision_reason: 'Too expensive',
      package: depressionPackage,
      selected_package: null,
      program: { id: secondId, name: 'Depression program' },
    },
  })

  it('treats missing activity endpoints as unavailable without raising alerts', async () => {
    const state = await harness()
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByText('تحضير الجلسة غير متاح حالياً.')).toBeInTheDocument()
    expect(await screen.findByText('سجل المزاج غير متاح حالياً.')).toBeInTheDocument()
    expect(await screen.findByText('سجل التمارين غير متاح حالياً.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expectNoPatientActions(state.calls)
  })

  it('shows session preparation, mood history, exercises and homework answers read-only', async () => {
    const state = await harness({
      override: (call) => {
        if (call.path === `/sessions/${sessionId}/preparation`)
          return json({
            preparation: {
              session_id: sessionId,
              answers: [{ question: 'What do you want to discuss?', answer: 'Sleep problems' }],
              updated_at: '2025-01-03T08:00:00Z',
            },
          })
        if (call.path === `/therapists/clients/${patientId}/mood?days=30`)
          return json({
            data: [
              { score: 3, log_date: '2025-01-01', note: null, created_at: '2025-01-01T08:00:00Z' },
              { score: 7, log_date: '2025-01-02', note: 'Better day', created_at: '2025-01-02T08:00:00Z' },
            ],
          })
        if (call.path === `/therapists/clients/${patientId}/exercises?per_page=100&page=1`)
          return json({
            data: [
              {
                id: contentId,
                exercise_key: 'breathing_478',
                title: 'Breathing 4-7-8',
                duration_seconds: 185,
                notes: 'Felt calmer',
                completed_at: '2025-01-02T09:00:00Z',
              },
              {
                id: 'worksheet-1',
                exercise_key: 'worksheet_daily_activity',
                title: 'Daily activity',
                duration_seconds: null,
                notes: 'Raw worksheet text',
                payload: {
                  schema: 'worksheet.v1',
                  kind: 'daily_activity',
                  answers: ['Evening walk'],
                  mood_before: 2,
                  willingness_before: 3,
                  mood_after: 4,
                  completion: 'partial',
                },
                completed_at: '2025-01-03T09:00:00Z',
              },
              {
                id: 'worksheet-2',
                exercise_key: 'other',
                title: 'Other sheet',
                duration_seconds: null,
                notes: 'Unknown schema notes',
                payload: { schema: 'journal.v2', text: 'hidden' },
                completed_at: '2025-01-04T09:00:00Z',
              },
            ],
            pagination: { current_page: 1, last_page: 1, per_page: 100, total: 3 },
          })
        if (call.path === `/therapists/clients/${patientId}/care-context`)
          return json(
            careContextFixture({
              mood_summary: { score: 7, log_date: '2025-01-02', created_at: '2025-01-02T08:00:00Z' },
            }),
          )
        return undefined
      },
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByText('What do you want to discuss?')).toBeInTheDocument()
    expect(screen.getByText('Sleep problems')).toBeInTheDocument()
    expect(await screen.findByText('Better day')).toBeInTheDocument()
    const lowMood = screen.getByText('3 / 10')
    expect(lowMood).toHaveAttribute('dir', 'ltr')
    expect(lowMood.closest('strong')).toHaveTextContent('مكتئب · 3 / 10')
    expect(lowMood.closest('strong')?.nextElementSibling).toHaveAttribute('dir', 'rtl')
    expect(screen.getByText(/آخر مزاج مسجل: مرتاح ·/)).toHaveTextContent('آخر مزاج مسجل: مرتاح · 7 / 10')
    expect(screen.getByRole('img', { name: 'منحنى المزاج لآخر 2 تسجيلات' })).toBeInTheDocument()
    expect(await screen.findByText('Breathing 4-7-8')).toBeInTheDocument()
    expect(screen.getByText(/3 د 5 ث/)).toBeInTheDocument()
    expect(screen.getByText('Felt calmer')).toBeInTheDocument()
    expect(screen.getByText('النشاط:').parentElement).toHaveTextContent('النشاط: Evening walk')
    expect(screen.getByText('المزاج بعد:').parentElement).toHaveTextContent('4 / 5')
    expect(screen.getByText('الإتمام:').parentElement).toHaveTextContent('جزئيًا')
    expect(screen.queryByText('Raw worksheet text')).not.toBeInTheDocument()
    expect(screen.getByText('Unknown schema notes')).toBeInTheDocument()
    expect(await screen.findByText(/Actual patient response/)).toBeInTheDocument()
    expect(state.writes()).toHaveLength(0)
  })

  it('keeps the session preparation readable for a former client session', async () => {
    const state = await harness({
      past: true,
      session: { status: 'completed' },
      override: (call) =>
        call.path === `/sessions/${sessionId}/preparation`
          ? json({
              preparation: {
                session_id: sessionId,
                answers: [{ question: 'Main concern?', answer: 'Work stress' }],
                updated_at: '2025-01-03T08:00:00Z',
              },
            })
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByText('Main concern?')).toBeInTheDocument()
    expect(screen.getByText('Work stress')).toBeInTheDocument()
    expect(state.calls.some((call) => call.path.endsWith('/mood?days=30'))).toBe(false)
  })

  it('shows explicit empty states when the patient has no activity', async () => {
    const state = await harness({
      override: (call) => {
        if (call.path === `/sessions/${sessionId}/preparation`) return json({ preparation: null })
        if (
          call.path === `/therapists/clients/${patientId}/mood?days=30` ||
          call.path === `/therapists/clients/${patientId}/exercises?per_page=100&page=1`
        )
          return json({
            data: [],
            pagination: { current_page: 1, last_page: 1, per_page: 100, total: 0 },
          })
        return undefined
      },
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    expect(await screen.findByText('لم يرسل المريض تحضيراً لهذه الجلسة.')).toBeInTheDocument()
    expect(await screen.findByText('لم يسجل المريض مزاجه خلال آخر 30 يوماً.')).toBeInTheDocument()
    expect(await screen.findByText('لم ينجز المريض تمارين مستقلة بعد.')).toBeInTheDocument()
  })

  it('lets the therapist issue a new lifecycle recommendation after a rejection with no alternative', async () => {
    let issued = false
    const state = await harness({
      session: { status: 'completed', is_initial: false },
      override: (call) =>
        call.path === `/therapists/clients/${patientId}/care-context` && !issued
          ? json(rejectedContext)
          : undefined,
    })
    render(<SessionDetails api={state.api} navigate={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إصدار توصية جديدة' })).toBeEnabled(),
    )
    expect(screen.getAllByText(/ولا توجد باقة بديلة متاحة له/).length).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('button', { name: 'إصدار توصية جديدة' }))
    const packages = await screen.findByRole('combobox', { name: 'الباقة' })
    await waitFor(() => expect(within(packages).getAllByRole('option').length).toBeGreaterThan(1))
    expect(packages).toHaveValue('')
    await userEvent.selectOptions(packages, alternativePackageId)
    issued = true
    await userEvent.click(screen.getByRole('button', { name: 'حفظ التوصية' }))
    await waitFor(() =>
      expect(state.writes()).toEqual([
        expect.objectContaining({
          path: `/sessions/${sessionId}/recommendation`,
          method: 'POST',
          body: expect.objectContaining({ package_id: alternativePackageId }),
        }),
      ]),
    )
    expect(state.calls.some((call) => call.method === 'PUT')).toBe(false)
  })
})
