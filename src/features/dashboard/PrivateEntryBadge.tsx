import { LockKeyhole } from 'lucide-react'

export function PrivateEntryBadge() {
  return (
    <span className="private-entry-badge" aria-hidden="true">
      <LockKeyhole size={14} strokeWidth={2.1} />
      <span>Private</span>
    </span>
  )
}
