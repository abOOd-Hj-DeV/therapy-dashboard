import { useEffect, useState, type FormEvent } from 'react'
import { ApiClient, ApiError, apiId, externalLink, safeExternalUrl } from './api'
import { formatCalendarDate, formatTimestamp } from './display-date'
import { Workspace } from './Workspace'
import { Modal } from './ui'
import { CareAvatar, CareStatus, MutationStatus, ResourceStatus, careDate, careInstant, careMeetingLink, careMeetingUrl, useCareMutation, useCareOnline, useCareResource, type CareClient, type CareContent, type CareResource, type CareSession } from './api-sessions-and-clinical-support'
import { arabicLabel, assessmentLabels, complianceLabels, contentTypeLabels, enrollmentLabels, genderLabels, languageLabels, mediumLabel, paymentStatusLabel, sessionStatusLabel, verificationLabels } from './arabic-labels'

type Props = { api: ApiClient; navigate: (path: string) => void }
type SessionRead = {
  session: CareSession
  status_log: {
    id: string
    from_status: string | null
    to_status: string
    created_at: string
    actor: { name: string } | null
  }[]
}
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
  notes: { id: string; session_id: string | null; body: string; created_at: string | null }[]
  session_reports: { session_id: string; session_date: string | null; summary: string }[]
}
type CareModule = {
  id: string
  title: string
  is_hideable: boolean
  is_hidden: boolean
  locked: boolean
  lock_reason: string | null
  status: 'pending' | 'completed'
  homework_prompt: string | null
  homework: Record<string, string | null> | (string | null)[] | null
  homework_submitted_at: string | null
  completed_at: string | null
}
type ModulesRead = {
  patient_id: string
  has_active_subscription: boolean
  programs: { id: string; name: string; modules: CareModule[] }[]
}
type TherapeuticCategory = {
  id: string
  key: string
  name_ar: string
  name_en?: string | null
}
type LifecyclePackage = {
  id: string
  name: string
  number_of_sessions?: number | null
  duration_days?: number | null
  price?: string | null
}
type LifecycleProgram = { id: string; name: string }
type RecommendationStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'alternative_selected'
  | 'superseded'
  | 'expired'
type CareRecommendation = {
  id: string | null
  note: string | null
  revision?: number | null
  status?: RecommendationStatus | null
  decision_reason?: string | null
  needs_new_recommendation?: boolean | null
  package: LifecyclePackage | null
  selected_package?: LifecyclePackage | null
  program: LifecycleProgram | null
}
type CareEnrollment = {
  id: string
  status: string
  sessions_total: number | null
  sessions_used: number | null
  sessions_remaining: number | null
  completed_at: string | null
  package?: LifecyclePackage | null
  program?: LifecycleProgram | null
  package_name?: string | null
  program_name?: string | null
}
type CareProgress = {
  status?: string | null
  completed_modules?: number | null
  total_modules?: number | null
  required_completed?: number | null
  required_total?: number | null
  percent?: number | null
  completion_percentage?: number | null
}
type CareContextRead = {
  patient_id?: string
  diagnosis: {
    id: string
    status?: string
    severity_text: string | null
    note?: string | null
    created_at: string | null
    category?: TherapeuticCategory | null
    therapeutic_category?: TherapeuticCategory | null
  } | null
  recommendation: CareRecommendation | null
  enrollment: CareEnrollment | null
  active_enrollment?: CareEnrollment | null
  subscription: {
    verification_status: string | null
    start_date: string | null
    end_date: string | null
  } | null
  progress: CareProgress | null
  progress_summary?: CareProgress | null
  current_recommendation?: CareRecommendation | null
  mood_summary?: MoodEntry | null
}
type SessionPreparationRead = {
  preparation: {
    session_id: string
    answers: { question: string; answer: string | null }[] | null
    updated_at: string | null
  } | null
}
type ExerciseCompletion = {
  id: string
  exercise_key: string
  title: string
  duration_seconds: number | null
  notes: string | null
  payload?: unknown
  completed_at: string | null
}
type MoodEntry = {
  score: number
  log_date: string | null
  note?: string | null
  created_at: string | null
}
type ListRead<T> = T[] | { data?: T[] | { data?: T[] } | null } | null

function listRows<T>(value: ListRead<T>): T[] {
  if (Array.isArray(value)) return value
  const data = value?.data
  if (Array.isArray(data)) return data
  return Array.isArray(data?.data) ? data.data : []
}

// The patient-activity endpoints are optional: a server that does not expose one answers 404.
function notProvided(resource: CareResource<unknown>) {
  return resource.error instanceof ApiError && resource.error.status === 404
}

function ActivityStatus({ resource, label }: { resource: CareResource<unknown>; label: string }) {
  if (notProvided(resource)) return <p>{label} غير متاح حالياً.</p>
  return <ResourceStatus resource={resource} label={label} />
}
type PackageOption = {
  id: string
  name: string
  program_id?: string
  program_name?: string
  program?: LifecycleProgram | null
  number_of_sessions: number
  duration_days: number
  price: string
  therapeutic_category_id?: string | null
  category?: TherapeuticCategory | null
  therapeutic_category?: TherapeuticCategory | null
}
type PackageProgramGroup = {
  id?: string
  program_id?: string
  name?: string
  program_name?: string
  program?: LifecycleProgram | null
  therapeutic_category_id?: string | null
  category?: TherapeuticCategory | null
  therapeutic_category?: TherapeuticCategory | null
  packages?: PackageOption[]
}
type PackageOptionsRead = {
  programs?: PackageProgramGroup[]
  categories?: TherapeuticCategory[]
  data?:
    | PackageProgramGroup[]
    | PackageOption[]
    | { programs?: PackageProgramGroup[]; categories?: TherapeuticCategory[] }
}
type ResolvedPackageOption = PackageOption & {
  program_id: string
  program_name: string
  categoryId: string | null
  category: TherapeuticCategory | null
}

function normalizeCareContext(raw: CareContextRead | null): CareContextRead | null {
  if (!raw) return null
  return {
    ...raw,
    recommendation: raw.recommendation ?? raw.current_recommendation ?? null,
    enrollment: raw.enrollment ?? raw.active_enrollment ?? null,
    progress: raw.progress ?? raw.progress_summary ?? null,
  }
}

function entityCategory(value: {
  category?: TherapeuticCategory | null
  therapeutic_category?: TherapeuticCategory | null
} | null | undefined) {
  return value?.category ?? value?.therapeutic_category ?? null
}

function packageGroups(data: PackageOptionsRead | null): PackageProgramGroup[] {
  const nested = Array.isArray(data?.data) ? data.data : data?.data?.programs
  const rows = data?.programs ?? nested ?? []
  if (!rows.length) return []
  if ((rows as PackageProgramGroup[]).some((row) => Array.isArray(row.packages)))
    return rows as PackageProgramGroup[]
  const grouped = new Map<string, PackageProgramGroup>()
  for (const option of rows as PackageOption[]) {
    const programId = option.program_id || 'unknown-program'
    const current = grouped.get(programId) ?? {
      program_id: programId,
      program_name: option.program_name,
      therapeutic_category_id: option.therapeutic_category_id,
      therapeutic_category: entityCategory(option),
      packages: [],
    }
    current.packages?.push(option)
    grouped.set(programId, current)
  }
  return [...grouped.values()]
}

function resolvePackageOptions(data: PackageOptionsRead | null): ResolvedPackageOption[] {
  return packageGroups(data).flatMap((group) => {
    const groupProgramId = group.program_id ?? group.id ?? group.program?.id ?? ''
    const groupProgramName =
      group.program_name ?? group.name ?? group.program?.name ?? 'برنامج غير مسمى'
    const groupCategory = entityCategory(group)
    const groupCategoryId = groupCategory?.id ?? group.therapeutic_category_id ?? null
    return (group.packages ?? []).map((option) => {
      const category = entityCategory(option) ?? groupCategory
      return {
        ...option,
        program_id: option.program_id || option.program?.id || groupProgramId,
        program_name: option.program_name || option.program?.name || groupProgramName,
        category,
        categoryId: category?.id ?? option.therapeutic_category_id ?? groupCategoryId,
      }
    })
  })
}

function packageLabel(item: LifecyclePackage | ResolvedPackageOption) {
  const sessions =
    item.number_of_sessions === 0
      ? 'برنامج فقط بلا جلسات'
      : item.number_of_sessions != null
        ? `عدد الجلسات: ${item.number_of_sessions}`
        : 'عدد الجلسات غير متاح'
  return `${item.name} · ${sessions}`
}

function RecommendationStatusText({ recommendation }: { recommendation: CareRecommendation }) {
  const labels: Record<RecommendationStatus, string> = {
    pending: 'بانتظار قرار المريض',
    accepted: 'قبل المريض الباقة المرشحة',
    rejected: 'رفض المريض الباقة المرشحة ولم يختر بديلاً',
    alternative_selected: 'اختار المريض باقة بديلة لنفس البرنامج',
    superseded: 'استُبدلت بتوصية أحدث',
    expired: 'منتهية الصلاحية',
  }
  return <>{recommendation.status ? labels[recommendation.status] : 'توصية قديمة للقراءة فقط'}</>
}
function validId(value: string | null) {
  if (!value) return null
  try {
    return apiId(value)
  } catch {
    return null
  }
}

