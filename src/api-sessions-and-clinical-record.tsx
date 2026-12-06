import { useEffect, useState, type FormEvent } from 'react'
import { ApiClient, ApiError, apiId, externalLink, safeExternalUrl } from './api'
import { formatCalendarDate, formatTimestamp } from './display-date'
import { Workspace } from './Workspace'
import { Modal } from './ui'
import {
  CareAvatar,
  CareStatus,
  MutationStatus,
  ResourceStatus,
  careDate,
  careInstant,
  careMeetingLink,
  careMeetingUrl,
  useCareMutation,
  useCareOnline,
  useCareResource,
  type CareClient,
  type CareContent,
  type CareResource,
  type CareSession,
} from './api-sessions-and-clinical-support'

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
  if (notProvided(resource)) return <p>الخادم لا يوفّر {label} حالياً.</p>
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
      ? 'program only'
      : item.number_of_sessions != null
        ? `${item.number_of_sessions} sessions`
        : 'sessions unavailable'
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
  return <>{recommendation.status ? labels[recommendation.status] : 'توصية legacy للقراءة فقط'}</>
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
          Select a real session or client from your owned records. A valid UUID is required.
        </p>
      )}
      <ResourceStatus resource={sessions} label="session" />
      <ResourceStatus resource={clients} label="clients" />
      {!owned && <p role="alert">هذه الجلسة لا تخص المعالج المسجّل دخوله.</p>}
      {validRoute && owned && patientId && (
        <div
          className={`session-detail care-session-detail ${tab === 'record' ? 'show-record' : ''}`}
        >
          <div className="detail-tabs segmented-control" role="tablist" aria-label="Session view">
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
              <CareAvatar name={client?.full_name || 'Client'} detail />
              <div>
                <h2>{client?.full_name || 'هوية العميل غير متاحة'}</h2>
                <p>
                  {session ? careDate(session, timezone) : 'السجل الإكلينيكي · لم تُختر جلسة'}
                </p>
                {session && (
                  <>
                    <CareStatus status={session.status} />
                    <p>
                      {session.medium} · Payment: {session.payment_status} · Price: {session.price}{' '}
                      (currency not supplied by API)
                    </p>
                  </>
                )}
              </div>
            </div>
            <button className="soft-button" onClick={() => navigate('/sessions')}>
              Back to sessions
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
                      {entry.from_status ? `${entry.from_status} → ` : ''}
                      {entry.to_status}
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
  const linkHint = session.medium === 'meet' ? 'استخدم رابط Google Meet لهذه الجلسة.'
    : session.medium === 'zoom' ? 'استخدم رابط Zoom لهذه الجلسة.'
      : session.medium === 'whatsapp' ? 'استخدم رابط WhatsApp لهذه الجلسة.'
        : 'وسيلة الاجتماع لا تدعم هذا الرابط.'
  const linkError = !link.trim() ? '' : !safeExternalUrl(link.trim()) ? 'أدخل رابط HTTPS صالحاً.'
    : !validLink ? linkHint : linkRejected ? 'رفض الخادم رابط الاجتماع. تحقق من صيغته ونطاقه.' : ''
  const timezone = api.getUser()?.timezone || 'UTC'
  const reschedule = session.reschedule
  const decisionCopy: Record<NonNullable<Decision>, string> = {
    cancel: 'إلغاء هذه الجلسة فوراً؟ يبقى السجل محفوظاً. لا يمكن التراجع عن هذا هنا.',
    'approve-cancel':
      'الموافقة على إلغاء المريض؟ يُلغي هذا الجلسة ويحرّر الرصيد المطبَّق.',
    'forfeit-cancel':
      'رفض الإلغاء مع الحسم؟ هذا يُلغي الجلسة أيضاً ويستهلك رصيد التجربة/الباقة المطبَّق. لا يبقي الموعد.',
    'approve-reschedule':
      'الموافقة على إعادة الجدولة المطلوبة؟ يعيد الخادم فحص التوفر ويصفّر الحضور للموعد الجديد.',
    'reject-reschedule': 'رفض إعادة الجدولة المطلوبة؟ يبقى الموعد الأصلي.',
    complete:
      'إنهاء هذه الجلسة؟ التقرير مرئي للمريض. الإنهاء يتطلب حضوراً مؤكداً من الخادم للموعد الحالي.',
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
      success: 'حُدّثت الجلسة على الخادم.',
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
        success: 'حُفظ رابط الاجتماع على الخادم.',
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
                success: 'أُكّدت الجلسة على الخادم.',
              })
            }
          >
            Confirm session
          </button>
        )}
        {open && (
          <button className="soft-button" disabled={!canEdit} onClick={() => setDecision('cancel')}>
            Cancel session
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
            Join meeting
          </a>
        ) : (
          <button className="teal-button" disabled>
            Join meeting unavailable
          </button>
        )}
        <button
          className="soft-button"
          disabled
          title="يستطيع المعالجون البت في طلبات المرضى الحالية، لا اقتراح مواعيد جديدة."
        >
          Propose reschedule unavailable
        </button>
      </div>
      {session.payment_status === 'pending' && session.status === 'pending' && (
        <p>التأكيد يتطلب دفعاً معتمداً من الخادم أو جلسة مجانية.</p>
      )}
      {open && (
        <form className="part2-form" onSubmit={(event) => void saveLink(event)}>
          <label>
            Meeting URL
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
            Save meeting link
          </button>
        </form>
      )}
      {session.cancellation?.pending && (
        <div className="clinical-flag">
          <h4>طلب إلغاء المريض</h4>
          <p>
            Both decisions cancel this appointment. Rejection forfeits applicable trial/package
            quota.
          </p>
          <button
            className="soft-button"
            disabled={!canEdit}
            onClick={() => setDecision('approve-cancel')}
          >
            Approve cancellation
          </button>
          <button
            className="soft-button"
            disabled={!canEdit}
            onClick={() => setDecision('forfeit-cancel')}
          >
            Cancel with forfeiture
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
            Approve reschedule
          </button>
          <button
            className="soft-button"
            disabled={!canEdit}
            onClick={() => setDecision('reject-reschedule')}
          >
            Reject reschedule
          </button>
        </div>
      )}
      {(session.status === 'confirmed' || session.status === 'completed') && (
        <div className="part2-form">
          <label>
            Patient-visible session report
            <textarea
              maxLength={5000}
              value={report}
              onChange={(event) => setReportDraft(event.target.value === savedReport ? null : event.target.value)}
            />
          </label>
          <p>
            This is shared with the patient, not a private therapist note. Submitting a report for a
            confirmed session completes it; there is no report draft endpoint.
          </p>
          {session.summary && (
            <div className="previous-note">
              <span>
                <strong>Saved report · Revision {session.report_revision ?? 0}</strong>
                <p>{session.summary}</p>
              </span>
            </div>
          )}
          {session.status === 'confirmed' && (
            <>
              <p>
                {session.attendance_confirmed_at
                  ? 'أكّد الخادم الحضور.'
                  : 'بانتظار تأكيد الحضور من المريض/الطاقم. لا يستطيع المعالج تسجيل الحضور.'}
              </p>
              <button
                className="soft-button"
                onClick={() => {
                  setNow(Date.now())
                  refresh()
                }}
                disabled={mutation.busy}
              >
                Refresh session eligibility
              </button>
              <button
                className="teal-button"
                disabled={!canEdit || !canComplete}
                onClick={() => setDecision('complete')}
              >
                Complete session
              </button>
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
              Keep editing
            </button>
            <button className="teal-button" disabled={!canEdit} onClick={() => void decide()}>
              Confirm change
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
          {recommendation.revision != null && ` · Revision ${recommendation.revision}`}
        </strong>
        {recommendation.note && <p>{recommendation.note}</p>}
        {recommendation.program && <p>Program: {recommendation.program.name}</p>}
        {recommendation.package && <p>Recommended package: {packageLabel(recommendation.package)}</p>}
        {recommendation.selected_package && (
          <p>
            {selectedAlternative ? 'Patient selected alternative: ' : 'Patient selected package: '}
            {packageLabel(recommendation.selected_package)}
          </p>
        )}
        {recommendation.decision_reason && <p>Patient decision reason: {recommendation.decision_reason}</p>}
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
      setFormError('اختر باقة منشورة من نفس وسم التشخيص قبل الحفظ.')
      return
    }
    if (selectedPackage.categoryId !== safeCategoryId) {
      setFormError('لا يمكن اختيار باقة من وسم علاجي مختلف.')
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
        success: 'حُفظت توصية البرنامج والباقة على الخادم.',
        onSuccess: () => setEditing(false),
      },
    )
  }

  return (
    <div className="outcome-card care-recommendation-editor">
      <h3>توصية ما بعد الجلسة الأولى</h3>
      <p>
        الترشيح العلاجي يربط التشخيص بباقة published من نفس الوسم والبرنامج. الخادم هو المرجع
        النهائي للتحقق؛ لا تعرض هذه الواجهة خيارات cross-tag.
      </p>
      <ResourceStatus resource={careContext} label="care context" />
      {contextReady && (
        <>
          {context.diagnosis ? (
            <div className="previous-note">
              <span>
                <strong>
                  Diagnosis: {entityCategory(context.diagnosis)?.name_ar || 'وسم غير متاح'}
                </strong>
                <p>
                  Severity: {context.diagnosis.severity_text || 'غير مسجل'} ·{' '}
                  {formatTimestamp(context.diagnosis.created_at, api.getUser()?.timezone || 'UTC') ||
                    'التاريخ غير متاح'}
                </p>
              </span>
            </div>
          ) : (
            <p>لا توجد diagnosis active بعد؛ سيسجل هذا النموذج أول diagnosis مع الترشيح.</p>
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
                  ? 'Edit recommendation'
                  : 'Create recommendation'}
            </button>
          )}
        </>
      )}
      {editing && (
        <form className="part2-form" onSubmit={(event) => void save(event)}>
          <ResourceStatus resource={packageOptions} label="package options" />
          {!fixedCategoryId && (
            <label>
              Diagnosis tag
              <select
                aria-label="Diagnosis tag"
                required
                value={categoryId}
                onChange={(event) => changeCategory(event.target.value)}
              >
                <option value="">اختر الوسم العلاجي</option>
                {categoryOptions.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name_ar} ({category.key})
                  </option>
                ))}
              </select>
            </label>
          )}
          {fixedCategoryId && diagnosisCategory && (
            <p>
              Diagnosis tag: {diagnosisCategory.name_ar} ({diagnosisCategory.key})
            </p>
          )}
          {!fixedCategoryId &&
            !packageOptions.loading &&
            !packageOptions.error &&
            categoryChoices.length === 0 && (
              <p role="alert">
                لم يرجع package-options أي category metadata؛ لا يمكن تسجيل diagnosis بأمان.
              </p>
            )}
          <label>
            Severity text
            <input
              aria-label="Severity text"
              maxLength={120}
              value={severityText}
              onChange={(event) => setSeverityText(event.target.value)}
            />
          </label>
          <label>
            Diagnosis note
            <textarea
              aria-label="Diagnosis note"
              maxLength={1000}
              value={diagnosisNote}
              onChange={(event) => setDiagnosisNote(event.target.value)}
            />
          </label>
          <label>
            Package
            <select
              aria-label="Package"
              required
              disabled={!safeCategoryId || packageOptions.loading || !!packageOptions.error}
              value={packageId}
              onChange={(event) => setPackageId(event.target.value)}
            >
              <option value="">
                {safeCategoryId ? 'اختر باقة من نفس الوسم' : 'اختر الوسم أولاً'}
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
              Duration: {chosenPackage.duration_days} days · Price: {chosenPackage.price} (currency
              not supplied by API)
              {chosenPackage.number_of_sessions === 0
                ? ' · program-only: لا يمنح رصيد جلسات'
                : ''}
            </p>
          )}
          {safeCategoryId &&
            !packageOptions.loading &&
            !packageOptions.error &&
            packageOptions.data &&
            selectableOptions.length === 0 && (
              <p role="alert">لا توجد باقات published مطابقة لهذا الوسم.</p>
            )}
          <label>
            Recommendation note
            <textarea
              aria-label="Recommendation note"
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
            Save recommendation
          </button>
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
        ملخص live للـdiagnosis والتوصية والبرنامج والاشتراك والتقدم؛ ليس بديلاً عن السجل التفصيلي.
      </p>
      <ResourceStatus resource={resource} label="care context" />
      {context && !resource.error && (
        <>
          <h4>التشخيص والتوصية</h4>
          {context.diagnosis ? (
            <p>
              {diagnosisCategory?.name_ar || 'وسم غير متاح'} · Severity:{' '}
              {context.diagnosis.severity_text || 'غير مسجل'} ·{' '}
              {formatTimestamp(context.diagnosis.created_at, timezone) || 'التاريخ غير متاح'}
            </p>
          ) : (
            <p>لا توجد diagnosis active بعد.</p>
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
                <dt>Program</dt>
                <dd>{enrollment.program?.name || enrollment.program_name || 'غير متاح'}</dd>
              </div>
              <div>
                <dt>Package</dt>
                <dd>
                  {enrollment.package
                    ? packageLabel(enrollment.package)
                    : enrollment.package_name || 'غير متاح'}
                </dd>
              </div>
              <div>
                <dt>Enrollment</dt>
                <dd>{enrollment.status}</dd>
              </div>
              <div>
                <dt>Sessions</dt>
                <dd>
                  used {enrollment.sessions_used ?? 'غير متاح'} / total{' '}
                  {enrollment.sessions_total ?? 'غير متاح'} · remaining{' '}
                  {enrollment.sessions_remaining ?? 'غير متاح'}
                </dd>
              </div>
              <div>
                <dt>Completion</dt>
                <dd>
                  {enrollment.status === 'completed' ? 'completed' : enrollment.status}
                  {enrollment.completed_at
                    ? ` · ${formatTimestamp(enrollment.completed_at, timezone) || 'التاريخ غير متاح'}`
                    : ''}
                </dd>
              </div>
            </dl>
          ) : (
            <p>لا توجد enrollment active أو completed حالية في سياق الرعاية.</p>
          )}
          {subscription ? (
            <p>
              Subscription: {subscription.verification_status || 'غير متاح'} ·{' '}
              {formatCalendarDate(subscription.start_date) || 'بدء غير متاح'} →{' '}
              {formatCalendarDate(subscription.end_date) || 'انتهاء غير متاح'}
            </p>
          ) : (
            <p>لا يوجد subscription summary حالياً.</p>
          )}
          <h4>ملخص التقدم</h4>
          {progress ? (
            <p>
              {progress.status || 'progress'} · modules {completedModules ?? 'غير متاح'}
              {totalModules != null ? ` / ${totalModules}` : ' completed'}
              {progressPercent != null ? ` · ${progressPercent}%` : ''}
            </p>
          ) : (
            <p>لا يوجد progress summary حالياً.</p>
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
            آخر مزاج مسجل: {latestMood.score} / 10 ·{' '}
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
              <strong>{item.score} / 10</strong>
              <small>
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
              <strong>{item.title || item.exercise_key}</strong>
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
      success: 'أُضيفت ملاحظة المعالج الخاصة على الخادم.',
    })
  }
  return (
    <div className="detail-grid">
      <aside className="detail-overview">
        <section className="detail-card overview-card">
          <h3>نظرة عامة على العميل</h3>
          <ResourceStatus resource={record} label="clinical record" />
          {!identityMatches && <p role="alert">السجل الإكلينيكي لا يطابق هذا المريض.</p>}
          {record.data && identityMatches && (
            <>
              <dl>
                <div>
                  <dt>Age</dt>
                  <dd>{record.data.client.age}</dd>
                </div>
                <div>
                  <dt>Language</dt>
                  <dd>{record.data.client.language}</dd>
                </div>
                <div>
                  <dt>Gender</dt>
                  <dd>{record.data.client.gender}</dd>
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
                    {record.data.clinical.safety_flag ? 'Flagged' : 'بدون علامة'} (read-only)
                  </dd>
                </div>
                <div>
                  <dt>Compliance</dt>
                  <dd>{record.data.clinical.compliance_level || 'Unavailable'}</dd>
                </div>
              </dl>
              {record.data.clinical.latest_assessment && (
                <p>
                  Latest assessment: {record.data.clinical.latest_assessment.type} · Score{' '}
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
            AI suggested focus, supervisor alerts, review tracking, and automatic next-session
            updates are not provided by this API.
          </p>
          <button className="soft-button" disabled>
            Notify clinical supervisor unavailable
          </button>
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
            Private therapist notes are separate from patient-visible session reports. Notes cannot
            be edited or deleted through this API.
          </p>
          <ResourceStatus resource={notes} label="notes" />
          {tab === 'record' && (
            <form className="part2-form" onSubmit={(event) => void addNote(event)}>
              <label>
                New Note
                <textarea
                  aria-label="New Note"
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
                Add Note
              </button>
            </form>
          )}
          {notes.data?.notes.map((item) => (
            <div key={item.id} className="previous-note">
              <span>
                <small>
                  {formatTimestamp(item.created_at, timezone) || 'التاريخ غير متاح'}
                  {item.session_id ? ' · ملاحظة جلسة' : ' · ملاحظة عميل'}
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
            Program completion and homework submission are patient-only. Therapist visibility
            controls do not assign or complete modules.
          </p>
          <ResourceStatus resource={modules} label="modules" />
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
                      <strong>{module.status}</strong>
                    </label>
                    <small>
                      {module.is_hidden
                        ? 'Hidden'
                        : module.locked
                          ? `مقفل: ${module.lock_reason || 'غير متاح'}`
                          : 'Available'}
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
                            {key}: {value || 'لا يوجد رد'}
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
                            : 'أُخفيت الوحدة على الخادم.',
                        })
                      }
                    >
                      {module.is_hidden ? 'إظهار الوحدة' : 'إخفاء الوحدة'}
                    </button>
                  </article>
                ))}
              </div>
            ))}
          {modulesReady && !modules.data?.programs.length && <p>لا توجد وحدات برنامج متاحة.</p>}
        </section>
        <section className="detail-card homework-card">
          <h3>المحتوى المعاد استخدامه المسند</h3>
          <p>
            Content is assigned to this client across sessions. Due dates, uploads, custom-content
            grading, Audio and Interactive types are not supported.
          </p>
          <ResourceStatus resource={assigned} label="محتوى مسند" />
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
                      success: 'أُزيل إسناد العميل؛ لم يُحذف عنصر المكتبة.',
                    },
                  )
                }
              >
                Remove assignment
              </button>
            </article>
          ))}
          {assignedReady && !assigned.data?.length && <p>لا يوجد محتوى مسند.</p>}
          <button
            className="teal-button"
            disabled={!canWrite || !assignedReady}
            onClick={() => setHomework(true)}
          >
            Add New Homework
          </button>
        </section>
        {record.data && identityMatches && (
          <section className="detail-card clinical-pathway">
            <h3>سجل الجلسات الأخير</h3>
            <p>
              These counts cover only the latest {record.data.stats.total_sessions} sessions
              (maximum 20), not lifetime totals.
            </p>
            {record.data.sessions.map((item) => (
              <button
                key={item.id}
                onClick={() => navigate(`/sessions/upcoming?id=${apiId(item.id)}`)}
              >
                <span>
                  <strong>{careDate(item, api.getUser()?.timezone || 'UTC')}</strong>
                  <small>
                    {item.status} · {item.medium}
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
      <small>{item.content_type}</small>
      {item.body && <p>{item.body}</p>}
      {url ? (
        <a
          className="soft-button"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
        >
          Open content link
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
        success: 'أُنشئ المحتوى وأُسند على الخادم.',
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
        Client-wide reusable text, video, or HTTPS link content. No file uploads or session-specific
        homework fields.
      </p>
      <div className="segmented-control" role="tablist" aria-label="Homework source">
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
            Homework title
            <input
              required
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Content type
            <select
              value={type}
              onChange={(event) => setType(event.target.value as CareContent['content_type'])}
            >
              <option value="text">نص / مقال</option>
              <option value="video">Video</option>
              <option value="link">رابط خارجي</option>
              <option disabled>الصوت غير متاح</option>
              <option disabled>التفاعلي غير متاح</option>
            </select>
          </label>
          {type === 'text' ? (
            <label>
              Content body
              <textarea
                required
                maxLength={20000}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
            </label>
          ) : (
            <label>
              HTTPS content URL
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
            Create and assign content
          </button>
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
          <div className="library-filters" role="group" aria-label="Content type filters">
            {['All', 'text', 'video', 'link'].map((value) => (
              <button
                key={value}
                aria-pressed={filter === value}
                className={filter === value ? 'selected' : ''}
                onClick={() => setFilter(value)}
              >
                {value}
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
                          success: 'أُسند محتوى المكتبة الحالي على الخادم.',
                        },
                      )
                    }
                  >
                    {added ? 'Added' : '+ إضافة'}
                  </button>
                </article>
              )
            })}
            {loaded && !filtered.length && (
              <p className="empty-result">No library content found.</p>
            )}
          </div>
        </>
      )}
      <MutationStatus mutation={mutation} refreshed={loaded} />
      <footer className="form-footer">
        <button className="soft-button" disabled={mutation.busy} onClick={onClose}>
          Close
        </button>
      </footer>
    </Modal>
  )
}
