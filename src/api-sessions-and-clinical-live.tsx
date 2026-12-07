import { useEffect, useState } from 'react'
import { ApiClient, apiId } from './api'
import { useApiUser } from './api-hooks'
import { Workspace } from './Workspace'
import { timezoneLabel } from './display-date'
import { LiveCareRecord } from './api-sessions-and-clinical-record'
import { CareAvatar, CareStatus, ResourceStatus, careCategory, careDate, careInstant, careMeetingUrl, useCareOnline, useCareResource, type CareClient, type CareSession } from './api-sessions-and-clinical-support'
import { mediumLabel, paymentStatusLabel } from './arabic-labels'

type Props = { api: ApiClient; navigate: (path: string) => void }
type DashboardData = {
  therapist: { id: string; full_name: string; rating: number; approval_status: string | null }
  clients_count: number
  clients_limit: number
  can_accept_clients: boolean
  stats: { pending: number; confirmed: number; completed: number; today: number }
  timezone: string
}

export function LiveCarePage({
  api,
  navigate,
  page,
}: Props & { page: 'dashboard' | 'sessions' | 'detail' }) {
  const user = useApiUser(api)
  // This boundary immediately unmounts datasets and drafts when credentials or actor change.
  if (!user || user.role !== 'therapist' || !user.is_active || !user.phone_verified_at)
    return <p role="alert">سجّل الدخول بحساب معالج نشط وموثّق لعرض هذه الصفحة.</p>
  return page === 'detail' ? (
    <LiveCareRecord
      key={`${api.getSessionKey()}:${window.location.search}`}
      api={api}
      navigate={navigate}
    />
  ) : (
    <LiveCareOverview
      key={`${api.getSessionKey()}:${page}`}
      api={api}
      navigate={navigate}
      dashboard={page === 'dashboard'}
    />
  )
}