export function LiveCareRecord({ api, navigate }: Props) {
  const params = new URLSearchParams(window.location.search)
  const rawSessionId = params.get('id')
  const sessionId = validId(rawSessionId)
  // A session always determines its own patient. Never trust a separate name/client query.
  const directClientId = rawSessionId ? null : validId(params.get('client'))
  const validRoute = !!sessionId || !!directClientId
  const sessions = useCareResource<SessionRead>(api, sessionId ? `/sessions/${sessionId}` : null)
  const clients = useCareResource<CareClient[]>(
    api,
    validRoute ? '/therapists/clients?per_page=100' : null,
    'pages',
  )
  const session = sessions.data?.session
  const owned = !session || session.therapist_id === api.getUser()?.id
  const patientId = sessionId ? validId(session?.patient_id ?? null) : directClientId
  const client = clients.data?.find((item) => item.id === patientId)
  const careContext = useCareResource<CareContextRead>(
    api,
    patientId && client?.status === 'active'
      ? `/therapists/clients/${apiId(patientId)}/care-context`
      : null,
  )
  const normalizedCareContext = {
    ...careContext,
    data: normalizeCareContext(careContext.data),
  }
  const timezone = api.getUser()?.timezone || 'UTC'
  const [tab, setTab] = useState(rawSessionId ? 'before' : 'record')
  const ready =
    !!clients.data &&
    !clients.loading &&
    !clients.error &&
    (!sessionId || (!!session && !sessions.loading && !sessions.error)) &&
    owned
  return (
    <Workspace
      title={sessionId ? 'الجلسات / سجل الجلسة' : 'المرضى / السجل الإكلينيكي'}
      active={sessionId ? 'Sessions' : 'Clients'}
      api={api}
      navigate={navigate}
    >
      {!validRoute && (
        <p role="alert">
          الرابط غير صالح. افتح الجلسة أو المريض من قائمة الجلسات أو قائمة المرضى.
        </p>
      )}
      <ResourceStatus resource={sessions} label="بيانات الجلسة" />
      <ResourceStatus resource={clients} label="بيانات المرضى" />
      {!owned && <p role="alert">هذه الجلسة لا تخص المعالج المسجّل دخوله.</p>}
      {validRoute && owned && patientId && (
        <div
          className={`session-detail care-session-detail ${tab === 'record' ? 'show-record' : ''}`}
        >
          <div className="detail-tabs segmented-control" role="tablist" aria-label="عرض الجلسة">
            {['before', 'record'].map((value) => (
              <button
                key={value}
                role="tab"
                aria-selected={tab === value}
                className={tab === value ? 'selected' : ''}
                onClick={() => setTab(value)}
              >
                {value === 'before' ? 'قبل الجلسة' : 'سجل الجلسة'}
              </button>
            ))}
          </div>
          <header className="detail-header">
            <div className="detail-client">
              <CareAvatar name={client?.full_name || 'مريض'} detail />
              <div>
                <h2>{client?.full_name || 'اسم المريض غير متاح'}</h2>
                <p>
                  {session ? careDate(session, timezone) : 'السجل الإكلينيكي · لم تُختر جلسة'}
                </p>
                {session && (
                  <>
                    <CareStatus status={session.status} />
                    <p>
                      {mediumLabel(session.medium)} · الدفع: {paymentStatusLabel(session.payment_status)} · السعر: {session.price}
                    </p>
                  </>
                )}
              </div>
            </div>
            <button className="soft-button" onClick={() => navigate('/sessions')}>
              العودة إلى الجلسات
            </button>
          </header>
          {session && (
            <SessionEditor
              key={session.id}
              api={api}
              session={session}
              ready={ready}
              currentClient={client?.status === 'active'}
              careContext={normalizedCareContext}
              refresh={() => {
                sessions.reload()
                clients.reload()
                careContext.reload()
              }}
            />
          )}
          {client?.status === 'active' ? (
            <ClinicalEditor
              key={patientId}
              api={api}
              patientId={patientId}
              client={client}
              session={session}
              ready={ready}
              tab={tab}
              navigate={navigate}
              careContext={normalizedCareContext}
              refreshClients={clients.reload}
            />
          ) : (
            ready && (
              <>
                {session && (
                  <SessionPreparationCard api={api} session={session} timezone={timezone} />
                )}
                <section className="detail-card care-clinical-unavailable">
                  <h3>السجل الإكلينيكي غير متاح</h3>
                  <p>
                    {client?.status === 'past'
                      ? 'هذا عميل سابق. لا تُحمَّل التقييمات والواجبات الحالية؛ تبقى سجلات الجلسات السابقة متاحة. الإضافات الإكلينيكية الجديدة تتطلب إسناداً حالياً.'
                      : 'لم يُعثر على عميل مسند حالياً. البيانات والإضافات الإكلينيكية الحالية غير متاحة.'}
                  </p>
                </section>
              </>
            )
          )}
          {sessions.data?.status_log.length ? (
            <section className="detail-card clinical-pathway care-session-history">
              <h3>سجل حالات الجلسة</h3>
              {sessions.data.status_log.map((entry) => (
                <div key={entry.id}>
                  <span>
                    <strong>
                      {entry.from_status ? `من «${sessionStatusLabel(entry.from_status)}» إلى ` : ''}
                      «{sessionStatusLabel(entry.to_status)}»
                    </strong>
                    <small>
                      {formatTimestamp(entry.created_at, timezone) || formatCalendarDate(entry.created_at)} {entry.actor?.name ? `· ${entry.actor.name}` : ''}
                    </small>
                  </span>
                </div>
              ))}
            </section>
          ) : null}
        </div>
      )}
    </Workspace>
  )
}

type Decision =
  | 'cancel'
  | 'approve-cancel'
  | 'forfeit-cancel'
  | 'approve-reschedule'
  | 'reject-reschedule'
  | 'complete'
  | 'report'
  | null
