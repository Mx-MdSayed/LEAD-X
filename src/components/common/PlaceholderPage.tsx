import { Construction } from 'lucide-react'
import { PageHeader } from './PageHeader'
import { EmptyState } from '@/components/ui'

export function PlaceholderPage({
  title,
  description,
  note = 'This screen is a foundation placeholder. Full functionality arrives in a later prompt.',
}: {
  title: string
  description?: string
  note?: string
}) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <EmptyState
        title={`${title} coming soon`}
        description={note}
        icon={<Construction className="h-5 w-5" aria-hidden />}
      />
    </div>
  )
}
