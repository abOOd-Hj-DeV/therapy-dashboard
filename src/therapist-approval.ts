import { ApiError, type TherapistApprovalStatus } from './api'

export function approvalLabel(status: TherapistApprovalStatus): string {
  switch (status) {
    case null: return 'لم يُرسل الطلب'
    case 'pending': return 'بانتظار الموافقة'
    case 'approved': return 'تمت الموافقة'
    case 'rejected': return 'مرفوض'
    case 'suspended': return 'معلّق'
  }
}

export const documentFileTypes = 'image/jpeg,image/png,application/pdf'

export function documentFileError(file: File | undefined): string | undefined {
  if (!file) return 'لم يُختر ملف للرفع.'
  if (!file.size) return 'الملف المختار فارغ.'
  if (file.size > 5 * 1024 * 1024) return 'حجم الملف يتجاوز الحد المسموح به (٥ ميغابايت).'
  if (!documentFileTypes.split(',').includes(file.type)) return 'نوع الملف غير مدعوم. اختر ملف «بي دي إف» أو صورة.'
}

export function documentError(error: unknown, uploading = false): string {
  if (error instanceof ApiError) {
    if (error.code?.startsWith('upload_')) return error.message
    switch (error.status) {
      case 0:
        return error.message
      case 408:
        return 'انتهت مهلة الطلب. حاول مرة أخرى.'
      case 413:
        return 'حجم الملف يتجاوز الحد المسموح به (٥ ميغابايت).'
      case 415:
        return 'نوع الملف غير مدعوم. اختر ملف «بي دي إف» أو صورة.'
      case 422:
        return uploading
          ? 'تعذّر قبول الملف. تحقق منه وحاول مرة أخرى.'
          : 'يرجى التحقق من البيانات المدخلة والمحاولة مرة أخرى.'
      case 429:
        return 'تم إرسال طلبات كثيرة. انتظر قليلًا قبل المحاولة مرة أخرى.'
    }
  }
  return uploading
    ? 'تعذّر رفع الملف. حاول مرة أخرى.'
    : 'تعذّر إكمال الطلب. حاول مرة أخرى.'
}