function SessionEditor({
  api,
  session,
  ready,
  currentClient,
  careContext,
  refresh,
}: {
  api: ApiClient
  session: CareSession
  ready: boolean
  currentClient: boolean
  careContext: CareResource<CareContextRead>
  refresh: () => void
}) {
  const mutation = useCareMutation(api, refresh)
  const online = useCareOnline()
  const [decision, setDecision] = useState<Decision>(null)
  const [link, setLink] = useState(session.link || '')
  const [linkRejected, setLinkRejected] = useState(false)
  const [reportDraft, setReportDraft] = useState<string | null>(null)
  const savedReport = session.summary ?? ''
  const report = reportDraft ?? savedReport
  const [now, setNow] = useState(Date.now())
  const startsAt = careInstant(session)
  useEffect(() => {
    if (session.status !== 'confirmed' || startsAt === null || startsAt <= now) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(startsAt - Date.now(), 2_147_483_647))
    return () => window.clearTimeout(timer)
  }, [startsAt, session.status, now])
  const canEdit = ready && !mutation.disabled
  const open = session.status === 'pending' || session.status === 'confirmed'
  const canComplete =
    session.status === 'confirmed' &&
    !!session.attendance_confirmed_at &&
    (startsAt ?? Infinity) <= now
  const meeting = careMeetingUrl(session)
  const validLink = careMeetingLink(link.trim(), session.medium)
  const linkHint = session.medium === 'meet' ? 'استخدم رابط غوغل ميت لهذه الجلسة.'
    : session.medium === 'zoom' ? 'استخدم رابط زوم لهذه الجلسة.'
      : session.medium === 'whatsapp' ? 'استخدم رابط واتساب لهذه الجلسة.'
        : 'وسيلة الاجتماع لا تدعم هذا الرابط.'
  const linkError = !link.trim() ? '' : !safeExternalUrl(link.trim()) ? 'أدخل رابطاً صالحاً يبدأ بـ ‎https://‎.'
    : !validLink ? linkHint : linkRejected ? 'لم يُقبل رابط الاجتماع. تحقق من صحته ومن أنه يخص وسيلة هذه الجلسة.' : ''
  const timezone = api.getUser()?.timezone || 'UTC'
  const reschedule = session.reschedule
  const decisionCopy: Record<NonNullable<Decision>, string> = {
    cancel: 'إلغاء هذه الجلسة فوراً؟ يبقى السجل محفوظاً. لا يمكن التراجع عن هذا هنا.',
    'approve-cancel':
      'الموافقة على إلغاء المريض؟ يُلغي هذا الجلسة ويحرّر الرصيد المطبَّق.',
    'forfeit-cancel':
      'رفض الإلغاء مع الحسم؟ هذا يُلغي الجلسة أيضاً ويستهلك رصيد التجربة/الباقة المطبَّق. لا يبقي الموعد.',
    'approve-reschedule':
      'الموافقة على إعادة الجدولة المطلوبة؟ سيُتحقق من توفر الموعد الجديد، وسيحتاج المريض إلى تأكيد حضوره من جديد.',
    'reject-reschedule': 'رفض إعادة الجدولة المطلوبة؟ يبقى الموعد الأصلي.',
    complete:
      'إنهاء هذه الجلسة؟ التقرير مرئي للمريض. الإنهاء يتطلب أن يكون المريض قد أكّد حضوره للموعد الحالي.',
    report:
      session.status === 'confirmed'
        ? 'إرسال هذا التقرير المرئي للمريض وإنهاء الجلسة؟ هذا ليس حفظ مسودة.'
        : 'استبدال التقرير المرئي للمريض بمراجعة موثّقة جديدة؟',
  }
  async function decide() {
    if (!decision || !canEdit) return
    const path = `/sessions/${apiId(session.id)}`
    const action = decision
    let endpoint: string
    let body: unknown
    if (action === 'cancel') endpoint = '/cancel'
    else if (action === 'approve-cancel' || action === 'forfeit-cancel') {
      endpoint = '/cancel/decide'
      body = { approve: action === 'approve-cancel' }
    } else if (action === 'approve-reschedule' || action === 'reject-reschedule') {
      endpoint = '/reschedule/decide'
      body = { action: action === 'approve-reschedule' ? 'approve' : 'reject' }
    } else {
      endpoint = action === 'complete' ? '/complete' : '/report'
      body = { summary: report.trim() || null }
    }
    await mutation.run(path + endpoint, body, {
      onSuccess: () => {
        if (action === 'report' || action === 'complete') setReportDraft(null)
        setDecision(null)
      },
      success: 'تم تحديث الجلسة.',
    })
  }
  async function saveLink(event: FormEvent) {
    event.preventDefault()
    if (!canEdit || !validLink) return
    setLinkRejected(false)
    await mutation.run(
      `/sessions/${apiId(session.id)}/link`,
      { link: link.trim() },
      {
        success: 'تم حفظ رابط الاجتماع.',
        onFieldError: (fields) => {
          if (!fields.includes('link')) return false
          setLinkRejected(true)
          return true
        },
      },
    )
  }
  return (
    <section className="detail-card outcome-card care-session-actions">
      <h3>إجراءات الجلسة</h3>
      <div className="detail-actions">
        {session.status === 'pending' && (
          <button
            className="teal-button"
            disabled={!canEdit || session.payment_status === 'pending'}
            onClick={() =>
              void mutation.run(`/sessions/${apiId(session.id)}/confirm`, undefined, {
                success: 'تم تأكيد الجلسة.',
              })
            }
          >
            تأكيد الجلسة
          </button>
        )}
        {open && (
          <button className="soft-button" disabled={!canEdit} onClick={() => setDecision('cancel')}>
            إلغاء الجلسة
          </button>
        )}
        {meeting && online && ready ? (
          <a
            className="teal-button"
            href={meeting}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            الانضمام إلى الجلسة
          </a>
        ) : (
          <button className="teal-button" disabled>
            الانضمام إلى الجلسة
          </button>
        )}
        <button className="soft-button" disabled>
          اقتراح موعد جديد
        </button>
      </div>
      {!(meeting && online && ready) && (
        <p className="disabled-reason">
          {session.status !== 'confirmed'
            ? 'زر الانضمام يعمل للجلسات المؤكدة فقط.'
            : !meeting
              ? 'زر الانضمام متوقف لعدم وجود رابط اجتماع صالح. احفظ رابط الاجتماع أدناه ليعمل الزر.'
              : !online
                ? 'زر الانضمام متوقف لأنك غير متصل بالإنترنت. سيعمل عند عودة الاتصال.'
                : 'زر الانضمام متوقف حتى يكتمل تحميل بيانات الجلسة.'}
        </p>
      )}
      <p className="disabled-reason">
        اقتراح موعد جديد غير متاح للمعالج: المريض هو من يطلب إعادة الجدولة من تطبيقه، وعندها
        يظهر لك هنا خيار قبول الطلب أو رفضه.
      </p>
      {session.payment_status === 'pending' && session.status === 'pending' && (
        <p className="disabled-reason">
          زر تأكيد الجلسة متوقف لأن دفع المريض لم يُعتمد بعد. سيعمل الزر بعد اعتماد الدفع.
        </p>
      )}
      {open && (
        <form className="part2-form" onSubmit={(event) => void saveLink(event)}>
          <label>
            رابط الاجتماع
            <input
              type="url"
              maxLength={500}
              value={link}
              onChange={(event) => {
                setLink(event.target.value)
                setLinkRejected(false)
              }}
              aria-invalid={!!linkError}
              aria-describedby="session-link-feedback"
              required
            />
          </label>
          <p className="section-caption" id="session-link-feedback" aria-live="polite">
            {linkError || linkHint}
          </p>
          <button
            className="teal-button"
            disabled={!canEdit || !validLink}
            type="submit"
          >
            حفظ رابط الاجتماع
          </button>
          {!validLink && (
            <p className="disabled-reason">يعمل زر الحفظ بعد إدخال رابط اجتماع صالح.</p>
          )}
        </form>
      )}
      {session.cancellation?.pending && (
        <div className="clinical-flag">
          <h4>طلب إلغاء المريض</h4>
          <p>
            كلا الخيارين يلغي هذا الموعد. الفرق أن رفض الطلب يخصم الجلسة من رصيد المريض
            (التجربة أو الباقة)، أما الموافقة فتعيدها إلى رصيده.
          </p>
          <button
            className="soft-button"
            disabled={!canEdit}
            onClick={() => setDecision('approve-cancel')}
          >
            الموافقة على الإلغاء
          </button>
          <button
            className="soft-button"
            disabled={!canEdit}
            onClick={() => setDecision('forfeit-cancel')}
          >
            الإلغاء مع خصم الجلسة
          </button>
        </div>
      )}
      {reschedule && open && (
        <div className="clinical-flag">
          <h4>طلب إعادة جدولة المريض</h4>
          <p>
            {careDate(
              {
                starts_at: null,
                session_date: reschedule.date,
                session_time: reschedule.time,
                local: reschedule.local,
              },
              timezone,
            )}
          </p>
          <button
            className="soft-button"
            disabled={!canEdit}
            onClick={() => setDecision('approve-reschedule')}
          >
            قبول إعادة الجدولة
          </button>
          <button
            className="soft-button"
            disabled={!canEdit}
            onClick={() => setDecision('reject-reschedule')}
          >
            رفض إعادة الجدولة
          </button>
        </div>
      )}
      {(session.status === 'confirmed' || session.status === 'completed') && (
        <div className="part2-form">
          <label>
            تقرير الجلسة (يراه المريض)
            <textarea
              maxLength={5000}
              value={report}
              onChange={(event) => setReportDraft(event.target.value === savedReport ? null : event.target.value)}
            />
          </label>
          <p>
            هذا التقرير يراه المريض وليس ملاحظة خاصة بالمعالج. إرسال التقرير لجلسة مؤكدة ينهيها،
            ولا يمكن حفظه كمسودة.
          </p>
          {session.summary && (
            <div className="previous-note">
              <span>
                <strong>التقرير المحفوظ · المراجعة {session.report_revision ?? 0}</strong>
                <p>{session.summary}</p>
              </span>
            </div>
          )}
          {session.status === 'confirmed' && (
            <>
              <p>
                {session.attendance_confirmed_at
                  ? 'أكّد المريض حضوره.'
                  : 'بانتظار أن يؤكد المريض حضوره من تطبيقه (يظهر له الزر بعد بدء موعد الجلسة). لا يمكن إنهاء الجلسة قبل ذلك.'}
              </p>
              <button
                className="soft-button"
                onClick={() => {
                  setNow(Date.now())
                  refresh()
                }}
                disabled={mutation.busy}
              >
                تحديث حالة الجلسة
              </button>
              <button
                className="teal-button"
                disabled={!canEdit || !canComplete}
                onClick={() => setDecision('complete')}
              >
                إنهاء الجلسة
              </button>
              {!canComplete && (
                <p className="disabled-reason">
                  {!session.attendance_confirmed_at
                    ? 'زر إنهاء الجلسة وزر إرسال التقرير متوقفان حتى يؤكد المريض حضوره من تطبيقه. بعد تأكيده اضغط «تحديث حالة الجلسة».'
                    : 'زر إنهاء الجلسة وزر إرسال التقرير متوقفان حتى يبدأ موعد الجلسة.'}
                </p>
              )}
            </>
          )}
          <button
            className="teal-button"
            disabled={
              !canEdit ||
              report.trim().length < 10 ||
              (session.status === 'confirmed' && !canComplete)
            }
            onClick={() => setDecision('report')}
          >
            {session.status === 'completed'
              ? 'تحديث التقرير المرئي للمريض'
              : 'إرسال التقرير وإنهاء الجلسة'}
          </button>
          {report.trim().length < 10 && (
            <p className="disabled-reason">
              {session.status === 'completed'
                ? 'يعمل زر تحديث التقرير بعد كتابة تقرير من 10 أحرف على الأقل.'
                : 'يعمل زر إرسال التقرير بعد كتابة تقرير من 10 أحرف على الأقل.'}
            </p>
          )}
        </div>
      )}
      <MutationStatus mutation={mutation} refreshed={ready} />
      {session.status === 'completed' && currentClient && (
        <RecommendationEditor
          key={session.id}
          api={api}
          session={session}
          ready={ready}
          careContext={careContext}
          refresh={refresh}
        />
      )}
      {decision && (
        <Modal
          title="تأكيد تغيير الجلسة"
          className="part2-modal"
          onClose={() => {
            if (!mutation.busy) setDecision(null)
          }}
        >
          <p>{decisionCopy[decision]}</p>
          {(decision === 'report' || decision === 'complete') && (
            <p>{report.trim() || 'لن يُضمَّن نص تقرير.'}</p>
          )}
          <MutationStatus mutation={mutation} refreshed={ready} />
          <footer className="form-footer">
            <button
              className="soft-button"
              disabled={mutation.busy}
              onClick={() => setDecision(null)}
            >
              متابعة التعديل
            </button>
            <button className="teal-button" disabled={!canEdit} onClick={() => void decide()}>
              تأكيد
            </button>
          </footer>
        </Modal>
      )}
    </section>
  )
}

