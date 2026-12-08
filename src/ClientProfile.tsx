import { useState, type FormEvent } from 'react'
import { apiId, type ApiClient } from './api'
import { useApiUser } from './api-hooks'
import { formatCalendarDate, formatTimestamp } from './display-date'
import { DesignIcon, Workspace } from './Workspace'
import { CareAvatar, MutationStatus, ResourceStatus, careDate, careInstant, useCareMutation, useCareResource, type CareClient, type CareContent, type CareSession } from './api-sessions-and-clinical-support'
import { arabicLabel, assessmentLabels, complianceLabels, contentTypeLabels, enrollmentLabels, genderLabels, mediumLabel, sessionStatusLabel, verificationLabels } from './arabic-labels'
import { PatientMoodHistory } from './PatientMoodHistory'
import './visual-client-profile.css'

type ClientRead = {
  client: { id: string; full_name: string; age: number; gender: string; language: string }
  clinical: {
    assessment_score: number
    safety_flag: boolean
    compliance_level: string | null
    latest_assessment: { type: string; score: number; completed_at: string | null } | null
  }
  sessions: CareSession[]
  stats: { total_sessions: number; completed: number; cancelled: number }
}
type NotesRead = {
  notes: { id: string; body: string; created_at: string | null }[]
  session_reports: { session_id: string; session_date: string | null; summary: string }[]
}
type CareContextRead = {
  active_enrollment?: {
    status: string
    program_name?: string | null
    package_name?: string | null
    program?: { name?: string | null } | null
    package?: { name?: string | null } | null
  } | null
  subscription?: {
    verification_status: string | null
    start_date: string | null
    end_date: string | null
  } | null
}
type Tab = 'overview' | 'sessions' | 'notes' | 'content'
type Props = { api: ApiClient; navigate: (path: string) => void }

export function ClientProfile({ api, navigate }: Props) {
  const user = useApiUser(api)
  let patientId: string | null = null
  try {
    patientId = apiId(new URLSearchParams(window.location.search).get('id') || '')
  } catch {
    // Never use an untrusted route value in an API path.
  }
  if (!user || user.role !== 'therapist' || !user.is_active || !user.phone_verified_at)
    return <p role="alert">سجّل الدخول بحساب معالج نشط لعرض العملاء.</p>
  if (!patientId)
    return (
      <Workspace title="إدارة العملاء / الملفات" active="Clients" api={api} navigate={navigate}>
        <p role="alert" className="client-profile-invalid">اختر عميلاً من قائمة عملائك.</p>
      </Workspace>
    )
  return (
    <ClientProfileContent
      key={`${api.getSessionKey()}:${patientId}`}
      api={api}
      navigate={navigate}
      patientId={patientId}
    />
  )
}

