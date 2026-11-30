import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiClient, type ApiSession } from '../src/api'
import { Wallet } from '../src/Wallet'

const actor = '11111111-1111-4111-8111-111111111111'
const nextActor = '22222222-2222-4222-8222-222222222222'
function session(id = actor): ApiSession {
  return {
    user: {
      id,
      name: 'Real therapist',
      email: null,
      whatsapp_number: '1234',
      role: 'therapist',
      is_active: true,
      phone_verified_at: '2026-01-01T00:00:00Z',
      timezone: 'UTC',
    },
    access_token: 'test-access-token',
    refresh_token: 'r'.repeat(64),
    token_type: 'Bearer',
    expires_at: new Date(Date.now() + 3600000).toISOString(),
    refresh_expires_at: new Date(Date.now() + 86400000).toISOString(),
  }
}
function withdrawal(overrides: Record<string, unknown> = {}) {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    therapist_id: actor,
    amount: 25.5,
    status: 'pending',
    payout_details: { method: 'wise', account: 'destination-1234' },
    note: null,
    reviewed_at: null,
    created_at: '2026-09-01T12:00:00Z',
    ...overrides,
  }
}
function summary(overrides: Record<string, unknown> = {}) {
  return {
    currency: 'EUR',
    commission_rate: 0.2,
    earned: 150,
    pending_earnings: 45,
    withdrawn: 50,
    reserved: 0,
    available: 100,
    min_withdrawal: 20,
    completed_paid_sessions: 7,
    earned_package_sessions: 3,
    recent_withdrawals: [],
    ...overrides,
  }
}
function json(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}
type Handler = (init: RequestInit) => Response | Promise<Response>
async function harness(
  options: {
    wallet?: unknown; onWithdraw?: Handler; getStatus?: number; report?: unknown;
    therapistName?: string; notifications?: unknown;
  } = {},
) {
  let wallet = Object.hasOwn(options, 'wallet') ? options.wallet : summary()
  const transport = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = String(input)
    if (path.endsWith('/therapists/wallet/withdraw')) {
      if (options.onWithdraw) return options.onWithdraw(init)
      const body = JSON.parse(String(init.body))
      const request = withdrawal({ amount: body.amount, payout_details: body.payout_details })
      wallet = summary({
        available: 100 - body.amount,
        reserved: body.amount,
        recent_withdrawals: [request],
      })
      return json({ message: 'Withdrawal request submitted for review.', withdrawal: request }, 202)
    }
    if (path.endsWith('/therapists/wallet')) return json(wallet, options.getStatus ?? 200)
    if (path.endsWith('/therapists/reports')) return json(options.report)
    return json(options.notifications ?? {
      data: [],
      unread_count: 0,
      pagination: { current_page: 1, last_page: 1, total: 0 },
    })
  })
  const api = new ApiClient('https://wallet.example.test/api/v1', transport)
  const auth = session()
  if (options.therapistName) auth.user.name = options.therapistName
  await api.establish(auth)
  const navigate = vi.fn()
  const view = render(<Wallet api={api} navigate={navigate} />)
  const posts = () =>
    transport.mock.calls
      .filter(
        ([input, init]) =>
          String(input).endsWith('/therapists/wallet/withdraw') && init?.method === 'POST',
      )
      .map(([input, init]) => {
        if (!init) throw new Error('Withdrawal request must include fetch options')
        return [input, init] as const
      })
  return {
    api,
    navigate,
    transport,
    posts,
    view,
    setWallet: (value: unknown) => {
      wallet = value
    },
  }
}
async function ready() {
  await screen.findByText('إجمالي صافي الأرباح')
}
function openAndFill(amount = '25.50', method = 'wise', holder = '') {
  fireEvent.click(screen.getByRole('button', { name: 'طلب سحب' }))
  fireEvent.change(screen.getByLabelText('اختر طريقة الدفع'), { target: { value: method } })
  fireEvent.change(screen.getByLabelText('مبلغ السحب'), { target: { value: amount } })
  fireEvent.change(screen.getByLabelText('حساب الدفع'), {
    target: { value: 'destination-1234' },
  })
  if (holder)
    fireEvent.change(screen.getByLabelText('اسم صاحب الحساب (اختياري)'), {
      target: { value: holder },
    })
}
function review() {
  fireEvent.click(screen.getByRole('button', { name: 'مراجعة الطلب' }))
}
function confirm() {
  fireEvent.click(screen.getByRole('button', { name: 'تأكيد الطلب للمراجعة' }))
}
function key(init: RequestInit) {
  return new Headers(init.headers).get('Idempotency-Key')
}
beforeEach(() => {
  window.history.replaceState({}, '', '/wallet')
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function expectArabicWallet(container: HTMLElement) {
  const labels = Array.from(container.querySelectorAll('[aria-label], [title], [placeholder], img[alt]'))
    .flatMap((element) => ['aria-label', 'title', 'placeholder', 'alt'].map((name) => element.getAttribute(name)))
    .join(' ')
  const text = (container.textContent ?? '').replace(/\p{Nd}(?:[\p{Nd}.,]*\p{Nd})?\s+EUR\b/gu, '')
  expect(`${text} ${labels}`).not.toMatch(/\p{Script=Latin}/u)
}

describe('live wallet Arabic UI', () => {
  it('has no Latin UI text across tabs, wallet notifications, and withdrawal form and confirmation', async () => {
    const { view } = await harness({
      therapistName: 'معالج تجريبي',
      wallet: summary({
        recent_withdrawals: [withdrawal({ status: 'rejected', note: 'يرجى التحقق من الحساب.' })],
      }),
      report: {
        period: { from: '2026-10-01', to: '2026-10-31' },
        earnings: { currency: 'EUR', gross_completed_paid: 175, completed_paid_sessions: 7 },
      },
      notifications: {
        data: [{ id: actor, data: { kind: 'session_reminder' }, read_at: null, created_at: '2026-10-01T12:00:00Z' }],
        unread_count: 1,
        pagination: { current_page: 1, last_page: 1, total: 1 },
      },
    })
    await ready()
    expect(screen.getByText('سكينة')).toBeInTheDocument()
    expectArabicWallet(view.container)
    fireEvent.click(screen.getByRole('button', { name: 'الإشعارات' }))
    await screen.findByText('إشعارات غير مقروءة: 1')
    expectArabicWallet(view.container)
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق الإشعارات' }))
    const tabs = within(screen.getByRole('navigation', { name: 'أقسام المحفظة' }))
    fireEvent.click(tabs.getByRole('button', { name: 'الأرباح' }))
    await screen.findByText('175.00 EUR')
    expectArabicWallet(view.container)
    fireEvent.click(tabs.getByRole('button', { name: 'طلبات السحب' }))
    expect(screen.getByText('مرفوض')).toBeInTheDocument()
    expectArabicWallet(view.container)
    fireEvent.click(tabs.getByRole('button', { name: 'نظرة عامة' }))
    openAndFill()
    expectArabicWallet(view.container)
    fireEvent.click(screen.getByRole('button', { name: 'مراجعة الطلب' }))
    expect(screen.getByRole('heading', { name: 'تأكيد طلب المراجعة اليدوية' })).toBeInTheDocument()
    expectArabicWallet(view.container)
    confirm()
    await screen.findByText(/لا يمكن طلب السحب إذا كان الرصيد المتاح أقل من الحد الأدنى/)
    expectArabicWallet(view.container)
  })

  it('has no Latin UI text in a wallet error or expired session', async () => {
    const { api, view } = await harness({ therapistName: 'معالج تجريبي', getStatus: 503 })
    expect(screen.getByText('جارٍ تحميل المحفظة…')).toBeInTheDocument()
    expectArabicWallet(view.container)
    await screen.findByRole('alert')
    expectArabicWallet(view.container)
    await act(() => api.clear())
    expect(screen.getByRole('alert')).toHaveTextContent('انتهت جلستك')
    expectArabicWallet(view.container)
  })
})

describe('live wallet summary and history', () => {
  it.each([
    ['SAR', 'ر.س'],
    ['USD', '$'],
    ['SARK', 'SARK'],
  ])('labels net earnings and formats the API currency %s', async (currency, displayCurrency) => {
    await harness({ wallet: summary({ currency, earned: 154.25 }) })
    await ready()
    const labels = screen.getAllByText('صافي الأرباح المكتسبة')
    expect(labels).toHaveLength(2)
    for (const label of labels) {
      expect(label.parentElement).toHaveTextContent(`154.25 ${displayCurrency}`)
    }
    expect(screen.getAllByText(`100.00 ${displayCurrency}`)).toHaveLength(3)
  })

  it('uses the exact root response, dynamic currency and separately named server metrics without fictitious charts', async () => {
    const h = await harness({
      wallet: summary({ currency: 'CUSTOM', reserved: 12, available: 88 }),
    })
    await ready()
    expect(h.transport.mock.calls[0][0]).toBe(
      'https://wallet.example.test/api/v1/therapists/wallet',
    )
    expect(screen.getAllByText('150.00 CUSTOM')).toHaveLength(2)
    expect(screen.getAllByText('88.00 CUSTOM')).toHaveLength(3)
    const reserved = screen.getByText('محجوز لطلبات السحب').closest('article')!
    expect(within(reserved).getByText('12.00 CUSTOM')).toBeInTheDocument()
    expect(
      within(screen.getByText('أرباح معلّقة').closest('article')!).getByText('45.00 CUSTOM'),
    ).toBeInTheDocument()
    expect(screen.getByText('الجلسات المدفوعة المكتملة')).toBeInTheDocument()
    expect(screen.getByText('جلسات الباقة المكتسبة')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /الأرباح الشهرية: كانون الثاني 6,200؛ شباط 7,800؛ آذار 8,500؛ نيسان 9,200؛ أيار 8,400/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/35%/)).not.toBeInTheDocument()
    expect(screen.queryByText(/\$41.5k|8,400 SP|500 Riyals|3-5 business/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'طلب سحب' })).toBeDisabled()
  })
  it.each([
    { data: summary() },
    summary({ earned: '150.00' }),
    summary({ recent_withdrawals: Array.from({ length: 11 }, () => withdrawal()) }),
    null,
  ])(
    'rejects invalid or wrapped wallet shapes without falling back to demo (%j)',
    async (wallet) => {
      await harness({ wallet })
      await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
      expect(screen.queryByText('إجمالي صافي الأرباح')).not.toBeInTheDocument()
      expect(screen.queryByText('$41.5k')).not.toBeInTheDocument()
    },
  )
  it('shows distinct request statuses, nullable/legacy payout details and masked accounts rather than earnings transactions', async () => {
    await harness({
      wallet: summary({
        recent_withdrawals: [
          withdrawal(),
          withdrawal({
            id: '44444444-4444-4444-8444-444444444444',
            status: 'approved',
            payout_details: null,
          }),
          withdrawal({
            id: '55555555-5555-4555-8555-555555555555',
            status: 'rejected',
            payout_details: ['legacy'],
            note: '<b>Review destination</b>',
          }),
          withdrawal({
            id: '66666666-6666-4666-8666-666666666666',
            status: 'paid',
            created_at: null,
          }),
        ],
      }),
    })
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'طلبات السحب' }))
    const panel = within(screen.getByRole('region', { name: 'تفاصيل المحفظة' }))
    const [pending, approved, rejected, paid] = panel.getAllByRole('article')
    expect(within(pending).getByText('قيد المراجعة')).toBeInTheDocument()
    expect(within(pending).queryByText('مدفوع')).not.toBeInTheDocument()
    expect(within(approved).getByText('معتمد')).toBeInTheDocument()
    expect(within(rejected).getByText('مرفوض')).toBeInTheDocument()
    expect(within(paid).getByText('مدفوع')).toBeInTheDocument()
    expect(panel.getByText(/أحدث 10 طلبات كحد أقصى\. السجل الكامل والترقيم غير متوفرين\./)).toBeInTheDocument()
    expect(panel.getAllByText(/•••• 1234/)).toHaveLength(2)
    expect(screen.queryByText(/destination-1234/)).not.toBeInTheDocument()
    expect(panel.getByText('ملاحظة المراجعة: <b>Review destination</b>')).toBeInTheDocument()
    expect(document.querySelector('.wallet-transaction-copy b')).toBeNull()
    expect(screen.queryByText('سارة علي')).not.toBeInTheDocument()
  })
  it.each([401, 403, 429, 503])(
    'shows a sanitized GET %i error, never demo data',
    async (status) => {
      await harness({ wallet: { message: 'secret raw database exception' }, getStatus: status })
      await screen.findByRole('alert')
      expect(screen.queryByText(/secret raw/)).not.toBeInTheDocument()
      expect(screen.queryByText('$41.5k')).not.toBeInTheDocument()
    },
  )
})