function RecommendationDetails({ recommendation }: { recommendation: CareRecommendation }) {
  const selectedAlternative =
    recommendation.selected_package && recommendation.selected_package.id !== recommendation.package?.id
  return (
    <div className="previous-note care-recommendation-summary">
      <span>
        <strong>
          <RecommendationStatusText recommendation={recommendation} />
          {recommendation.revision != null && ` · المراجعة ${recommendation.revision}`}
        </strong>
        {recommendation.note && <p>{recommendation.note}</p>}
        {recommendation.program && <p>البرنامج: {recommendation.program.name}</p>}
        {recommendation.package && <p>الباقة المرشحة: {packageLabel(recommendation.package)}</p>}
        {recommendation.selected_package && (
          <p>
            {selectedAlternative ? 'الباقة البديلة التي اختارها المريض: ' : 'الباقة التي اختارها المريض: '}
            {packageLabel(recommendation.selected_package)}
          </p>
        )}
        {recommendation.decision_reason && <p>سبب قرار المريض: {recommendation.decision_reason}</p>}
      </span>
    </div>
  )
}

function NeedsNewRecommendation() {
  return (
    <div className="clinical-flag">
      <p>
        رفض المريض الباقة المرشحة ولا توجد باقة بديلة متاحة له. يلزم إصدار توصية جديدة من نموذج
        التشخيص والباقة في الجلسة المكتملة.
      </p>
    </div>
  )
}

function RecommendationEditor({
  api,
  session,
  ready,
  careContext,
  refresh,
}: {
  api: ApiClient
  session: CareSession
  ready: boolean
  careContext: CareResource<CareContextRead>
  refresh: () => void
}) {
  const context = careContext.data
  const current = context?.recommendation ?? null
  const diagnosisCategory = entityCategory(context?.diagnosis)
  const fixedCategoryId = diagnosisCategory?.id ?? null
  const [editing, setEditing] = useState(false)
  const [categoryId, setCategoryId] = useState('')
  const [categoryChoices, setCategoryChoices] = useState<TherapeuticCategory[]>([])
  const [packageId, setPackageId] = useState('')
  const [severityText, setSeverityText] = useState('')
  const [diagnosisNote, setDiagnosisNote] = useState('')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState('')
  const activeCategoryId = fixedCategoryId ?? categoryId
  const safeCategoryId = validId(activeCategoryId)
  const optionsPath = !editing
    ? null
    : safeCategoryId
      ? `/therapists/package-options?therapeutic_category_id=${safeCategoryId}`
      : '/therapists/package-options'
  const packageOptions = useCareResource<PackageOptionsRead>(api, optionsPath)
  const mutation = useCareMutation(api, () => {
    careContext.reload()
    refresh()
  })

  useEffect(() => {
    if (!diagnosisCategory) return
    setCategoryChoices((current) =>
      current.some((item) => item.id === diagnosisCategory.id)
        ? current
        : [...current, diagnosisCategory],
    )
  }, [diagnosisCategory])

  useEffect(() => {
    if (!packageOptions.data) return
    const nestedCategories = Array.isArray(packageOptions.data.data)
      ? []
      : (packageOptions.data.data?.categories ?? [])
    const discovered = [
      ...(packageOptions.data.categories ?? []),
      ...nestedCategories,
      ...resolvePackageOptions(packageOptions.data)
        .map((option) => option.category)
        .filter((item): item is TherapeuticCategory => !!item),
    ]
    if (!discovered.length) return
    setCategoryChoices((current) => {
      const merged = [...current]
      let changed = false
      for (const item of discovered) {
        if (!merged.some((existing) => existing.id === item.id)) {
          merged.push(item)
          changed = true
        }
      }
      return changed ? merged : current
    })
  }, [packageOptions.data])

  const contextReady = !!context && !careContext.loading && !careContext.error
  const needsNew = current?.needs_new_recommendation === true
  const eligible = session.status === 'completed' && (session.is_initial || needsNew)
  const canCompose = ready && contextReady && eligible && !mutation.disabled
  const categoryOptions = fixedCategoryId && diagnosisCategory ? [diagnosisCategory] : categoryChoices
  const selectedCategory = categoryOptions.find((category) => category.id === safeCategoryId) ?? null
  const resolvedOptions = resolvePackageOptions(packageOptions.data).map((option) =>
    safeCategoryId && !option.categoryId
      ? { ...option, categoryId: safeCategoryId, category: option.category ?? selectedCategory }
      : option,
  )
  const selectableOptions = safeCategoryId
    ? resolvedOptions.filter((option) => option.categoryId === safeCategoryId)
    : []
  const chosenPackage = selectableOptions.find((option) => option.id === packageId) ?? null

  function startEditing() {
    setSeverityText(context?.diagnosis?.severity_text ?? '')
    setDiagnosisNote(context?.diagnosis?.note ?? '')
    setNote(current?.note ?? '')
    setCategoryId(fixedCategoryId ?? '')
    setPackageId(needsNew ? '' : (current?.package?.id ?? ''))
    setFormError('')
    setEditing(true)
  }

  function changeCategory(value: string) {
    setCategoryId(value)
    setPackageId('')
    setFormError('')
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!canCompose || !safeCategoryId) return
    const selectedPackage = selectableOptions.find((option) => option.id === packageId)
    if (!selectedPackage) {
      setFormError('اختر باقة منشورة من نفس فئة التشخيص قبل الحفظ.')
      return
    }
    if (selectedPackage.categoryId !== safeCategoryId) {
      setFormError('لا يمكن اختيار باقة من فئة علاجية مختلفة.')
      return
    }
    setFormError('')
    await mutation.run(
      `/sessions/${apiId(session.id)}/recommendation`,
      {
        diagnosis: {
          therapeutic_category_id: safeCategoryId,
          severity_text: severityText.trim() || null,
          note: diagnosisNote.trim() || null,
        },
        package_id: selectedPackage.id,
        note: note.trim() || null,
      },
      {
        method: 'POST',
        success: 'تم حفظ توصية البرنامج والباقة.',
        onSuccess: () => setEditing(false),
      },
    )
  }

  return (
    <div className="outcome-card care-recommendation-editor">
      <h3>توصية ما بعد الجلسة الأولى</h3>
      <p>
        الترشيح العلاجي يربط التشخيص بباقة منشورة من نفس الفئة العلاجية والبرنامج.
      </p>
      <ResourceStatus resource={careContext} label="بيانات خطة المريض" />
      {contextReady && (
        <>
          {context.diagnosis ? (
            <div className="previous-note">
              <span>
                <strong>
                  التشخيص: {entityCategory(context.diagnosis)?.name_ar || 'الفئة غير متاحة'}
                </strong>
                <p>
                  الشدة: {context.diagnosis.severity_text || 'غير مسجل'} ·{' '}
                  {formatTimestamp(context.diagnosis.created_at, api.getUser()?.timezone || 'UTC') ||
                    'التاريخ غير متاح'}
                </p>
              </span>
            </div>
          ) : (
            <p>لا يوجد تشخيص بعد؛ سيُسجَّل أول تشخيص مع هذه التوصية.</p>
          )}
          {current ? (
            <RecommendationDetails recommendation={current} />
          ) : (
            <p>لا توجد توصية حالية.</p>
          )}
          {needsNew && <NeedsNewRecommendation />}
          {!eligible && (
            <p>إنشاء أو استبدال التوصية العلاجية متاح بعد الجلسة الأولى المكتملة فقط.</p>
          )}
          {eligible && (
            <button
              className="soft-button"
              disabled={!canCompose || editing}
              onClick={startEditing}
            >
              {needsNew
                ? 'إصدار توصية جديدة'
                : current
                  ? 'تعديل التوصية'
                  : 'إنشاء توصية'}
            </button>
          )}
          {eligible && editing && (
            <p className="disabled-reason">نموذج التوصية مفتوح أدناه؛ احفظه لإتمام التوصية.</p>
          )}
          {eligible && !editing && !ready && (
            <p className="disabled-reason">يعمل زر التوصية بعد اكتمال تحميل بيانات الجلسة.</p>
          )}
        </>
      )}
      {editing && (
        <form className="part2-form" onSubmit={(event) => void save(event)}>
          <ResourceStatus resource={packageOptions} label="الباقات المتاحة" />
          {!fixedCategoryId && (
            <label>
              الفئة العلاجية للتشخيص
              <select
                aria-label="الفئة العلاجية للتشخيص"
                required
                value={categoryId}
                onChange={(event) => changeCategory(event.target.value)}
              >
                <option value="">اختر الفئة العلاجية</option>
                {categoryOptions.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name_ar}
                  </option>
                ))}
              </select>
            </label>
          )}
          {fixedCategoryId && diagnosisCategory && (
            <p>
              الفئة العلاجية للتشخيص: {diagnosisCategory.name_ar}
            </p>
          )}
          {!fixedCategoryId &&
            !packageOptions.loading &&
            !packageOptions.error &&
            categoryChoices.length === 0 && (
              <p role="alert">
                لا توجد باقات منشورة مرتبطة ببرنامج وفئة علاجية، فلا يمكن إنشاء توصية. اطلب من الإدارة نشر باقة لبرنامج من لوحة الإدارة (باقات الاشتراك) ثم حدّث الصفحة.
              </p>
            )}
          <label>
            شدة الحالة
            <input
              aria-label="شدة الحالة"
              maxLength={120}
              value={severityText}
              onChange={(event) => setSeverityText(event.target.value)}
            />
          </label>
          <label>
            ملاحظة التشخيص
            <textarea
              aria-label="ملاحظة التشخيص"
              maxLength={1000}
              value={diagnosisNote}
              onChange={(event) => setDiagnosisNote(event.target.value)}
            />
          </label>
          <label>
            الباقة
            <select
              aria-label="الباقة"
              required
              disabled={!safeCategoryId || packageOptions.loading || !!packageOptions.error}
              value={packageId}
              onChange={(event) => setPackageId(event.target.value)}
            >
              <option value="">
                {safeCategoryId ? 'اختر باقة من نفس الفئة' : 'اختر الفئة أولاً'}
              </option>
              {selectableOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.program_name} — {packageLabel(option)}
                </option>
              ))}
            </select>
          </label>
          {chosenPackage && (
            <p>
              المدة: {chosenPackage.duration_days} يوماً · السعر: {chosenPackage.price}
              {chosenPackage.number_of_sessions === 0
                ? ' · برنامج فقط: بلا رصيد جلسات'
                : ''}
            </p>
          )}
          {safeCategoryId &&
            !packageOptions.loading &&
            !packageOptions.error &&
            packageOptions.data &&
            selectableOptions.length === 0 && (
              <p role="alert">لا توجد باقات منشورة لهذه الفئة. اطلب من الإدارة نشر باقة لها.</p>
            )}
          <label>
            ملاحظة التوصية
            <textarea
              aria-label="ملاحظة التوصية"
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {formError && <p role="alert">{formError}</p>}
          <button
            className="teal-button"
            disabled={
              !canCompose ||
              !safeCategoryId ||
              !packageId ||
              packageOptions.loading ||
              !!packageOptions.error
            }
          >
            حفظ التوصية
          </button>
          {(!safeCategoryId || !packageId) && !packageOptions.loading && !packageOptions.error && (
            <p className="disabled-reason">
              {!safeCategoryId
                ? categoryChoices.length === 0
                  ? 'زر الحفظ وقائمة الباقات متوقفان لأن الإدارة لم تنشر بعد باقة مرتبطة ببرنامج وفئة علاجية. بعد نشرها حدّث الصفحة.'
                  : 'اختر الفئة العلاجية أولاً لتظهر الباقات، ثم اختر باقة ليعمل زر الحفظ.'
                : selectableOptions.length === 0
                  ? 'زر الحفظ متوقف لعدم وجود باقة منشورة لهذه الفئة. بعد أن تنشر الإدارة باقة حدّث الصفحة.'
                  : 'اختر باقة ليعمل زر الحفظ.'}
            </p>
          )}
          {packageOptions.loading && (
            <p className="disabled-reason">زر الحفظ وقائمة الباقات متوقفان حتى يكتمل تحميل الباقات.</p>
          )}
          {!!packageOptions.error && (
            <p className="disabled-reason">
              زر الحفظ وقائمة الباقات متوقفان لتعذّر تحميل الباقات. اضغط «إعادة تحميل الباقات المتاحة» أعلاه.
            </p>
          )}
        </form>
      )}
      <MutationStatus mutation={mutation} refreshed={contextReady} />
    </div>
  )
}

