import { Modal } from './ui'

export function DeleteTemplateDialog({
  templateName,
  assignedCount,
  onClose,
  onDelete,
}: {
  templateName: string
  assignedCount?: number
  onClose: () => void
  onDelete: () => void
}) {
  return (
    <Modal title="حذف القالب؟" className="r5-delete-template-modal" onClose={onClose}>
      <p className="r5-delete-template-copy">
        هل تريد حذف «{templateName}»؟ لا يمكن التراجع عن الحذف.
        {assignedCount !== undefined &&
          ` هذا القالب مسند حالياً إلى ${assignedCount} مريضاً.`}
      </p>
      <footer className="r5-delete-template-actions">
        <button type="button" className="r5-delete-template-cancel" onClick={onClose}>
          إلغاء
        </button>
        <button type="button" className="r5-delete-template-confirm" onClick={onDelete}>
          حذف القالب
        </button>
      </footer>
    </Modal>
  )
}
