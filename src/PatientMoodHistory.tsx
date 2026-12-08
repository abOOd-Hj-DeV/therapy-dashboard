import type { ApiClient } from './api'
import { ResourceStatus, useCareResource } from './api-sessions-and-clinical-support'
import { formatCalendarDate, formatTimestamp } from './display-date'

export type MoodEntry = {
  score: number
  log_date: string | null
  note?: string | null
  created_at: string | null
}
type MoodRead = { data?: MoodEntry[] | { data?: MoodEntry[] | null } | null } | MoodEntry[] | null

// The patient app offers five choices stored on the server's 1..10 scale.
const moodFeelings: Record<number, string> = { 1: 'غاضب', 3: 'مكتئب', 5: 'حزين', 7: 'مرتاح', 10: 'سعيد' }
const scale = [10, 7, 5, 3, 1]

export function MoodText({ score }: { score: number }) {
  const feeling = moodFeelings[score]
  return (
    <>
      {feeling && `${feeling} · `}
      <bdi dir="ltr">{`${score} / 10`}</bdi>
    </>
  )
}

function moodDate(item: MoodEntry, timezone: string) {
  return formatTimestamp(item.created_at, timezone) || formatCalendarDate(item.log_date) || 'التاريخ غير متاح'
}

function shortDate(item: MoodEntry, timezone: string) {
  const value = item.created_at ?? item.log_date
  const instant = value ? Date.parse(value) : NaN
  if (!Number.isFinite(instant)) return ''
  try {
    return new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
      timeZone: item.created_at ? timezone : 'UTC',
      day: 'numeric',
      month: 'short',
    }).format(instant)
  } catch {
    return ''
  }
}

const width = 640
const height = 240
const top = 16
const bottom = 196
const left = 24
const right = 560

function y(score: number) {
  const clamped = Math.min(10, Math.max(1, score))
  return bottom - ((clamped - 1) / 9) * (bottom - top)
}

export function MoodChart({ entries, timezone }: { entries: MoodEntry[]; timezone: string }) {
  if (!entries.length) return null
  // Time runs right to left with the Arabic layout: the oldest entry sits next to the scale.
  const step = entries.length > 1 ? (right - left) / (entries.length - 1) : 0
  const x = (index: number) => (entries.length > 1 ? right - index * step : (left + right) / 2)
  const labelEvery = Math.max(1, Math.ceil(entries.length / 8))
  return (
    <svg
      className="patient-mood-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`رسم المزاج لآخر ${entries.length} تسجيلات`}
    >
      {scale.map((score) => (
        <g key={score}>
          <line x1={left} x2={right} y1={y(score)} y2={y(score)} className="patient-mood-grid" />
          <text x={right + 12} y={y(score) + 4} className="patient-mood-axis">
            {`${moodFeelings[score]} ${score}`}
          </text>
        </g>
      ))}
      {entries.length > 1 && (
        <polyline
          className="patient-mood-line"
          points={entries.map((item, index) => `${x(index).toFixed(1)},${y(item.score).toFixed(1)}`).join(' ')}
        />
      )}
      {entries.map((item, index) => (
        <g key={`${item.created_at ?? item.log_date}-${index}`}>
          <circle cx={x(index)} cy={y(item.score)} r={5} className="patient-mood-point">
            <title>{`${moodFeelings[item.score] ?? 'مزاج'} · ${item.score} / 10 · ${moodDate(item, timezone)}`}</title>
          </circle>
          {(index % labelEvery === 0 || index === entries.length - 1) && (
            <text x={x(index)} y={bottom + 24} className="patient-mood-date" textAnchor="middle">
              {shortDate(item, timezone)}
            </text>
          )}
        </g>
      ))}
    </svg>
  )
}

function moodRows(value: MoodRead): MoodEntry[] {
  if (Array.isArray(value)) return value
  const rows = value?.data
  if (Array.isArray(rows)) return rows
  return Array.isArray(rows?.data) ? rows.data : []
}

export function PatientMoodHistory({ api, patientId, timezone }: { api: ApiClient; patientId: string; timezone: string }) {
  const mood = useCareResource<MoodRead>(api, `/therapists/clients/${patientId}/mood?days=30`)
  const rows = moodRows(mood.data)
  const loaded = mood.data != null && !mood.loading && !mood.error
  return (
    <section className="patient-mood-history" aria-labelledby="patient-mood-title">
      <h3 id="patient-mood-title">سجل المزاج</h3>
      <p className="section-caption">ما سجّله المريض من شعور خلال آخر 30 يوماً، على مقياس من 1 إلى 10.</p>
      <ResourceStatus resource={mood} label="سجل المزاج" />
      <MoodChart entries={rows} timezone={timezone} />
      {rows.length > 0 && (
        <ol className="patient-mood-list">
          {[...rows].reverse().map((item, index) => (
            <li key={`${item.created_at ?? item.log_date}-${index}`}>
              <strong>
                <MoodText score={item.score} />
              </strong>
              <time dir="rtl">{moodDate(item, timezone)}</time>
              {item.note && <p>{item.note}</p>}
            </li>
          ))}
        </ol>
      )}
      {loaded && !rows.length && <p>لم يسجل المريض مزاجه خلال آخر 30 يوماً.</p>}
    </section>
  )
}