function CareContextPanel({
  resource,
  timezone,
}: {
  resource: CareResource<CareContextRead>
  timezone: string
}) {
  const context = resource.data
  const diagnosisCategory = entityCategory(context?.diagnosis)
  const enrollment = context?.enrollment
  const subscription = context?.subscription
  const progress = context?.progress
  const completedModules = progress?.completed_modules ?? progress?.required_completed
  const totalModules = progress?.total_modules ?? progress?.required_total
  const progressPercent = progress?.percent ?? progress?.completion_percentage
  return (
    <section className="detail-card care-context-card">
      <h3>سياق الرعاية والبرنامج</h3>
      <p className="section-caption">
        ملخص التشخيص والتوصية والبرنامج والاشتراك والتقدم؛ ليس بديلاً عن السجل التفصيلي.
      </p>
      <ResourceStatus resource={resource} label="بيانات خطة المريض" />
      {context && !resource.error && (
        <>
          <h4>التشخيص والتوصية</h4>
          {context.diagnosis ? (
            <p>
              {diagnosisCategory?.name_ar || 'الفئة غير متاحة'} · الشدة:{' '}
              {context.diagnosis.severity_text || 'غير مسجل'} ·{' '}
              {formatTimestamp(context.diagnosis.created_at, timezone) || 'التاريخ غير متاح'}
            </p>
          ) : (
            <p>لا يوجد تشخيص بعد.</p>
          )}
          {context.recommendation ? (
            <RecommendationDetails recommendation={context.recommendation} />
          ) : (
            <p>لا توجد توصية حالية.</p>
          )}
          {context.recommendation?.needs_new_recommendation === true && <NeedsNewRecommendation />}
          <h4>الباقة والبرنامج والاشتراك</h4>
          {enrollment ? (
            <dl>
              <div>
                <dt>البرنامج</dt>
                <dd>{enrollment.program?.name || enrollment.program_name || 'غير متاح'}</dd>
              </div>
              <div>
                <dt>الباقة</dt>
                <dd>
                  {enrollment.package
                    ? packageLabel(enrollment.package)
                    : enrollment.package_name || 'غير متاح'}
                </dd>
              </div>
              <div>
                <dt>التسجيل</dt>
                <dd>{arabicLabel(enrollment.status, enrollmentLabels, 'غير معروف')}</dd>
              </div>
              <div>
                <dt>الجلسات</dt>
                <dd>
                  المستخدمة: {enrollment.sessions_used ?? 'غير متاح'} من أصل{' '}
                  {enrollment.sessions_total ?? 'غير متاح'} · المتبقية:{' '}
                  {enrollment.sessions_remaining ?? 'غير متاح'}
                </dd>
              </div>
              <div>
                <dt>نسبة الإكمال</dt>
                <dd>
                  {arabicLabel(enrollment.status, enrollmentLabels, 'غير معروف')}
                  {enrollment.completed_at
                    ? ` · ${formatTimestamp(enrollment.completed_at, timezone) || 'التاريخ غير متاح'}`
                    : ''}
                </dd>
              </div>
            </dl>
          ) : (
            <p>لا يوجد تسجيل نشط أو مكتمل في برنامج حالياً.</p>
          )}
          {subscription ? (
            <p>
              الاشتراك: {arabicLabel(subscription.verification_status, verificationLabels, 'غير متاح')} · من{' '}
              {formatCalendarDate(subscription.start_date) || 'تاريخ بدء غير متاح'} إلى{' '}
              {formatCalendarDate(subscription.end_date) || 'تاريخ انتهاء غير متاح'}
            </p>
          ) : (
            <p>لا يوجد اشتراك حالياً.</p>
          )}
          <h4>ملخص التقدم</h4>
          {progress ? (
            <p>
              {arabicLabel(progress.status, enrollmentLabels, 'التقدم')} · الوحدات المكتملة: {completedModules ?? 'غير متاح'}
              {totalModules != null ? ` من أصل ${totalModules}` : ''}
              {progressPercent != null ? ` · ${progressPercent}%` : ''}
            </p>
          ) : (
            <p>لا توجد بيانات تقدم حالياً.</p>
          )}
        </>
      )}
    </section>
  )
}

