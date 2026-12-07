import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HomeworkWizard } from '../src/HomeworkWizard'
import { ApiClient } from '../src/api'

const navigate = vi.fn()

function renderWizard(url = '/homework/create') {
  window.history.replaceState({}, '', url)
  return render(<HomeworkWizard navigate={navigate} />)
}
function liveApi(get: ReturnType<typeof vi.fn>, mutate: ReturnType<typeof vi.fn>) {
  const user = { id: 'therapist-id' }
  return {
    getUser: () => user,
    getSessionKey: () => 1,
    subscribe: () => () => undefined,
    get,
    mutate,
  } as unknown as ApiClient
}

beforeEach(() => {
  navigate.mockClear()
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_DEMO_MODE', 'true')
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  window.history.replaceState({}, '', '/homework/create')
})

describe('r5 add-new-content wizard', () => {
  it('renders the type picker, form fields, actions and the live patient preview', () => {
    renderWizard()
    expect(screen.getByRole('heading', { name: 'إضافة محتوى جديد' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'معاينة المريض' })).toBeInTheDocument()
    expect(screen.getByText('معاينة مباشرة')).toBeInTheDocument()
    const cards = document.querySelectorAll('.hw-type-card')
    expect(cards).toHaveLength(7)
    expect(screen.getByRole('button', { name: 'مقال / درس' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByLabelText('العنوان')).toBeInTheDocument()
    expect(screen.getByLabelText('التعليمات / الوصف')).toBeInTheDocument()
    expect(screen.getByText('حقول إضافية حسب نوع المحتوى')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إعادة ضبط' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'نشر' })).toBeInTheDocument()
  })

  it('swaps the additional fields when another content type is selected', () => {
    renderWizard()
    fireEvent.click(screen.getByRole('button', { name: 'صوت' }))
    expect(screen.getByRole('button', { name: 'صوت' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('ملف الصوت (تجريبي)')).toBeInTheDocument()
    expect(screen.getByText('صورة الصوت المصغّرة')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'هدف' }))
    expect(screen.getByText('الهدف')).toBeInTheDocument()
    expect(screen.queryByText('ملف الصوت (تجريبي)')).toBeNull()
  })

  it('updates the phone preview title live from the Title field', () => {
    renderWizard()
    fireEvent.change(screen.getByLabelText('العنوان'), { target: { value: 'Breathing Exercise' } })
    expect(document.querySelector('.hw-phone-title')).toHaveTextContent('Breathing Exercise')
  })

  it('blocks publish with a validation error when the title is empty', () => {
    renderWizard()
    fireEvent.click(screen.getByRole('button', { name: 'نشر' }))
    expect(screen.getByRole('alert')).toHaveTextContent('العنوان مطلوب للنشر')
    expect(screen.getByLabelText('العنوان')).toHaveAttribute('aria-invalid', 'true')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('routes a valid demo publish to the library published state', () => {
    renderWizard()
    fireEvent.change(screen.getByLabelText('العنوان'), { target: { value: 'Evening calm' } })
    fireEvent.click(screen.getByRole('button', { name: 'نشر' }))
    expect(navigate).toHaveBeenCalledWith('/homework?state=published')
  })

  it('prefills the filled fixture state and shows the draft banner only under ?state=draft', () => {
    const { unmount } = renderWizard('/homework/create?state=filled')
    expect(screen.getByLabelText('العنوان')).toHaveValue('نشاط يومي صغير')
    expect(screen.getByRole('button', { name: 'صوت' })).toHaveAttribute('aria-pressed', 'true')
    unmount()
    renderWizard('/homework/create?state=draft')
    expect(screen.getByRole('status')).toHaveTextContent('حُفظت المسودة')
  })

  it('live mode offers only text, video and link without uploads and creates on the server', async () => {
    const mutate = vi.fn().mockResolvedValue({})
    const api = liveApi(vi.fn(), mutate)
    window.history.replaceState({}, '', '/homework/create')
    render(<HomeworkWizard navigate={navigate} api={api} />)
    expect(screen.queryByRole('button', { name: 'صوت' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'هدف' })).not.toBeInTheDocument()
    expect(document.querySelector('.hw-upload')).toBeNull()
    fireEvent.change(screen.getByLabelText('العنوان'), { target: { value: 'Real content' } })
    fireEvent.click(screen.getByRole('button', { name: 'نشر' }))
    expect(screen.getByText('نص المحتوى مطلوب.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'فيديو' }))
    fireEvent.change(screen.getByLabelText('رابط الفيديو'), { target: { value: 'not a link' } })
    fireEvent.click(screen.getByRole('button', { name: 'نشر' }))
    expect(screen.getByText(/أدخل رابطاً صالحاً يبدأ/)).toBeInTheDocument()
    expect(mutate).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('رابط الفيديو'), {
      target: { value: 'https://example.com/v' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'نشر' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/homework'))
    expect(mutate.mock.calls[0][0]).toBe('/therapists/content')
    expect(mutate.mock.calls[0][1]).toEqual({
      title: 'Real content',
      content_type: 'video',
      body: null,
      url: 'https://example.com/v',
    })
    expect(mutate.mock.calls[0][3]).toBe('POST')
  })

  it('live mode loads an existing item and saves it with PUT', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const mutate = vi.fn().mockResolvedValue({})
    const get = vi.fn().mockResolvedValue({
      content: { id, title: 'Old', content_type: 'text', body: 'Words', url: null, assigned_patients: [] },
    })
    window.history.replaceState({}, '', `/homework/create?id=${id}`)
    render(<HomeworkWizard navigate={navigate} api={liveApi(get, mutate)} />)
    expect(await screen.findByLabelText('العنوان')).toHaveValue('Old')
    expect(get.mock.calls[0][0]).toBe(`/therapists/content/${id}`)
    fireEvent.change(screen.getByLabelText('العنوان'), { target: { value: 'New' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/homework'))
    expect(mutate.mock.calls[0][0]).toBe(`/therapists/content/${id}`)
    expect(mutate.mock.calls[0][1]).toEqual({ title: 'New', content_type: 'text', body: 'Words', url: null })
    expect(mutate.mock.calls[0][3]).toBe('PUT')
  })

  it('renders nothing without the demo fixture flags', () => {
    vi.stubEnv('VITE_DEMO_MODE', 'false')
    const { container } = renderWizard()
    expect(container).toBeEmptyDOMElement()
  })
})
