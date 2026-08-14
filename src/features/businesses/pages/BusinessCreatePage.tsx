import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card, CardBody, Input, Textarea, useToast } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { toUserSafeError } from '@/lib/errors'
import type { CreateBusinessInput } from '@/types'
import { BUSINESS_TYPE_OPTIONS } from '@/config/businessTypes'

type FormValues = {
  name: string
  businessType: string
  industry: string
  country: string
  description: string
  products: string
  services: string
  website: string
  email: string
  phone: string
  address: string
  city: string
  state: string
  postalCode: string
  targetMarket: string
}

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
}

export function BusinessCreatePage() {
  const navigate = useNavigate()
  const { can, createBusiness } = useAuth()
  const { push } = useToast()
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: { country: 'India' },
  })

  if (!can('business.create')) {
    return (
      <Card>
        <CardBody>
          <p className="text-sm text-ink-600">You do not have permission to create businesses.</p>
          <Link to="/app/businesses" className="mt-3 inline-block text-sm text-brand-700">
            Back to businesses
          </Link>
        </CardBody>
      </Card>
    )
  }

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true)
    try {
      const input: CreateBusinessInput = {
        name: values.name,
        businessType: values.businessType,
        industry: values.industry,
        country: values.country,
        description: values.description,
        products: splitList(values.products),
        services: splitList(values.services),
        website: values.website || null,
        email: values.email || null,
        phone: values.phone || null,
        address: values.address || null,
        city: values.city || null,
        state: values.state || null,
        postalCode: values.postalCode || null,
        targetMarket: values.targetMarket || null,
      }
      const created = await createBusiness(input)
      push({ title: 'Business created', description: created.name, tone: 'success' })
      navigate(`/app/businesses/${created.id}`)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <div>
      <PageHeader
        title="Create business"
        description="Every business belongs to your workspace and keeps campaigns isolated."
      />
      <Card className="max-w-3xl">
        <CardBody>
          <form className="space-y-4" onSubmit={onSubmit} noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Business name *"
                error={errors.name?.message}
                {...register('name', { required: 'Required' })}
              />
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-ink-700">Business type *</span>
                <select
                  className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm"
                  {...register('businessType', { required: 'Required' })}
                  defaultValue="DISTRIBUTOR"
                >
                  {BUSINESS_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {errors.businessType?.message ? (
                  <span className="text-xs text-rose-600">{errors.businessType.message}</span>
                ) : null}
              </label>
              <Input
                label="Industry *"
                error={errors.industry?.message}
                {...register('industry', { required: 'Required' })}
              />
              <Input
                label="Country *"
                error={errors.country?.message}
                {...register('country', { required: 'Required' })}
              />
              <Input label="Website" {...register('website')} />
              <Input label="Email" type="email" {...register('email')} />
              <Input label="Phone" {...register('phone')} />
              <Input label="Target market" {...register('targetMarket')} />
              <Input label="Address" {...register('address')} />
              <Input label="City" {...register('city')} />
              <Input label="State" {...register('state')} />
              <Input label="Postal code" {...register('postalCode')} />
            </div>
            <Textarea label="Description" {...register('description')} />
            <Input
              label="Products (comma-separated)"
              hint="Example: Skincare, Haircare"
              {...register('products')}
            />
            <Input
              label="Services (comma-separated)"
              hint="Example: Distribution, Installation"
              {...register('services')}
            />
            <div className="flex gap-2">
              <Button type="submit" loading={submitting}>
                Create business
              </Button>
              <Link to="/app/businesses">
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </Link>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  )
}