function SessionPreparationCard({
  api,
  session,
  timezone,
}: {
  api: ApiClient
  session: CareSession
  timezone: string
}) {
  const preparation = useCareResource<SessionPreparationRead>(
    api,
    `/sessions/${apiId(session.id)}/preparation`,
  )
  const loaded = !!preparation.data && !preparation.loading && !preparation.error
  const saved = preparation.data?.preparation ?? null
  const answers = saved?.answers ?? []
  return (
    <section className="detail-card notes-card care-session-preparation">
      <h3>تحضير المريض للجلسة</h3>
      <p className="section-caption">إجابات يكتبها المريض قبل الجلسة؛ للقراءة فقط.</p>
      <ActivityStatus resource={preparation} label="تحضير الجلسة" />
      {answers.map((item, index) => (
        <div key={index} className="previous-note">
          <span>
            <strong>{item.question}</strong>
            <p>{item.answer || 'لا يوجد رد'}</p>
          </span>
        </div>
      ))}
      {saved && answers.length > 0 && (
        <small>
          آخر تحديث: {formatTimestamp(saved.updated_at, timezone) || 'التاريخ غير متاح'}
        </small>
      )}
      {loaded && !answers.length && <p>لم يرسل المريض تحضيراً لهذه الجلسة.</p>}
    </section>
  )
}

const worksheetLabels: Record<string, string[]> = {
  thought_record: ['الموقف', 'الفكرة التلقائية', 'الدليل المعاكس', 'إعادة الصياغة'],
  weekly_goal: [
    'النشاط الذي أريد القيام به',
    'اليوم والوقت',
    'المكان',
    'ما الذي يساعدني على الالتزام؟',
  ],
  daily_activity: ['النشاط', 'متى وأين؟', 'كيف شعرت بعد النشاط؟'],
}
const worksheetCompletion: Record<string, string> = { yes: 'نعم', partial: 'جزئيًا', no: 'لا' }

// Labelled fields of a worksheet.v1 payload; null means "show the notes text instead".
function worksheetFields(payload: unknown): { label: string; value: string }[] | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const sheet = payload as Record<string, unknown>
  const labels = typeof sheet.kind === 'string' ? worksheetLabels[sheet.kind] : undefined
  const answers = sheet.answers
  if (
    sheet.schema !== 'worksheet.v1' ||
    !labels ||
    !Array.isArray(answers) ||
    !answers.length ||
    answers.length > labels.length ||
    answers.some((answer) => typeof answer !== 'string')
  )
    return null
  const fields = (answers as string[]).map((answer, index) => ({
    label: labels[index],
    value: answer.trim() || 'لا يوجد رد',
  }))
  const scales: [string, unknown][] = [
    ['الاستعداد قبل النشاط', sheet.willingness_before],
    ['المزاج قبل', sheet.mood_before],
    ['المزاج بعد', sheet.mood_after],
  ]
  for (const [label, score] of scales)
    if (typeof score === 'number' && Number.isInteger(score) && score >= 1 && score <= 5)
      fields.push({ label, value: `${score} / 5` })
  const completion =
    typeof sheet.completion === 'string' ? worksheetCompletion[sheet.completion] : undefined
  if (completion) fields.push({ label: 'الإتمام', value: completion })
  return fields
}

function durationLabel(seconds: number | null) {
  if (seconds == null) return 'المدة غير مسجلة'
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return minutes ? `${minutes} د${rest ? ` ${rest} ث` : ''}` : `${rest} ث`
}

// The patient app's five faces are stored as these server scores.
const moodFeelings: Record<number, string> = { 1: 'غاضب', 3: 'مكتئب', 5: 'حزين', 7: 'مرتاح', 10: 'سعيد' }

function MoodText({ score }: { score: number }) {
  const feeling = moodFeelings[score]
  return (
    <>
      {feeling && `${feeling} · `}
      <bdi dir="ltr">{`${score} / 10`}</bdi>
    </>
  )
}

