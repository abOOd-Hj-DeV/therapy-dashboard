import { useEffect, useRef, useState } from 'react'
import { ApiClient, ApiError, apiId } from './api'
import { useApiResource } from './api-hooks'
import { trackCareMutation } from './api-resource-refresh'
import { formatTimestamp } from './display-date'
import { Workspace } from './Workspace'
import './red-flags.css'

type SwitchRequest = {
  id: string
  patient_name?: string | null
  old_therapist_name?: string | null
  reason?: string | null
  requested_at?: string | null
}
type SwitchResponse = { data: SwitchRequest[]; pagination?: { total: number } }

function singlePath(id: string): string | null {
  try {
    return `/therapists/me/switch-requests/${apiId(id)}`
  } catch {
    return null
  }
}

/** Step 1 of a therapist switch: the requested (alternative) therapist answers.
 *  Accepting only hands the request to the administration; nothing is reassigned here. */
export function SwitchRequests({
  api,
  navigate,
}: {
  api?: ApiClient
  navigate: (path: string) => void
}) {
  const timezone = api?.getUser()?.timezone || 'Asia/Damascus'
  const resource = useApiResource<SwitchResponse>(
    api,
    '/therapists/me/switch-requests?per_page=100',
    { interval: 15_000 },
  )
  const loaded = resource.data?.data ?? []
  // A notification opens this page on one request; it is shown first and marked.
  const targetId = new URLSearchParams(window.location.search).get('request')
  const listed = targetId ? loaded.find((request) => request.id === targetId) : undefined
  // The list is one page; a notified request outside it is fetched by id. The
  // server answers only for the therapist the request is addressed to.
  const single = useApiResource<{ data: SwitchRequest & { awaiting_therapist?: boolean } }>(
    api,
    targetId && resource.data && !listed ? singlePath(targetId) : null,
    { interval: 15_000 },
  )
  const fetched = single.data?.data
  const target =
    listed ??
    (fetched?.id === targetId && fetched.awaiting_therapist === true ? fetched : undefined)
  const targetFailed = !!single.error && single.error.status !== 404
  const requests = target ? [target, ...loaded.filter((request) => request !== target)] : loaded
  const targetCard = useRef<HTMLElement | null>(null)
  const targetShown = target?.id
  useEffect(() => {
    if (!targetShown) return
    targetCard.current?.scrollIntoView?.({ block: 'start' })
    targetCard.current?.focus()
  }, [targetShown])
  const remaining =
    (resource.data?.pagination?.total ?? loaded.length) -
    loaded.length -
    (target && !listed ? 1 : 0)
  const [submitting, setSubmitting] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [outcome, setOutcome] = useState('')

  async function decide(request: SwitchRequest, action: 'accept' | 'decline') {
    if (!api || submitting) return
    setSubmitting(request.id)
    setErrors((current) => ({ ...current, [request.id]: '' }))
    setOutcome('')
    trackCareMutation(api, 1)
    try {
      await api.mutate(
        `/therapists/me/switch-requests/${apiId(request.id)}/decide`,
        { action },
        { idempotencyKey: `switch-${request.id}-${action}` },
      )
      setOutcome(
        action === 'accept'
          ? 'تم تسجيل قبولك. الطلب الآن بانتظار القرار النهائي من الإدارة، ولن يُسند إليك المريض قبل اعتمادها.'
          : 'تم تسجيل رفضك وأُغلق الطلب. بقي المريض مع معالجه الحالي.',
      )
      resource.reload()
      single.reload()
    } catch (cause) {
      const conflict = cause instanceof ApiError && cause.status === 409
      setErrors((current) => ({
        ...current,
        [request.id]: conflict
          ? 'سبق الرد على هذا الطلب. حُدّثت القائمة.'
          : 'تعذر حفظ ردّك. حاول مرة أخرى.',
      }))
      if (conflict) resource.reload()
    } finally {
      trackCareMutation(api, -1)
      setSubmitting(null)
    }
  }

  return (
    <Workspace title="طلبات التحويل" active="SwitchRequests" navigate={navigate} api={api}>
      <section className="red-flags-page" aria-label="طلبات التحويل">
        {!api && (
          <p className="red-flags-demo-notice">
            لا يوجد خادم متصل؛ لا تُعرض طلبات تحويل في العرض التجريبي.
          </p>
        )}
        {api && resource.loading && <p role="status">جارٍ تحميل طلبات التحويل...</p>}
        {api && resource.error && (
          <p className="red-flags-error" role="alert">
            تعذر تحميل طلبات التحويل.
            <button type="button" onClick={resource.reload}>
              إعادة المحاولة
            </button>
          </p>
        )}
        {outcome && (
          <p className="red-flags-success" role="status">
            {outcome}
          </p>
        )}
        {api &&
          !resource.loading &&
          !resource.error &&
          !single.loading &&
          requests.length === 0 && (
            <p className="red-flags-empty">لا توجد طلبات تحويل بانتظار ردّك.</p>
          )}
        {api && targetId && !target && targetFailed && (
          <p className="red-flags-error" role="alert">
            تعذر فتح الطلب المشار إليه في الإشعار.
            <button type="button" onClick={single.reload}>
              إعادة المحاولة
            </button>
          </p>
        )}
        {api &&
          targetId &&
          !target &&
          !targetFailed &&
          !resource.loading &&
          !resource.error &&
          !single.loading &&
          !outcome && (
            <p className="red-flags-demo-notice" role="status">
              {fetched
                ? 'الطلب المفتوح من الإشعار لم يعد بانتظار ردّك: سبق الرد عليه أو أُغلق.'
                : 'الطلب المشار إليه في الإشعار غير متاح لهذا الحساب.'}
            </p>
          )}
        {remaining > 0 && (
          <p role="status">يوجد {remaining} طلب آخر يظهر بعد الرد على الطلبات المعروضة.</p>
        )}
        {requests.map((request) => (
          <article
            className="red-flag-card"
            key={request.id}
            aria-label={`طلب تحويل ${request.patient_name ?? ''}`}
            aria-current={request === target ? 'true' : undefined}
            ref={request === target ? targetCard : undefined}
            tabIndex={request === target ? -1 : undefined}
          >
            <header className="red-flag-card-header">
              <h2>{request.patient_name ?? 'مريض'}</h2>
              {request === target && (
                <span className="red-flag-note-help">الطلب المفتوح من الإشعار</span>
              )}
            </header>
            <div className="red-flag-reason">
              <strong>سبب طلب التحويل</strong>
              <p>{request.reason}</p>
            </div>
            <p className="red-flag-meta">
              المعالج الحالي: {request.old_therapist_name ?? 'غير معيّن'} ·{' '}
              {(request.requested_at &&
                formatTimestamp(request.requested_at, timezone, 'ar-SY-u-nu-latn')) ||
                '—'}
            </p>
            <p className="red-flag-note-help">قبولك لا ينقل المريض؛ القرار النهائي للإدارة.</p>
            {errors[request.id] && (
              <p className="red-flags-error" role="alert">
                {errors[request.id]}
              </p>
            )}
            <div className="red-flag-actions">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void decide(request, 'accept')}
              >
                قبول استقبال المريض
              </button>
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void decide(request, 'decline')}
              >
                رفض الطلب
              </button>
            </div>
          </article>
        ))}
      </section>
    </Workspace>
  )
}
