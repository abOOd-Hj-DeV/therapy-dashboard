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
  const target = targetId ? loaded.find((request) => request.id === targetId) : undefined
  const requests = target ? [target, ...loaded.filter((request) => request !== target)] : loaded
  const targetCard = useRef<HTMLElement | null>(null)
  const targetShown = target?.id
  useEffect(() => {
    if (!targetShown) return
    targetCard.current?.scrollIntoView?.({ block: 'start' })
    targetCard.current?.focus()
  }, [targetShown])
  const remaining = (resource.data?.pagination?.total ?? requests.length) - requests.length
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
        {api && !resource.loading && !resource.error && requests.length === 0 && (
          <p className="red-flags-empty">لا توجد طلبات تحويل بانتظار ردّك.</p>
        )}
        {api && targetId && !target && !resource.loading && !resource.error && !outcome && (
          <p className="red-flags-demo-notice" role="status">
            {remaining > 0
              ? 'الطلب المفتوح من الإشعار ليس ضمن الطلبات المعروضة؛ سيظهر بعد الرد على ما قبله إن كان ما زال بانتظارك.'
              : 'الطلب المفتوح من الإشعار لم يعد بانتظار ردّك: سبق الرد عليه أو أُغلق.'}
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