function MoodSparkline({ entries }: { entries: MoodEntry[] }) {
  if (entries.length < 2) return null
  const step = 100 / (entries.length - 1)
  // Mood scores are 1..10 on the server.
  const points = entries
    .map((item, index) => {
      const score = Math.min(10, Math.max(1, item.score))
      return `${(index * step).toFixed(2)},${(22 - ((score - 1) / 9) * 20).toFixed(2)}`
    })
    .join(' ')
  return (
    <svg
      className="care-mood-sparkline"
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      role="img"
      aria-label={`منحنى المزاج لآخر ${entries.length} تسجيلات`}
    >
      <polyline points={points} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function PatientActivity({
  api,
  base,
  latestMood,
  timezone,
}: {
  api: ApiClient
  base: string
  latestMood: MoodEntry | null
  timezone: string
}) {
  const mood = useCareResource<ListRead<MoodEntry>>(api, `${base}/mood?days=30`)
  const exercises = useCareResource<ExerciseCompletion[]>(
    api,
    `${base}/exercises?per_page=100`,
    'pages',
  )
  const moodLoaded = mood.data != null && !mood.loading && !mood.error
  const exercisesLoaded = exercises.data != null && !exercises.loading && !exercises.error
  const moodRows = listRows(mood.data)
  const exerciseRows = exercises.data ?? []
  return (
    <>
      <section className="detail-card notes-card care-mood-history">
        <h3>سجل المزاج</h3>
        <p className="section-caption">تسجيلات المريض خلال آخر 30 يوماً، على مقياس من 1 إلى 10.</p>
        {latestMood && (
          <p>
            آخر مزاج مسجل: <MoodText score={latestMood.score} /> ·{' '}
            {formatCalendarDate(latestMood.log_date) ||
              formatTimestamp(latestMood.created_at, timezone) ||
              'التاريخ غير متاح'}
          </p>
        )}
        <ActivityStatus resource={mood} label="سجل المزاج" />
        <MoodSparkline entries={moodRows} />
        {[...moodRows].reverse().map((item, index) => (
          <div key={`${item.created_at ?? item.log_date}-${index}`} className="previous-note">
            <span>
              <strong>
                <MoodText score={item.score} />
              </strong>
              <small dir="rtl">
                {formatCalendarDate(item.log_date) ||
                  formatTimestamp(item.created_at, timezone) ||
                  'التاريخ غير متاح'}
              </small>
              {item.note && <p>{item.note}</p>}
            </span>
          </div>
        ))}
        {moodLoaded && !moodRows.length && <p>لم يسجل المريض مزاجه خلال آخر 30 يوماً.</p>}
      </section>
      <section className="detail-card notes-card care-exercise-history">
        <h3>التمارين المستقلة المنجزة</h3>
        <p className="section-caption">
          تمارين أنجزها المريض خارج وحدات البرنامج (تنفس، تأمل، أوراق عمل)؛ للقراءة فقط.
        </p>
        <ActivityStatus resource={exercises} label="سجل التمارين" />
        {exerciseRows.map((item) => (
          <div key={item.id} className="previous-note">
            <span>
              <strong>{item.title || 'تمرين'}</strong>
              <small>
                {formatTimestamp(item.completed_at, timezone) || 'التاريخ غير متاح'} ·{' '}
                {durationLabel(item.duration_seconds)}
              </small>
              {worksheetFields(item.payload)?.map((field) => (
                <p key={field.label}>
                  <b>{field.label}:</b> {field.value}
                </p>
              )) ?? (item.notes && <p>{item.notes}</p>)}
            </span>
          </div>
        ))}
        {exercisesLoaded && !exerciseRows.length && <p>لم ينجز المريض تمارين مستقلة بعد.</p>}
      </section>
    </>
  )
}

function ClinicalEditor({
  api,
  patientId,
  client,
  session,
  ready,
  tab,
  navigate,
  careContext,
  refreshClients,
}: {
  api: ApiClient
  patientId: string
  client: CareClient
  session?: CareSession
  ready: boolean
  tab: string
  navigate: (path: string) => void
  careContext: CareResource<CareContextRead>
  refreshClients: () => void
}) {
  const base = `/therapists/clients/${apiId(patientId)}`
  const timezone = api.getUser()?.timezone || 'UTC'
  const record = useCareResource<ClientRead>(api, base)
  const notes = useCareResource<NotesRead>(api, `${base}/notes`)
  const modules = useCareResource<ModulesRead>(api, `${base}/modules`)
  const assigned = useCareResource<CareContent[]>(
    api,
    `/therapists/content?patient_id=${apiId(patientId)}&per_page=100`,
    'content',
  )
  const [note, setNote] = useState('')
  const [homework, setHomework] = useState(false)
  const refresh = () => {
    record.reload()
    notes.reload()
    modules.reload()
    assigned.reload()
    refreshClients()
  }
  const mutation = useCareMutation(api, refresh)
  const identityMatches = !record.data || record.data.client.id === patientId
  const clinicalReady =
    ready && identityMatches && !!record.data && !record.loading && !record.error
  const canWrite = clinicalReady && !mutation.disabled
  const notesReady = !!notes.data && !notes.loading && !notes.error
  const modulesReady =
    !!modules.data && !modules.loading && !modules.error && modules.data.patient_id === patientId
  const assignedReady = !!assigned.data && !assigned.loading && !assigned.error
  async function addNote(event: FormEvent) {
    event.preventDefault()
    if (!canWrite || !notesReady || note.trim().length < 3) return
    // An optional session is always the canonical session for this same patient.
    const body = session
      ? { body: note.trim(), session_id: apiId(session.id) }
      : { body: note.trim() }
    await mutation.run(`${base}/notes`, body, {
      onSuccess: () => setNote(''),
      success: 'تمت إضافة ملاحظتك الخاصة.',
    })
  }
  return (
    <div className="detail-grid">
      <aside className="detail-overview">
        <section className="detail-card overview-card">
          <h3>نظرة عامة على العميل</h3>
          <ResourceStatus resource={record} label="السجل الإكلينيكي" />
          {!identityMatches && <p role="alert">السجل الإكلينيكي لا يطابق هذا المريض.</p>}
          {record.data && identityMatches && (
            <>
              <dl>
                <div>
                  <dt>العمر</dt>
                  <dd>{record.data.client.age}</dd>
                </div>
                <div>
                  <dt>اللغة</dt>
                  <dd>{arabicLabel(record.data.client.language, languageLabels, 'غير محددة')}</dd>
                </div>
                <div>
                  <dt>الجنس</dt>
                  <dd>{arabicLabel(record.data.client.gender, genderLabels, 'غير محدد')}</dd>
                </div>
                <div>
                  <dt>الجلسات المكتملة</dt>
                  <dd>{client.completed_sessions_count}</dd>
                </div>
                <div>
                  <dt>درجة التقييم</dt>
                  <dd>{record.data.clinical.assessment_score}</dd>
                </div>
                <div>
                  <dt>علامة السلامة</dt>
                  <dd>
                    {record.data.clinical.safety_flag ? 'توجد علامة خطر' : 'بدون علامة'} (للقراءة فقط)
                  </dd>
                </div>
                <div>
                  <dt>الالتزام</dt>
                  <dd>{arabicLabel(record.data.clinical.compliance_level, complianceLabels, 'غير متاح')}</dd>
                </div>
              </dl>
              {record.data.clinical.latest_assessment && (
                <p>
                  آخر تقييم: {arabicLabel(record.data.clinical.latest_assessment.type, assessmentLabels, 'تقييم')} · الدرجة{' '}
                  {record.data.clinical.latest_assessment.score} ·{' '}
                  {formatTimestamp(record.data.clinical.latest_assessment.completed_at, timezone) || 'التاريخ غير متاح'}
                </p>
              )}
            </>
          )}
        </section>
        <section className="detail-card checklist-card">
          <h3>مسارات غير متاحة</h3>
          <p>
            اقتراحات التركيز الآلية، وتتبع المراجعة، والتحديث التلقائي للجلسة القادمة غير متاحة
            حالياً.
          </p>
          <button className="soft-button" disabled>
            إبلاغ المشرف الإكلينيكي
          </button>
          <p className="disabled-reason">
            الإبلاغ اليدوي غير متاح من هذه الصفحة؛ حالات الخطر تصل إلى المشرف الإكلينيكي تلقائياً
            وتظهر لك في صفحة «حالات الخطر».
          </p>
        </section>
      </aside>
      <div className="detail-content">
        {session && <SessionPreparationCard api={api} session={session} timezone={timezone} />}
        <CareContextPanel resource={careContext} timezone={timezone} />
        <PatientActivity
          api={api}
          base={base}
          latestMood={careContext.data?.mood_summary ?? null}
          timezone={timezone}
        />
        <section className="detail-card notes-card">
          <h3>{tab === 'before' ? 'الملاحظات السابقة' : 'ملاحظة جديدة'}</h3>
          <p className="section-caption">
            ملاحظاتك الخاصة لا يراها المريض، وهي منفصلة عن تقارير الجلسات التي يراها. لا يمكن
            تعديل الملاحظة أو حذفها بعد إضافتها.
          </p>
          <ResourceStatus resource={notes} label="الملاحظات" />
          {tab === 'record' && (
            <form className="part2-form" onSubmit={(event) => void addNote(event)}>
              <label>
                ملاحظة جديدة
                <textarea
                  aria-label="ملاحظة جديدة"
                  value={note}
                  minLength={3}
                  maxLength={5000}
                  required
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
              <button
                className="teal-button"
                disabled={!canWrite || !notesReady || note.trim().length < 3}
              >
                إضافة الملاحظة
              </button>
              {note.trim().length < 3 && (
                <p className="disabled-reason">يعمل زر الإضافة بعد كتابة ملاحظة من 3 أحرف على الأقل.</p>
              )}
            </form>
          )}
          {notes.data?.notes.map((item) => (
            <div key={item.id} className="previous-note">
              <span>
                <small>
                  {formatTimestamp(item.created_at, timezone) || 'التاريخ غير متاح'}
                  {item.session_id ? ' · ملاحظة جلسة' : ' · ملاحظة عامة عن المريض'}
                </small>
                <p>{item.body}</p>
              </span>
            </div>
          ))}
          {notesReady && !notes.data?.notes.length && <p>لا توجد ملاحظات سابقة.</p>}
          {!!notes.data?.session_reports.length && (
            <>
              <h4>تقارير الجلسات المرئية للمريض</h4>
              {notes.data.session_reports.map((item) => (
                <div key={item.session_id} className="previous-note">
                  <span>
                    <small>{formatCalendarDate(item.session_date) || 'التاريخ غير متاح'}</small>
                    <p>{item.summary}</p>
                  </span>
                </div>
              ))}
            </>
          )}
        </section>
        <section className="detail-card homework-card">
          <h3>الواجبات والتمارين</h3>
          <p className="section-caption">
            إكمال وحدات البرنامج وتسليم الواجبات يقوم بهما المريض فقط. يمكنك هنا إخفاء وحدة أو
            إظهارها للمريض، لا إسنادها أو إكمالها عنه.
          </p>
          <ResourceStatus resource={modules} label="وحدات البرنامج" />
          {modules.data?.patient_id === patientId &&
            modules.data.programs.map((program) => (
              <div key={program.id}>
                <h4>{program.name}</h4>
                {program.modules.map((module) => (
                  <article className="assigned-homework" key={module.id}>
                    <strong>{module.title}</strong>
                    <label className="homework-check care-module-status">
                      <input
                        type="checkbox"
                        checked={module.status === 'completed'}
                        disabled
                        readOnly
                      />
                      <span aria-hidden="true">{module.status === 'completed' ? '✓' : ''}</span>
                      <strong>{module.status === 'completed' ? 'مكتملة' : 'لم تكتمل بعد'}</strong>
                    </label>
                    <small>
                      {module.is_hidden
                        ? 'مخفية عن المريض'
                        : module.locked
                          ? `مقفلة: ${arabicLabel(module.lock_reason, { previous_module_incomplete: 'تُفتح بعد إكمال الوحدة السابقة', subscription_required: 'تتطلب اشتراكاً فعّالاً', hidden_by_therapist: 'مخفية عن المريض' }, 'غير متاحة للمريض حالياً')}`
                          : 'متاحة للمريض'}
                    </small>
                    {module.homework_prompt && <p>{module.homework_prompt}</p>}
                    {module.homework_prompt && !module.homework && (
                      <small>لم يسلّم المريض إجابة هذا الواجب بعد.</small>
                    )}
                    {module.homework && (
                      <div>
                        <strong>الواجبات المسلَّمة</strong>
                        {Object.entries(module.homework).map(([key, value]) => (
                          <p key={key}>
                            {/[A-Za-z]/.test(key) ? 'الإجابة' : key}: {value || 'لا يوجد رد'}
                          </p>
                        ))}
                        <small>
                          {formatTimestamp(module.homework_submitted_at, timezone) || 'تاريخ التسليم غير متاح'}
                        </small>
                      </div>
                    )}
                    <button
                      className="soft-button"
                      disabled={
                        !canWrite ||
                        !modulesReady ||
                        (!module.is_hidden &&
                          (!module.is_hideable || module.status === 'completed'))
                      }
                      onClick={() =>
                        void mutation.run(`${base}/modules/${apiId(module.id)}/hide`, undefined, {
                          method: module.is_hidden ? 'DELETE' : 'POST',
                          success: module.is_hidden
                            ? 'استُعيدت رؤية الوحدة.'
                            : 'تم إخفاء الوحدة عن المريض.',
                        })
                      }
                    >
                      {module.is_hidden ? 'إظهار الوحدة' : 'إخفاء الوحدة'}
                    </button>
                    {!module.is_hidden && (!module.is_hideable || module.status === 'completed') && (
                      <p className="disabled-reason">
                        {module.status === 'completed'
                          ? 'لا يمكن إخفاء وحدة أكملها المريض.'
                          : 'هذه الوحدة أساسية في البرنامج ولا يمكن إخفاؤها.'}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ))}
          {modulesReady && !modules.data?.programs.length && <p>لا توجد وحدات برنامج متاحة.</p>}
        </section>
        <section className="detail-card homework-card">
          <h3>المحتوى المعاد استخدامه المسند</h3>
          <p>
            هذا المحتوى مسند إلى المريض بشكل عام وليس لجلسة بعينها. لا تتوفر حالياً مواعيد تسليم
            ولا رفع ملفات ولا محتوى صوتي أو تفاعلي.
          </p>
          <ResourceStatus resource={assigned} label="المحتوى المسند" />
          {assigned.data?.map((item) => (
            <article className="assigned-homework" key={item.id}>
              <ContentText item={item} />
              <button
                className="soft-button"
                disabled={!canWrite || !assignedReady}
                onClick={() =>
                  void mutation.run(
                    `/therapists/content/${apiId(item.id)}/assign/${apiId(patientId)}`,
                    undefined,
                    {
                      method: 'DELETE',
                      success: 'أُلغي إسناد المحتوى لهذا المريض، وبقي المحتوى في مكتبتك.',
                    },
                  )
                }
              >
                إلغاء الإسناد
              </button>
            </article>
          ))}
          {assignedReady && !assigned.data?.length && <p>لا يوجد محتوى مسند.</p>}
          <button
            className="teal-button"
            disabled={!canWrite || !assignedReady}
            onClick={() => setHomework(true)}
          >
            إضافة واجب جديد
          </button>
        </section>
        {record.data && identityMatches && (
          <section className="detail-card clinical-pathway">
            <h3>سجل الجلسات الأخير</h3>
            <p>
              تعرض هذه القائمة آخر {record.data.stats.total_sessions} جلسة فقط (20 جلسة كحد
              أقصى)، وليس كل الجلسات.
            </p>
            {record.data.sessions.map((item) => (
              <button
                key={item.id}
                onClick={() => navigate(`/sessions/upcoming?id=${apiId(item.id)}`)}
              >
                <span>
                  <strong>{careDate(item, api.getUser()?.timezone || 'UTC')}</strong>
                  <small>
                    {sessionStatusLabel(item.status)} · {mediumLabel(item.medium)}
                  </small>
                </span>
              </button>
            ))}
          </section>
        )}
        <MutationStatus
          mutation={mutation}
          refreshed={clinicalReady && notesReady && modulesReady && assignedReady}
        />
      </div>
      {homework && (
        <ContentDialog
          api={api}
          patientId={patientId}
          name={client.full_name}
          ready={clinicalReady}
          refresh={assigned.reload}
          refreshClients={refreshClients}
          onClose={() => setHomework(false)}
        />
      )}
    </div>
  )
}

function ContentText({ item }: { item: CareContent }) {
  const { href: url, reason } = externalLink(item.url)
  return (
    <>
      <strong>{item.title}</strong>
      <small>{arabicLabel(item.content_type, contentTypeLabels, 'محتوى')}</small>
      {item.body && <p>{item.body}</p>}
      {url ? (
        <a
          className="soft-button"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
        >
          فتح رابط المحتوى
        </a>
      ) : (
        item.url && <p>{reason}</p>
      )}
    </>
  )
}

function ContentDialog({
  api,
  patientId,
  name,
  ready,
  refresh,
  refreshClients,
  onClose,
}: {
  api: ApiClient
  patientId: string
  name: string
  ready: boolean
  refresh: () => void
  refreshClients: () => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'library' | 'create'>('library')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [title, setTitle] = useState('')
  const [type, setType] = useState<CareContent['content_type']>('text')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const library = useCareResource<CareContent[]>(api, '/therapists/content?per_page=100', 'content')
  const mutation = useCareMutation(api, () => {
    library.reload()
    refresh()
    refreshClients()
  })
  const loaded = !!library.data && !library.loading && !library.error
  const canWrite = ready && loaded && !mutation.disabled
  async function create(event: FormEvent) {
    event.preventDefault()
    if (!canWrite || !title.trim() || (type === 'text' ? !body.trim() : !safeExternalUrl(url)))
      return
    await mutation.run(
      '/therapists/content',
      {
        title: title.trim(),
        content_type: type,
        body: type === 'text' ? body.trim() : null,
        url: type === 'text' ? null : url.trim(),
        patient_ids: [apiId(patientId)],
      },
      {
        idempotent: true,
        success: 'تم إنشاء المحتوى وإسناده للمريض.',
        onSuccess: () => {
          setTitle('')
          setBody('')
          setUrl('')
          setTab('library')
        },
      },
    )
  }
  const filtered =
    library.data?.filter(
      (item) =>
        (filter === 'All' || item.content_type === filter) &&
        item.title.toLowerCase().includes(query.trim().toLowerCase()),
    ) ?? []
  return (
    <Modal
      title={`إسناد واجب إلى ${name}`}
      className={`part2-modal homework-modal ${tab === 'create' ? 'is-create' : 'is-library'}`}
      onClose={() => {
        if (!mutation.busy) onClose()
      }}
    >
      <p>
        يمكنك إسناد نص أو فيديو أو رابط خارجي آمن، ويبقى متاحاً للمريض في كل جلساته. رفع الملفات
        غير متاح حالياً.
      </p>
      <div className="segmented-control" role="tablist" aria-label="مصدر الواجب">
        {(['library', 'create'] as const).map((value) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? 'selected' : ''}
            onClick={() => setTab(value)}
          >
            {value === 'library' ? 'من المكتبة' : 'إنشاء جديد'}
          </button>
        ))}
      </div>
      <ResourceStatus resource={library} label="مكتبة المحتوى" />
      {tab === 'create' ? (
        <form className="part2-form" onSubmit={(event) => void create(event)}>
          <label>
            عنوان الواجب
            <input
              required
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            نوع المحتوى
            <select
              value={type}
              onChange={(event) => setType(event.target.value as CareContent['content_type'])}
            >
              <option value="text">نص / مقال</option>
              <option value="video">فيديو</option>
              <option value="link">رابط خارجي</option>
              <option disabled>الصوت غير متاح</option>
              <option disabled>التفاعلي غير متاح</option>
            </select>
          </label>
          {type === 'text' ? (
            <label>
              نص المحتوى
              <textarea
                required
                maxLength={20000}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
            </label>
          ) : (
            <label>
              رابط المحتوى (يبدأ بـ ‎https://‎)
              <input
                required
                type="url"
                maxLength={2000}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </label>
          )}
          <button
            className="teal-button"
            disabled={
              !canWrite || !title.trim() || (type === 'text' ? !body.trim() : !safeExternalUrl(url))
            }
          >
            إنشاء المحتوى وإسناده
          </button>
          {(!title.trim() || (type === 'text' ? !body.trim() : !safeExternalUrl(url))) && (
            <p className="disabled-reason">
              {!title.trim()
                ? 'يعمل الزر بعد كتابة عنوان الواجب.'
                : type === 'text'
                  ? 'يعمل الزر بعد كتابة نص المحتوى.'
                  : 'يعمل الزر بعد إدخال رابط صالح يبدأ بـ ‎https://‎.'}
            </p>
          )}
        </form>
      ) : (
        <>
          <input
            className="library-search"
            aria-label="ابحث في مكتبة الواجبات"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث…"
          />
          <div className="library-filters" role="group" aria-label="تصفية حسب نوع المحتوى">
            {['All', 'text', 'video', 'link'].map((value) => (
              <button
                key={value}
                aria-pressed={filter === value}
                className={filter === value ? 'selected' : ''}
                onClick={() => setFilter(value)}
              >
                {value === 'All' ? 'الكل' : arabicLabel(value, contentTypeLabels, 'محتوى')}
              </button>
            ))}
          </div>
          <div className="library-results">
            {filtered.map((item) => {
              const added = item.assigned_patients?.some((patient) => patient.id === patientId)
              return (
                <article key={item.id}>
                  <div>
                    <ContentText item={item} />
                  </div>
                  <button
                    className={added ? 'added' : ''}
                    disabled={!canWrite || added}
                    aria-label={`${added ? 'أُضيف' : 'إضافة'} ${item.title}`}
                    onClick={() =>
                      void mutation.run(
                        `/therapists/content/${apiId(item.id)}/assign`,
                        { patient_ids: [apiId(patientId)] },
                        {
                          idempotent: true,
                          success: 'تم إسناد المحتوى للمريض.',
                        },
                      )
                    }
                  >
                    {added ? 'مُسند مسبقاً' : '+ إضافة'}
                  </button>
                </article>
              )
            })}
            {loaded && !filtered.length && (
              <p className="empty-result">لا يوجد محتوى مطابق في المكتبة.</p>
            )}
          </div>
        </>
      )}
      <MutationStatus mutation={mutation} refreshed={loaded} />
      <footer className="form-footer">
        <button className="soft-button" disabled={mutation.busy} onClick={onClose}>
          إغلاق
        </button>
      </footer>
    </Modal>
  )
}
