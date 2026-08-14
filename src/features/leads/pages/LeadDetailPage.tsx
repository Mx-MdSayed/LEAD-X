import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { LeadStatusBadge } from '@/components/common/StatusBadge'
import { Badge, Card, CardBody, ErrorState } from '@/components/ui'
import { seedData } from '@/data/seed'

export function LeadDetailPage() {
  const { leadId } = useParams()
  const lead = seedData.leads.find((l) => l.id === leadId)
  const score = seedData.leadScores.find((s) => s.leadId === leadId)

  if (!lead) {
    return (
      <ErrorState
        title="Lead not found"
        message="This lead is missing or outside your tenant boundary."
        action={
          <Link to="/app/leads" className="text-sm font-medium text-brand-700 hover:underline">
            Back to leads
          </Link>
        }
      />
    )
  }

  return (
    <div>
      <PageHeader
        title={lead.companyName}
        description="Lead quality scores are explainable signals — not conversion guarantees."
        actions={<LeadStatusBadge status={lead.status} />}
      />
      {lead.isMock ? (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This is development mock data and must never be treated as a real verified lead.
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardBody className="grid gap-3 text-sm sm:grid-cols-2">
            <Field label="Contact" value={lead.contactName ?? '—'} />
            <Field label="Email" value={lead.email ?? '—'} />
            <Field label="Phone" value={lead.phone ?? '—'} />
            <Field label="Website" value={lead.website ?? '—'} />
            <Field label="Industry" value={lead.industry ?? '—'} />
            <Field label="Business type" value={lead.businessType ?? '—'} />
            <Field
              label="Location"
              value={[lead.city, lead.state, lead.country].filter(Boolean).join(', ') || '—'}
            />
            <Field label="Source" value={lead.sourceProvider} />
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h2 className="mb-3 font-semibold text-ink-900">Quality score</h2>
            {score ? (
              <div className="space-y-3 text-sm">
                <p className="font-display text-3xl font-semibold text-ink-950">
                  {score.overallQualityScore}/100
                </p>
                <div className="space-y-1 text-ink-600">
                  <p>Verification: {score.verificationScore ?? '—'}</p>
                  <p>Relevance: {score.relevanceScore ?? '—'}</p>
                  <p>Intent: {score.intentScore ?? '—'}</p>
                </div>
                <ul className="space-y-2">
                  {score.reasons.map((reason) => (
                    <li key={reason.signal} className="rounded-lg bg-ink-50 px-3 py-2">
                      <Badge tone={reason.polarity === 'positive' ? 'success' : 'warning'}>
                        {reason.polarity === 'positive' ? '+' : ''}
                        {reason.impact}
                      </Badge>
                      <p className="mt-1 text-ink-700">{reason.explanation}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-ink-500">Scoring not available yet for this lead.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-ink-500">{label}</p>
      <p className="font-medium text-ink-900 break-all">{value}</p>
    </div>
  )
}
