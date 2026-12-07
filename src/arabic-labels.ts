export function sessionStatusLabel(status: string | null | undefined) {
  return (
    {
      pending: 'بانتظار التأكيد',
      confirmed: 'مؤكدة',
      completed: 'مكتملة',
      cancelled: 'ملغاة',
      missed: 'لم تنعقد',
    } as Record<string, string>
  )[status ?? ''] ?? 'غير معروفة'
}
export function paymentStatusLabel(status: string | null | undefined) {
  return (
    { paid: 'مدفوعة', pending: 'بانتظار الدفع', free: 'مجانية' } as Record<string, string>
  )[status ?? ''] ?? 'غير معروفة'
}
export function mediumLabel(medium: string | null | undefined) {
  return (
    { zoom: 'زوم', meet: 'غوغل ميت', whatsapp: 'واتساب' } as Record<string, string>
  )[medium ?? ''] ?? 'وسيلة غير محددة'
}
// Server values are shown only through a fixed Arabic label; unknown Latin values never reach the screen.
export function arabicLabel(
  value: string | null | undefined,
  labels: Record<string, string>,
  fallback: string,
) {
  if (!value) return fallback
  const key = value.trim().toLowerCase()
  if (Object.hasOwn(labels, key)) return labels[key]
  return /[A-Za-z]/.test(value) ? fallback : value
}
export const genderLabels = { male: 'ذكر', female: 'أنثى', other: 'آخر' }
export const languageLabels = {
  ar: 'العربية', arabic: 'العربية',
  en: 'الإنجليزية', english: 'الإنجليزية',
  fr: 'الفرنسية', french: 'الفرنسية',
  tr: 'التركية', turkish: 'التركية',
  ku: 'الكردية', kurdish: 'الكردية',
  de: 'الألمانية', german: 'الألمانية',
}
export const complianceLabels = { high: 'مرتفع', medium: 'متوسط', low: 'منخفض', not_set: 'غير محدد' }
export const assessmentLabels = { phq9: 'مقياس الاكتئاب', gad7: 'مقياس القلق' }
export const contentTypeLabels = { text: 'نص', video: 'فيديو', link: 'رابط', audio: 'صوت' }
export const enrollmentLabels = {
  active: 'نشط', completed: 'مكتمل', cancelled: 'ملغى', canceled: 'ملغى',
  pending: 'بانتظار التفعيل', expired: 'منتهٍ', paused: 'متوقف مؤقتاً',
  in_progress: 'قيد التنفيذ', not_started: 'لم يبدأ',
}
export const verificationLabels = {
  pending: 'بانتظار التحقق', approved: 'معتمد', verified: 'معتمد',
  rejected: 'مرفوض', expired: 'منتهٍ',
}

// Automatic alerts arrive with fixed wording; show them in Arabic and never show raw Latin text.
// Text written by the patient is shown as written; only automated descriptions are translated.
export function redFlagDescription(text: string | null | undefined, source?: string | null) {
  if (source === 'manual_support') return text ?? ''
  const arabic = (text ?? '')
    .replace(
      /Mood score ≤ (\d+) for (\d+) consecutive days \(latest (\d+)\/10 on ([\d-]+)\)\./g,
      'مزاج المريض $1 أو أقل لمدة $2 أيام متتالية (آخر تسجيل $3 من 10 بتاريخ $4).',
    )
    .replace(
      /Weekly compliance dropped to LOW \(score (\d+)\/100: (\d+)\/(\d+) mood check-ins, (\d+)\/(\d+) modules completed\)\./g,
      'انخفض الالتزام الأسبوعي إلى مستوى منخفض (الدرجة $1 من 100: $2 من $3 تسجيلات مزاج، $4 من $5 وحدات مكتملة).',
    )
    .replace(/PHQ-?9/gi, 'مقياس الاكتئاب')
    .replace(/GAD-?7/gi, 'مقياس القلق')
  return /[A-Za-z]/.test(arabic) ? 'تنبيه آلي عن حالة المريض. راجع سجل المريض للتفاصيل.' : arabic
}