describe('live earnings report', () => {
  it.each([
    ['SAR', 348.75, 5, '348.75 ر.س'],
    ['USD', 0, 0, '0.00 $'],
  ])('shows the API period, gross total and paid-session count for %s', async (currency, gross, sessions, displayAmount) => {
    const { transport } = await harness({
      report: {
        period: { from: '2026-10-01', to: '2026-10-31' },
        sessions: { completed: 8 },
        earnings: { currency, gross_completed_paid: gross, completed_paid_sessions: sessions },
      },
    })
    await ready()
    expect(transport.mock.calls.some(([url]) => String(url).endsWith('/therapists/reports'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'الأرباح' }))
    const report = within(await screen.findByRole('region', { name: 'تقرير أرباح الجلسات' }))
    expect(await report.findByText(displayAmount)).toBeInTheDocument()
    expect(report.getByText('2026-10-01')).toBeInTheDocument()
    expect(report.getByText('2026-10-31')).toBeInTheDocument()
    expect(report.getByText(String(sessions))).toBeInTheDocument()
    expect(transport).toHaveBeenCalledWith(
      'https://wallet.example.test/api/v1/therapists/reports',
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it.each([
    { gross_completed_paid: 50, completed_paid_sessions: 2 },
    { currency: 'USD', completed_paid_sessions: 2 },
    { currency: 'USD', gross_completed_paid: 50 },
  ])('does not substitute a currency or a zero when report fields are absent', async (earnings) => {
    await harness({ report: { period: { from: '2026-10-01', to: '2026-10-31' }, earnings } })
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'الأرباح' }))
    const report = within(await screen.findByRole('region', { name: 'تقرير أرباح الجلسات' }))
    expect(await report.findByRole('alert')).toHaveTextContent('تعذّر تحميل تقرير الأرباح')
    expect(report.queryByRole('button', { name: 'إعادة تحميل التقرير' })).toBeEnabled()
    expect(report.queryByText(/(?:0|50)\.00/)).not.toBeInTheDocument()
  })
})