function ClientProfileContent({ api, navigate, patientId }: Props & { patientId: string }) {
  const timezone = api.getUser()?.timezone || 'UTC'
  const [tab, setTab] = useState<Tab>('overview')
  const [filter, setFilter] = useState('All')
  const [note, setNote] = useState('')
  const clients = useCareResource<CareClient[]>(api, '/therapists/clients?per_page=100', 'pages')
  const relationship = clients.data?.find((item) => item.id === patientId)
  const active = relationship?.status === 'active' && !clients.loading && !clients.error
  const base = `/therapists/clients/${patientId}`
  const profile = useCareResource<ClientRead>(api, active ? base : null)
  const notes = useCareResource<NotesRead>(api, active && tab === 'notes' ? `${base}/notes` : null)
  const care = useCareResource<CareContextRead>(api, active ? `${base}/care-context` : null)
  const enrollment = care.data?.active_enrollment
  const programName = enrollment?.program?.name || enrollment?.program_name
  const packageName = enrollment?.package?.name || enrollment?.package_name
  const subscription = care.data?.subscription
  const content = useCareResource<CareContent[]>(
    api,
    active && tab === 'content' ? `/therapists/content?patient_id=${patientId}&per_page=100` : null,
    'content',
  )
  const mutation = useCareMutation(api, notes.reload)
  const sameClient = !profile.data || profile.data.client.id === patientId
  const ready = active && sameClient && !!profile.data && !profile.loading && !profile.error
  const notesReady = !!notes.data && !notes.loading && !notes.error
  const sessions = profile.data?.sessions ?? []
  const today = Date.now()
  const sessionRows = sessions.filter((item) => {
    if (filter === 'All') return true
    if (filter === 'Completed') return item.status === 'completed'
    if (filter === 'Cancelled') return item.status === 'cancelled'
    return ['pending', 'confirmed'].includes(item.status) && (careInstant(item) ?? 0) >= today
  })
  async function addNote(event: FormEvent) {
    event.preventDefault()
    if (!ready || !notesReady || mutation.disabled || note.trim().length < 3 || note.trim().length > 5000) return
    await mutation.run(`${base}/notes`, { body: note.trim() }, {
      onSuccess: () => setNote(''),
      success: 'تمت إضافة ملاحظتك الخاصة.',
    })
  }
  return (
    <Workspace
      title="إدارة العملاء / الملفات"
      mobileTitle="إدارة العملاء / الملف"
      active="Clients"
      api={api}
      navigate={navigate}
    >
      <div className="client-profile-layout">
        <aside className="client-profile-summary">
          <div className="client-profile-identity">
            <CareAvatar name={relationship?.full_name || 'عميل'} detail />
            <div>
              <h2>{relationship?.full_name || 'عميل'}</h2>
              {ready && <p>العمر {profile.data?.client.age} · {arabicLabel(profile.data?.client.gender, genderLabels, 'غير محدد')}</p>}
            </div>
          </div>
          <button
            className="teal-button client-profile-contact"
            disabled={!active}
            onClick={() => navigate(`/chats?client=${patientId}`)}
          >
            مراسلة العميل
          </button>
          {!active && (
            <p className="disabled-reason">
              {clients.loading
                ? 'يعمل زر المراسلة بعد اكتمال تحميل بيانات العميل.'
                : clients.error
                  ? 'زر المراسلة متوقف لتعذّر تحميل بيانات العميل. اضغط زر إعادة التحميل.'
                  : 'المراسلة متاحة للعملاء الحاليين فقط، وهذا العميل ليس ضمن عملائك الحاليين.'}
            </p>
          )}
          <div className="client-profile-actions">
            <button className="soft-button" disabled>
              حجز موعد
            </button>
            <button className="soft-button" disabled>
              اتصال
            </button>
          </div>
          <p className="disabled-reason">
            الحجز غير متاح للمعالج: العميل هو من يحجز الجلسة من تطبيقه. والاتصال الهاتفي غير متاح
            من المنصة؛ استخدم المراسلة أو رابط الجلسة.
          </p>
          <h3>معلومات التواصل</h3>
          <p className="client-profile-unavailable">بيانات التواصل المباشر مع العميل لا تُعرض للمعالج؛ تواصل معه عبر المراسلة.</p>
          <h3>الاشتراك</h3>
          {care.error ? (
            <p className="client-profile-unavailable">تعذّر تحميل بيانات الاشتراك.</p>
          ) : !care.data ? (
            <p className="client-profile-unavailable">
              {active ? 'جارٍ تحميل بيانات الاشتراك…' : 'بيانات الاشتراك غير متاحة لهذا العميل.'}
            </p>
          ) : !enrollment && !subscription ? (
            <p className="client-profile-unavailable">لا يوجد برنامج أو اشتراك حالي.</p>
          ) : (
            <>
              {enrollment && (
                <p className="client-profile-unavailable">
                  {programName || 'برنامج'}
                  {packageName ? ` · ${packageName}` : ''} · {arabicLabel(enrollment.status, enrollmentLabels, 'الحالة غير معروفة')}
                </p>
              )}
              {subscription && (
                <p className="client-profile-unavailable">
                  {arabicLabel(subscription.verification_status, verificationLabels, 'الحالة غير متاحة')} · من{' '}
                  {formatCalendarDate(subscription.start_date) || 'تاريخ بدء غير متاح'} إلى{' '}
                  {formatCalendarDate(subscription.end_date) || 'تاريخ انتهاء غير متاح'}
                </p>
              )}
            </>
          )}
        </aside>
        <div className="client-profile-content">
          <div className="client-profile-tabs" role="tablist" aria-label="أقسام ملف العميل">
            {([
              ['overview', 'نظرة عامة'],
              ['sessions', 'الجلسات'],
              ['notes', 'الملاحظات'],
              ['content', 'محتوى مخصص'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                role="tab"
                aria-selected={tab === value}
                className={tab === value ? 'selected' : ''}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <ResourceStatus resource={clients} label="قائمة العملاء" />
          {!clients.loading && !clients.error && !relationship && (
            <p role="alert">هذا العميل ليس في قائمة عملائك الحالية.</p>
          )}
          {relationship?.status === 'past' && (
            <p role="alert">المعلومات الإكلينيكية الحالية غير متاحة لعميل سابق.</p>
          )}
          <ResourceStatus resource={profile} label="ملف العميل" />
          {!sameClient && <p role="alert">الملف المعاد لا يطابق هذا العميل.</p>}
          {ready && tab === 'overview' && profile.data && (
            <div className="client-profile-overview">
              <div className="client-profile-stats">
                <div><strong>{profile.data.stats.total_sessions}</strong><span>إجمالي الجلسات</span></div>
                <div><strong>{profile.data.stats.completed}</strong><span>الجلسات المكتملة</span></div>
                <div><strong>{profile.data.stats.cancelled}</strong><span>الجلسات الملغاة</span></div>
              </div>
              <div className="client-profile-clinical">
                <div><span>درجة التقييم</span><strong>{profile.data.clinical.assessment_score}</strong></div>
                <div><span>الالتزام</span><strong>{arabicLabel(profile.data.clinical.compliance_level, complianceLabels, 'غير متاح')}</strong></div>
                <div><span>علامة السلامة</span><strong>{profile.data.clinical.safety_flag ? 'توجد علامة خطر' : 'بدون علامة'}</strong></div>
                {profile.data.clinical.latest_assessment && (
                  <div><span>آخر تقييم · {arabicLabel(profile.data.clinical.latest_assessment.type, assessmentLabels, 'تقييم')}</span><strong>{profile.data.clinical.latest_assessment.score}</strong></div>
                )}
                <p>مخططات التقدم والاستنتاجات الإكلينيكية غير متاحة حالياً.</p>
              </div>
              <PatientMoodHistory api={api} patientId={patientId} timezone={timezone} />
            </div>
          )}
          {ready && tab === 'sessions' && (
            <div className="client-profile-sessions">
              <div className="client-profile-session-controls">
                <div role="group" aria-label="تصفية جلسات العميل">
                  {['All', 'Upcoming', 'Completed', 'Cancelled'].map((value) => (
                    <button key={value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{{ All: 'الكل', Upcoming: 'القادمة', Completed: 'المكتملة', Cancelled: 'الملغاة' }[value]}</button>
                  ))}
                </div>
                <button className="teal-button" disabled>حجز جلسة</button>
              </div>
              <p className="disabled-reason">الحجز غير متاح للمعالج: العميل هو من يحجز الجلسة من تطبيقه.</p>
              {!sessionRows.length && <p className="client-profile-empty">لا توجد جلسات مطابقة.</p>}
              {sessionRows.map((session) => (
                <button
                  key={session.id}
                  className={`client-profile-session client-profile-session-${session.status}`}
                  onClick={() => navigate(`/sessions/upcoming?id=${apiId(session.id)}`)}
                >
                  <span className="client-profile-session-mark" aria-hidden="true"><DesignIcon name="part2-07-imgCalendarAlt.svg" /></span>
                  <span className="client-profile-session-copy"><strong>{session.is_initial ? 'استشارة أولية' : 'جلسة علاج'}</strong><small>{careDate(session, timezone)} · {mediumLabel(session.medium)}</small></span>
                  <span className="client-profile-session-status">{sessionStatusLabel(session.status)}</span>
                </button>
              ))}
            </div>
          )}
          {active && tab === 'notes' && (
            <div className="client-profile-notes">
              <ResourceStatus resource={notes} label="الملاحظات الخاصة" />
              <form onSubmit={(event) => void addNote(event)} className="client-profile-note-form">
                <label htmlFor="client-note">ملاحظة جديدة</label>
                <textarea
                  id="client-note"
                  placeholder="اكتب ملاحظتك هنا..."
                  value={note}
                  maxLength={5000}
                  onChange={(event) => setNote(event.target.value)}
                />
                <button className="teal-button" disabled={!ready || !notesReady || mutation.disabled || note.trim().length < 3}>إضافة الملاحظة</button>
                {note.trim().length < 3 && (
                  <p className="disabled-reason">يعمل زر الإضافة بعد كتابة ملاحظة من 3 أحرف على الأقل.</p>
                )}
              </form>
              <MutationStatus mutation={mutation} refreshed={notesReady} />
              <h3>الملاحظات السابقة</h3>
              {notesReady && !notes.data?.notes.length && <p>لا توجد ملاحظات خاصة بعد.</p>}
              {notes.data?.notes.map((item) => {
                const date = formatTimestamp(item.created_at, timezone)
                return (
                  <article className="client-profile-note" key={item.id}>
                    <strong>ملاحظة المعالج الخاصة</strong>
                    {date && <time dateTime={item.created_at ?? undefined}>{date}</time>}
                    <p>{item.body}</p>
                  </article>
                )
              })}
              {!!notes.data?.session_reports.length && <h3>تقارير الجلسات (مرئية للمريض)</h3>}
              {notes.data?.session_reports.map((item) => {
                const date = formatCalendarDate(item.session_date)
                return (
                  <article className="client-profile-note" key={item.session_id}>
                    <strong>تقرير الجلسة</strong>
                    {date && <time dateTime={item.session_date ?? undefined}>{date}</time>}
                    <p>{item.summary}</p>
                  </article>
                )
              })}
            </div>
          )}
          {active && tab === 'content' && (
            <div className="client-profile-content-list">
              <ResourceStatus resource={content} label="المحتوى المسند" />
              <h3>محتوى مخصص</h3>
              {!content.loading && !content.error && !content.data?.length && <p>لا يوجد محتوى مسند بعد.</p>}
              {content.data?.map((item) => <article key={item.id} className="client-profile-note"><strong>{item.title}</strong><p>{arabicLabel(item.content_type, contentTypeLabels, 'محتوى')}</p></article>)}
            </div>
          )}
        </div>
      </div>
    </Workspace>
  )
}