function LiveCareOverview({ api, navigate, dashboard }: Props & { dashboard: boolean }) {
  const overview = useCareResource<DashboardData>(
    api,
    dashboard ? '/therapists/me/dashboard' : null,
  )
  const sessions = useCareResource<CareSession[]>(
    api,
    '/therapists/me/sessions?per_page=50',
    'pages',
  )
  const clients = useCareResource<CareClient[]>(api, '/therapists/clients?per_page=100', 'pages')
  const [tab, setTab] = useState('All')
  const [query, setQuery] = useState('')
  const [now, setNow] = useState(Date.now())
  const online = useCareOnline()
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  const timezone = overview.data?.timezone || api.getUser()?.timezone || 'UTC'
  const clientById = new Map(clients.data?.map((client) => [client.id, client]))
  const items = sessions.data ?? []
  const nameFor = (session: CareSession) =>
    clientById.get(session.patient_id)?.full_name || 'اسم المريض غير متاح'
  const complete =
    !!sessions.data &&
    !!clients.data &&
    !sessions.loading &&
    !clients.loading &&
    !sessions.error &&
    !clients.error
  const upcoming = items
    .filter(
      (session) =>
        ['pending', 'confirmed'].includes(session.status) && (careInstant(session) ?? 0) >= now,
    )
    .sort((a, b) => (careInstant(a) ?? 0) - (careInstant(b) ?? 0))
  const filtered = (dashboard ? upcoming.slice(0, 10) : items).filter(
    (session) =>
      (dashboard || tab === 'All' || careCategory(session, timezone, now) === tab) &&
      nameFor(session).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const next = upcoming[0]
  const nextLink = next ? careMeetingUrl(next) : null
  const open = (session: CareSession) => {
    try {
      navigate(`/sessions/upcoming?id=${apiId(session.id)}`)
    } catch {
      /* Malformed server IDs never become routes. */
    }
  }
  const listHeader = (
    <header>
      <h2>
        {dashboard ? 'الجلسات القادمة' : tab === 'All' ? 'كل الجلسات' : `${{'All':'الكل','Previous':'سابقة','Upcoming':'قادمة','Today':'اليوم'}[tab as 'All'|'Previous'|'Upcoming'|'Today']} الجلسات`}
      </h2>
      {dashboard && (
        <button className="see-all" onClick={() => navigate('/sessions')}>
          عرض الكل
        </button>
      )}
    </header>
  )
  return (
    <Workspace
      title={dashboard ? 'لوحة التحكم' : 'الجلسات'}
      active={dashboard ? 'Dashboard' : 'Sessions'}
      api={api}
      navigate={navigate}
      onSearch={setQuery}
    >
      {dashboard && (
        <>
          <ResourceStatus resource={overview} label="لوحة التحكم" />
          {overview.data && (
            <>
              <div className="hero-section">
                <section className="dashboard-hero textured" aria-label="ملخص اليوم">
                  <div className="hero-copy">
                    <div className="greeting">
                      <p>مرحباً بعودتك</p>
                      <h2>{overview.data.therapist.full_name}</h2>
                      <p>
                        لديك اليوم {overview.data.stats.today} من الجلسات المؤكدة أو التي تنتظر التأكيد.
                      </p>
                    </div>
                    <div className="hero-rating">
                      <span>التقييم: {overview.data.therapist.rating}</span>
                      <span>{timezoneLabel(timezone)}</span>
                    </div>
                  </div>
                  <div className="next-session">
                    <p className="eyebrow">جلستك القادمة</p>
                    {complete && next ? (
                      <>
                        <div className="next-patient">
                          <CareAvatar name={nameFor(next)} hero />
                          <div>
                            <h3>{nameFor(next)}</h3>
                            <p>
                              {careDate(next, timezone)} · {mediumLabel(next.medium)}
                            </p>
                          </div>
                        </div>
                        <button className="teal-button" onClick={() => open(next)}>
                          عرض الجلسة
                        </button>
                        {nextLink && online && (
                          <a
                            className="teal-button"
                            href={nextLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            referrerPolicy="no-referrer"
                          >
                            الانضمام إلى الجلسة
                          </a>
                        )}
                      </>
                    ) : (
                      <p>
                        {complete
                          ? 'لا توجد جلسات قادمة.'
                          : 'الجلسات القادمة ليست متاحة بعد.'}
                      </p>
                    )}
                  </div>
                </section>
              </div>
              <section className="metrics" aria-label="إحصاءات العيادة">
                {[
                  ['عملاء نشطون', overview.data.clients_count],
                  ['جلسات معلّقة', overview.data.stats.pending],
                  ['جلسات مؤكدة', overview.data.stats.confirmed],
                  ['جلسات مكتملة', overview.data.stats.completed],
                ].map(([label, value]) => (
                  <article className="metric" key={label}>
                    <div className="metric-data">
                      <h2>{label}</h2>
                      <strong>{value}</strong>
                    </div>
                  </article>
                ))}
              </section>
              <p className="section-caption">
                عدد المرضى الحالي: {overview.data.clients_count} من أصل {overview.data.clients_limit}.{' '}
                {overview.data.can_accept_clients
                  ? 'يمكنك استقبال مرضى جدد.'
                  : 'لا يمكنك استقبال مرضى جدد حالياً.'}
              </p>
            </>
          )}
        </>
      )}
      <ResourceStatus resource={sessions} label="الجلسات" />
      <ResourceStatus resource={clients} label="أسماء المرضى" />
      {!dashboard && (
        <div className="sessions-toolbar">
          <div className="session-tabs" role="tablist" aria-label="مرشّحات الجلسات">
            {(['All', 'Previous', 'Upcoming', 'Today'] as const).map((label) => (
              <button
                key={label}
                role="tab"
                aria-selected={label === tab}
                className={label === tab ? 'selected' : ''}
                onClick={() => setTab(label)}
              >
                {{'All':'الكل','Previous':'السابقة','Upcoming':'القادمة','Today':'اليوم'}[label]}
                {complete && (
                  <span>
                    {' '}
                    (
                    {
                      items.filter(
                        (session) =>
                          label === 'All' || careCategory(session, timezone, now) === label,
                      ).length
                    }
                    )
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="disabled-control">
            <button className="teal-button" disabled>
              حجز جلسة جديدة
            </button>
            <p className="disabled-reason">
              الحجز غير متاح للمعالج: المريض هو من يحجز الجلسة من تطبيقه.
            </p>
          </div>
        </div>
      )}
      {!dashboard && (
        <p className="section-caption">
          لا يستطيع المعالج حجز جلسة أو اقتراح موعد بديل؛ المريض هو من يطلب ذلك من تطبيقه.
          المواعيد معروضة حسب {timezoneLabel(timezone)}.
        </p>
      )}
      {complete && (
        <section
          className={dashboard ? 'sessions-section' : 'all-sessions'}
          aria-label={dashboard ? 'الجلسات القادمة' : 'كل الجلسات'}
        >
          {!dashboard && listHeader}
          <div className={dashboard ? 'sessions-card' : 'sessions-list-scroll'}>
            {dashboard && listHeader}
            <table className="all-sessions-table">
              <thead>
                <tr>
                  <th>اسم المريض</th>
                  <th>الموعد</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((session) => (
                  <tr key={session.id}>
                    <td>
                      <button className="patient-cell" onClick={() => open(session)}>
                        <CareAvatar name={nameFor(session)} />
                        <span>
                          <span className="patient-name">{nameFor(session)}</span>
                          <small>
                            {session.is_initial ? 'جلسة أولية' : 'جلسة'} · {mediumLabel(session.medium)}{' '}
                            · الدفع: {paymentStatusLabel(session.payment_status)}
                          </small>
                        </span>
                      </button>
                    </td>
                    <td className="session-date">{careDate(session, timezone)}</td>
                    <td>
                      <button
                        aria-label={`فتح جلسة ${nameFor(session)}`}
                        onClick={() => open(session)}
                      >
                        <CareStatus status={session.status} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <p className="empty-result">لا توجد جلسات مطابقة.</p>}
          </div>
        </section>
      )}
    </Workspace>
  )
}
