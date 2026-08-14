import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, Textarea, Input } from '@/components/ui'

export function CampaignCreatePage() {
  return (
    <div>
      <PageHeader
        title="New campaign"
        description="Describe your lead requirement. AI targeting generation will be connected in a later prompt."
      />
      <Card className="max-w-3xl">
        <CardBody className="space-y-4">
          <Input label="Campaign name" placeholder="e.g. West Bengal Distributors" disabled />
          <Textarea
            label="Natural language requirement"
            placeholder="Find cosmetics distributors and super stockists across West Bengal…"
            disabled
          />
          <p className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-600">
            Foundation placeholder — campaign create/edit flows, targeting review, and AI generation
            land in upcoming prompts. Editing a campaign will never delete existing leads.
          </p>
          <div className="flex gap-2">
            <Button disabled>Generate targeting</Button>
            <Link to="/app/campaigns">
              <Button variant="outline">Cancel</Button>
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
