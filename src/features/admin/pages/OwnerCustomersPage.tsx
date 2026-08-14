import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardBody, ErrorState, LoadingState } from '@/components/ui'
import { services } from '@/services'
import type { OwnerCustomerBillingRow } from '@/types'
import { formatPrice } from '@/config/plans'
import { useAuth } from '@/hooks/useAuth'

/**
 * /admin/customers — owner customer subscription list (Prompt 14).
 */
export function OwnerCustomersPage() {
  const { session } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [rows, setRows] = useState<OwnerCustomerBillingRow[]>([])

  useEffect(() => {
    if (!session?.user.isSuperAdmin) {
      setLoading(false)
      setError(true)
      return
    }
    void (async () => {
      setLoading(true)
      try {
        setRows(await services.billing.listOwnerCustomers())
      } catch {
        setError(true)
      } finally {
        setLoading(false)
      }
    })()
  }, [session?.user.isSuperAdmin])

  if (loading) return <LoadingState />
  if (error || !session?.user.isSuperAdmin) {
    return <ErrorState title="Unable to load customers" message="Owner access required." />
  }

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Tenant billing overview. Respects privacy — no payment credentials are shown."
      />

      <Card>
        <CardBody className="overflow-x-auto p-0">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-ink-100 bg-ink-50 text-xs uppercase text-ink-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Businesses</th>
                <th className="px-4 py-3">Campaigns</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Start</th>
                <th className="px-4 py-3">Renewal</th>
                <th className="px-4 py-3">Usage</th>
                <th className="px-4 py-3">MRR</th>
                <th className="px-4 py-3">Last payment</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.tenantId} className="border-b border-ink-50">
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.customerName}</div>
                    <div className="text-xs text-ink-500">{r.email}</div>
                  </td>
                  <td className="px-4 py-3">{r.businessCount}</td>
                  <td className="px-4 py-3">{r.campaignCount}</td>
                  <td className="px-4 py-3">{r.planName ?? '—'}</td>
                  <td className="px-4 py-3">{r.status ?? '—'}</td>
                  <td className="px-4 py-3 text-ink-600">
                    {r.subscriptionStart
                      ? new Date(r.subscriptionStart).toLocaleDateString()
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-ink-600">
                    {r.renewalDate ? new Date(r.renewalDate).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-3 text-ink-600">{r.usageSummary}</td>
                  <td className="px-4 py-3">{formatPrice(r.mrr)}</td>
                  <td className="px-4 py-3 text-ink-600">
                    {r.lastPaymentAt ? new Date(r.lastPaymentAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <p className="mt-4 text-sm">
        <Link to="/admin/revenue" className="text-brand-700 hover:underline">
          Open revenue dashboard →
        </Link>
      </p>
    </div>
  )
}