describe('manual withdrawal request', () => {
  it('does not render a stray zero under the review button without a retry countdown', async () => {
    await harness()
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'طلب سحب' }))
    const dialog = within(screen.getByRole('dialog'))
    const form = dialog.getByRole('button', { name: 'مراجعة الطلب' }).closest('form')!
    const unwrappedText = Array.from(form.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent?.trim())
    expect(unwrappedText).not.toContain('0')
    expect(dialog.queryByRole('status')).not.toBeInTheDocument()
  })

  it('requires confirmation, sends exact documented JSON/headers and reports pending review instead of funds transferred', async () => {
    const h = await harness()
    await ready()
    openAndFill('25.50', 'wise', '  Real Holder  ')
    expect(screen.queryByRole('option', { name: /Shamcash|Al-Haram/ })).not.toBeInTheDocument()
    review()
    expect(h.posts()).toHaveLength(0)
    expect(screen.getByText('تأكيد طلب المراجعة اليدوية')).toBeInTheDocument()
    confirm()
    await screen.findByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)
    expect(h.posts()).toHaveLength(1)
    const [url, init] = h.posts()[0]
    expect(url).toBe('https://wallet.example.test/api/v1/therapists/wallet/withdraw')
    expect(JSON.parse(String(init.body))).toEqual({
      amount: 25.5,
      payout_details: { method: 'wise', account: 'destination-1234', holder_name: 'Real Holder' },
    })
    expect(typeof JSON.parse(String(init.body)).amount).toBe('number')
    const headers = new Headers(init.headers)
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.get('Accept')).toBe('application/json')
    expect(key(init)).toMatch(/^[\da-f-]{36}$/i)
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await ready()
    await waitFor(() => expect(screen.getAllByText('74.50 EUR')).toHaveLength(3))
    expect(
      screen.queryByText(/Successfully transferred|Withdrawal successful/i),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('status')).not.toHaveTextContent('destination-1234')
  })
  it.each(['bank_transfer', 'paypal', 'wise', 'other'])(
    'supports only documented method %s and omits blank holder_name',
    async (method) => {
      const h = await harness()
      await ready()
      openAndFill('20', method)
      review()
      confirm()
      await screen.findByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)
      expect(JSON.parse(String(h.posts()[0][1].body))).toEqual({
        amount: 20,
        payout_details: { method, account: 'destination-1234' },
      })
    },
  )
  it.each([
    ['19.99', 'الحد الأدنى'], ['100.01', 'الرصيد المتاح'], ['100001', 'سقف الطلب'],
    ...['25.501', '1e2', 'NaN', 'Infinity', '-20'].map(value => [value, 'بخانتين عشريتين كحد أقصى']),
  ])(
    'rejects precision, minimum or advisory balance violation %s before POST',
    async (amount, reason) => {
      const h = await harness()
      await ready()
      openAndFill(amount)
      review()
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(
        reason,
      )
      expect(h.posts()).toHaveLength(0)
    },
  )
  it('uses the deployment minimum instead of 20 and rejects empty destinations', async () => {
    const h = await harness({ wallet: summary({ min_withdrawal: 30 }) })
    await ready()
    openAndFill('25')
    review()
    expect(screen.getByRole('alert')).toHaveTextContent('30.00 EUR')
    fireEvent.change(screen.getByLabelText('مبلغ السحب'), { target: { value: '30' } })
    fireEvent.change(screen.getByLabelText('حساب الدفع'), { target: { value: '   ' } })
    review()
    expect(screen.getByRole('alert')).toHaveTextContent('أدخل حساب الدفع')
    expect(h.posts()).toHaveLength(0)
  })
  it.each([
    [summary({ available: 19 }), /الرصيد المتاح أقل/],
    [summary({ recent_withdrawals: [withdrawal()] }), /طلب السحب السابق قيد المراجعة/],
    [summary({ reserved: 1 }), /يوجد مبلغ محجوز/],
    [summary({ min_withdrawal: 100001, available: 200000 }), /الحد الأدنى للسحب يتجاوز/],
  ] as const)('disables withdrawal under server restrictions (%j)', async (wallet, reason) => {
    const h = await harness({ wallet })
    await ready()
    expect(screen.getByRole('button', { name: 'طلب سحب' })).toBeDisabled()
    expect(screen.getByText(reason)).toBeInTheDocument()
    expect(h.posts()).toHaveLength(0)
  })
  it('prevents rapid duplicate submission and modal dismissal during an in-flight POST', async () => {
    let resolve!: (response: Response) => void
    const h = await harness({
      onWithdraw: () =>
        new Promise<Response>((done) => {
          resolve = done
        }),
    })
    await ready()
    openAndFill()
    review()
    const button = screen.getByRole('button', { name: 'تأكيد الطلب للمراجعة' })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(h.posts()).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'جارٍ فحص الطلب…' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق الحوار' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'لوحة التحكم' }))
    expect(h.navigate).not.toHaveBeenCalled()
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    await act(async () => resolve(json({ withdrawal: withdrawal() }, 202)))
    await screen.findByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)
    expect(h.posts()).toHaveLength(1)
  })
  it('reconciles unknown network outcome, locks editing and retries the immutable body with the same key', async () => {
    let count = 0
    const h = await harness({
      onWithdraw: () => {
        if (++count === 1) throw new Error('raw account secret')
        return json({ withdrawal: withdrawal() }, 202)
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    const retry = await screen.findByRole('button', { name: 'إعادة الطلب نفسه' })
    await waitFor(() => expect(retry).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'تعديل الطلب' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('مبلغ السحب')).not.toBeInTheDocument()
    expect(screen.queryByText(/raw account secret/)).not.toBeInTheDocument()
    const first = h.posts()[0][1]
    const firstPostIndex = h.transport.mock.calls.findIndex(([, init]) => init?.method === 'POST')
    expect(
      h.transport.mock.calls
        .slice(firstPostIndex + 1)
        .some(([url]) => String(url).endsWith('/therapists/wallet')),
    ).toBe(true)
    fireEvent.click(retry)
    await screen.findByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)
    const second = h.posts()[1][1]
    expect(key(second)).toBe(key(first))
    expect(second.body).toBe(first.body)
    expect(h.posts()).toHaveLength(2)
  })
  it('reconciles a committed but lost response from fresh history without another POST', async () => {
    const h: Awaited<ReturnType<typeof harness>> = await harness({
      onWithdraw: () => {
        h.setWallet(
          summary({ reserved: 25.5, available: 74.5, recent_withdrawals: [withdrawal()] }),
        )
        throw new Error('network disconnect after commit')
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)
    expect(h.posts()).toHaveLength(1)
    await ready()
    expect(screen.getByRole('button', { name: 'طلب سحب' })).toBeDisabled()
  })
  it('retains an unresolved intent across route unmounts and replays only the original key', async () => {
    let count = 0
    const h = await harness({
      onWithdraw: () => {
        if (++count === 1) throw new Error('Synthetic lost response')
        return json({ withdrawal: withdrawal() }, 202)
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إعادة الطلب نفسه' })).toBeEnabled(),
    )
    const original = h.posts()[0][1]
    h.view.unmount()
    render(<Wallet api={h.api} navigate={h.navigate} />)
    await ready()
    expect(screen.queryByLabelText('مبلغ السحب')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إعادة الطلب نفسه' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'التحقق من الطلبات الأخيرة' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'إعادة الطلب نفسه' })).toBeEnabled(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'إعادة الطلب نفسه' }))
    await screen.findByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)
    expect(key(h.posts()[1][1])).toBe(key(original))
    expect(h.posts()[1][1].body).toBe(original.body)
  })
  it('clears unresolved payout drafts on same-account reauthentication, including batched identity changes', async () => {
    const h = await harness({
      onWithdraw: () => {
        throw new Error('Synthetic lost response')
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByText(/نتيجة الطلب غير مؤكدة/)
    await act(() => h.api.establish(session()))
    await ready()
    expect(screen.queryByText(/نتيجة الطلب غير مؤكدة/)).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    openAndFill()
    expect(screen.getByLabelText('اسم صاحب الحساب (اختياري)')).toHaveValue('')
  })
  it('separates a known pending withdrawal from an unknown in-flight conflict', async () => {
    await harness({ onWithdraw: () => json({ code: 'withdrawal_pending' }, 409) })
    await ready()
    openAndFill()
    review()
    confirm()
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('طلب السحب السابق قيد المراجعة.'))
    expect(screen.queryByRole('button', { name: 'إعادة الطلب نفسه' })).not.toBeInTheDocument()
  })
  it('keeps an unmatched in-flight conflict locked and never invents a fresh key', async () => {
    const h = await harness({
      onWithdraw: () => json({ message: 'sensitive conflict details' }, 409),
    })
    await ready()
    openAndFill()
    review()
    confirm()
    const retry = await screen.findByRole('button', { name: 'إعادة الطلب نفسه' })
    await waitFor(() => expect(retry).toBeEnabled())
    fireEvent.click(retry)
    await waitFor(() => expect(h.posts()).toHaveLength(2))
    await waitFor(() => expect(retry).toBeEnabled())
    expect(key(h.posts()[1][1])).toBe(key(h.posts()[0][1]))
    expect(screen.queryByRole('button', { name: 'تعديل الطلب' })).not.toBeInTheDocument()
    expect(screen.queryByText('sensitive conflict details')).not.toBeInTheDocument()
  })
  it('fails closed when reconciliation is unavailable after a server failure', async () => {
    const h: Awaited<ReturnType<typeof harness>> = await harness({
      onWithdraw: () => {
        h.setWallet({ invalid: true })
        return json({ message: 'database password' }, 500)
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByText(/تعذّرت تسوية الطلبات الأخيرة\. أبقِ هذه الصفحة مفتوحة ولا تنشئ طلباً آخر\./)
    expect(screen.getByRole('button', { name: 'إعادة الطلب نفسه' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'تعديل الطلب' })).not.toBeInTheDocument()
    expect(screen.queryByText('database password')).not.toBeInTheDocument()
    expect(h.posts()).toHaveLength(1)
  })
  it('permits corrected intent only after a definitive sanitized 422 rejection, using a new key', async () => {
    let count = 0
    const h = await harness({
      onWithdraw: (init) =>
        ++count === 1
          ? json(
              {
                message: 'private exception',
                errors: { 'payout_details.account': ['destination-1234 secret'] },
              },
              422,
            )
          : json({ withdrawal: withdrawal({ amount: JSON.parse(String(init.body)).amount }) }, 202),
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByLabelText('مبلغ السحب')
    expect(screen.getByRole('alert')).toHaveTextContent('تحقق من المعلومات المُدخلة.')
    expect(screen.queryByText(/private exception|destination-1234 secret/)).not.toBeInTheDocument()
    await ready()
    fireEvent.change(screen.getByLabelText('مبلغ السحب'), { target: { value: '30.00' } })
    review()
    confirm()
    await screen.findByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)
    expect(key(h.posts()[1][1])).not.toBe(key(h.posts()[0][1]))
    expect(JSON.parse(String(h.posts()[1][1].body)).amount).toBe(30)
  })
  it('honors Retry-After on throttling without a fake success or immediate re-submit', async () => {
    const h = await harness({
      onWithdraw: () => json({ message: 'raw rate-limit details' }, 429, { 'Retry-After': '2' }),
    })
    await ready()
    vi.useFakeTimers()
    openAndFill()
    review()
    await act(async () => confirm())
    expect(screen.getByRole('alert')).toHaveTextContent('طلبات كثيرة جداً')
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('status')).toHaveTextContent(/الثواني المتبقية: [1-9]\d*\./)
    expect(screen.getByRole('button', { name: 'تأكيد الطلب للمراجعة' })).toBeDisabled()
    expect(h.posts()).toHaveLength(1)
    await act(async () => vi.advanceTimersByTimeAsync(2100))
    expect(dialog.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'تأكيد الطلب للمراجعة' })).toBeEnabled()
    await act(async () => confirm())
    expect(h.posts()).toHaveLength(2)
    expect(key(h.posts()[1][1])).toBe(key(h.posts()[0][1]))
    expect(screen.queryByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)).not.toBeInTheDocument()
  })
  it('does not retry an ambiguous key after the 24-hour window or permit new intent', async () => {
    const h = await harness({
      onWithdraw: () => {
        throw new Error('unknown')
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    const retry = await screen.findByRole('button', { name: 'إعادة الطلب نفسه' })
    await waitFor(() => expect(retry).toBeEnabled())
    vi.useFakeTimers()
    vi.setSystemTime(Date.now() + 86400001)
    // Trigger a render without using a new intent.
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق الحوار' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'بتّ طلب السحب' })[0])
    expect(screen.getByRole('button', { name: 'إعادة الطلب نفسه' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'تعديل الطلب' })).not.toBeInTheDocument()
    expect(h.posts()).toHaveLength(1)
  })
  it('does not treat approved replay as paid and refetches the actual server status', async () => {
    const h: Awaited<ReturnType<typeof harness>> = await harness({
      onWithdraw: () => {
        h.setWallet(
          summary({
            withdrawn: 75.5,
            available: 74.5,
            recent_withdrawals: [withdrawal({ status: 'approved' })],
          }),
        )
        return json({ withdrawal: withdrawal() }, 202, { 'Idempotency-Replayed': 'true' })
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'طلبات السحب' }))
    expect(screen.getByText('معتمد')).toBeInTheDocument()
    expect(screen.queryByText('مدفوع')).not.toBeInTheDocument()
  })
  it('clears sensitive drafts and aborts stale mutation results on logout and actor change', async () => {
    let resolve!: (response: Response) => void
    const h = await harness({
      onWithdraw: () =>
        new Promise<Response>((done) => {
          resolve = done
        }),
    })
    await ready()
    openAndFill()
    review()
    confirm()
    const signal = h.posts()[0][1].signal!
    act(() => h.api.clear())
    expect(signal.aborted).toBe(true)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('إجمالي صافي الأرباح')).not.toBeInTheDocument()
    await act(async () => {
      h.setWallet(summary({ currency: 'GBP' }))
      await h.api.establish(session(nextActor))
      resolve(json({ withdrawal: withdrawal() }, 202))
    })
    await ready()
    expect(screen.queryByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)).not.toBeInTheDocument()
    openAndFill('25')
    expect(screen.getByLabelText('اسم صاحب الحساب (اختياري)')).toHaveValue('')
  })
  it('shows permission and authentication failures without moving money', async () => {
    const h = await harness({
      onWithdraw: () => json({ message: 'private permission information' }, 403),
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByText('هذا الإجراء غير مسموح لحسابك.')
    expect(screen.queryByText('private permission information')).not.toBeInTheDocument()
    expect(screen.queryByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)).not.toBeInTheDocument()
    expect(h.posts()).toHaveLength(1)
  })
  it('never treats a stale frontend balance as permission to withdraw after server rejection', async () => {
    const h: Awaited<ReturnType<typeof harness>> = await harness({
      onWithdraw: () => {
        h.setWallet(summary({ available: 19, withdrawn: 131 }))
        return json(
          {
            message: 'Insufficient balance. Available: 19.',
            errors: { amount: ['Internal balance details'] },
          },
          422,
        )
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByText('تحقق من المعلومات المُدخلة.')
    await ready()
    expect(screen.getByRole('button', { name: 'مراجعة الطلب' })).toBeDisabled()
    expect(h.posts()).toHaveLength(1)
    expect(screen.queryByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)).not.toBeInTheDocument()
    expect(screen.queryByText('Internal balance details')).not.toBeInTheDocument()
  })
  it('clears the page rather than reporting success after a POST 401', async () => {
    const h = await harness({
      onWithdraw: () => json({ message: 'Raw unauthorized exception' }, 401),
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByText('انتهت جلستك. يرجى تسجيل الدخول مجدداً.')
    expect(h.api.getUser()).toBeNull()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)).not.toBeInTheDocument()
    expect(screen.queryByText('Raw unauthorized exception')).not.toBeInTheDocument()
  })
  it('keeps a malformed successful response financially uncertain and requires reconciliation', async () => {
    const h = await harness({
      onWithdraw: () => json({ message: 'Funds transferred!', data: withdrawal() }, 202),
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByRole('button', { name: 'إعادة الطلب نفسه' })
    expect(screen.queryByRole('button', { name: 'تعديل الطلب' })).not.toBeInTheDocument()
    expect(screen.queryByText('Funds transferred!')).not.toBeInTheDocument()
    expect(screen.queryByText(/طلب السحب قيد المراجعة\. لم يُؤكَّد أي تحويل مالي\. تحقق من الطلبات الأخيرة لحالته الحالية\./)).not.toBeInTheDocument()
    expect(h.posts()).toHaveLength(1)
  })
  it('defers reconciliation and replay until Retry-After elapses on a 503', async () => {
    const h = await harness({
      onWithdraw: () =>
        json({ message: 'Service temporarily unavailable.' }, 503, { 'Retry-After': '5' }),
    })
    await ready()
    vi.useFakeTimers()
    openAndFill()
    review()
    await act(async () => confirm())
    const walletReads = () =>
      h.transport.mock.calls.filter(([url]) => String(url).endsWith('/therapists/wallet')).length
    expect(walletReads()).toBe(1)
    expect(screen.getByRole('button', { name: 'التحقق من الطلبات الأخيرة' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'إعادة الطلب نفسه' })).toBeDisabled()
    await act(async () => vi.advanceTimersByTimeAsync(5100))
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'التحقق من الطلبات الأخيرة' })),
    )
    expect(walletReads()).toBeGreaterThan(1)
    expect(screen.getByRole('button', { name: 'إعادة الطلب نفسه' })).toBeEnabled()
    expect(h.posts()).toHaveLength(1)
  })
  it('blocks ambiguous replay if the configured wallet currency changes', async () => {
    const h: Awaited<ReturnType<typeof harness>> = await harness({
      onWithdraw: () => {
        h.setWallet(summary({ currency: 'GBP' }))
        throw new Error('unknown outcome')
      },
    })
    await ready()
    openAndFill()
    review()
    confirm()
    await screen.findByText(
      'تغيّرت عملة المحفظة. لا تعِد المحاولة؛ يجب على الدعم المالي تسوية الطلب السابق.',
    )
    await ready()
    expect(screen.getByRole('button', { name: 'إعادة الطلب نفسه' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'تعديل الطلب' })).not.toBeInTheDocument()
    expect(h.posts()).toHaveLength(1)
  })
  it('retains the original explicit no-api demo preview flow', () => {
    window.history.replaceState({}, '', '/wallet?state=shamcash')
    render(<Wallet navigate={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('مبلغ السحب'), { target: { value: '500' } })
    fireEvent.change(screen.getByLabelText('رمز شام كاش'), { target: { value: 'demo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('status')).toHaveTextContent('معاينة تجريبية فقط')
    expect(screen.getByRole('status')).toHaveTextContent(
      'لم يُرسل طلب سحب ولم يُنقل مال',
    )
  })
})
