type DisplayLocale = 'en-GB' | 'ar-SY-u-nu-latn'

function calendarInstant(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
  const instant = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value
    ? instant
    : NaN
}

export function formatCalendarDate(value: string | null | undefined, locale: DisplayLocale = 'ar-SY-u-nu-latn') {
  const instant = calendarInstant(value)
  return Number.isFinite(instant)
    ? new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium' }).format(instant)
    : ''
}

export function formatTimestamp(
  value: string | number | null | undefined,
  timeZone: string | undefined,
  locale: DisplayLocale = 'ar-SY-u-nu-latn',
) {
  const instant = typeof value === 'number' ? value
    : value && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) &&
      Number.isFinite(calendarInstant(value.slice(0, 10))) ? Date.parse(value) : NaN
  if (!Number.isFinite(instant)) return ''
  try {
    return new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(instant)
  } catch {
    return ''
  }
}

export function formatWallDateTime(date: string | null, time: string) {
  const calendarDate = formatCalendarDate(date)
  if (!calendarDate) return ''
  const clock = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time) ? time.slice(0, 5) : ''
  return clock ? `${calendarDate}، ${clock}` : calendarDate
}

const timezoneNames: Record<string, string> = {
  'Asia/Damascus': 'توقيت دمشق',
  UTC: 'التوقيت العالمي',
  'Etc/UTC': 'التوقيت العالمي',
}

export function timezoneLabel(timeZone: string | null | undefined) {
  if (!timeZone) return 'التوقيت المحلي'
  if (Object.hasOwn(timezoneNames, timeZone)) return timezoneNames[timeZone]
  try {
    const name = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone, timeZoneName: 'long' })
      .formatToParts(0)
      .find((part) => part.type === 'timeZoneName')
      // Some zones have no season-neutral name; the label must not claim winter or summer time.
      ?.value.replace(/ (الرسمي|الصيفي)/, '')
    return name && !/[A-Za-z]/.test(name) ? name : 'التوقيت المحلي'
  } catch {
    return 'التوقيت المحلي'
  }
}
