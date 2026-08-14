import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { PageHeader } from '@/components/common/PageHeader'
import {
  Button,
  Card,
  CardBody,
  ErrorState,
  Input,
  LoadingState,
  Textarea,
  useToast,
} from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { services } from '@/services'
import { toUserSafeError } from '@/lib/errors'
import type { BusinessProfile } from '@/types'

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

export function BusinessEditPage() {
  const { businessId } = useParams()
  const navigate = useNavigate()
  const { can, refreshBusinesses } = useAuth()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>()

  useEffect(() => {
    void (async () => {
      if (!businessId) return
      setLoading(true)
      try {
        const biz = await services.businesses.getBusiness(businessId)
        reset({
          name: biz.name,
          businessType: biz.businessType,
          industry: biz.industry,
          country: biz.country ?? '',
          description: biz.description,
          products: biz.products.join(', '),
          services: biz.services.join(', '),
          website: biz.website ?? '',
          email: biz.email ?? '',
          phone: biz.phone ?? '',
          address: biz.address ?? '',
          city: biz.city ?? '',
          state: biz.state ?? '',
          postalCode: biz.postalCode ?? '',
          targetMarket: biz.targetMarket ?? '',
        })
      } catch {
        setNotFound(true)
      } finally {
        setLoading(false)
      }
    })()
  }, [businessId, reset])

  if (!can('business.update')) {
    return (
      <ErrorState
        title="Access denied"
        message="You do not have permission to edit businesses."
        action={
          <Link to="/app/businesses" className="text-sm text-brand-700">
            Back
          </Link>
        }
      />
    )
  }

  if (loading) return <LoadingState />
  if (notFound) {
    return (
      <ErrorState
        title="Business not found"
        message="This business does not exist or is outside your workspace."
        action={
          <Link to="/app/businesses" className="text-sm text-brand-700">
            Back to businesses
          </Link>
        }
      />
    )
  }

  const onSubmit = handleSubmit(async (values) => {
    if (!businessId) return
    setSubmitting(true)
    try {
      const updated: BusinessProfile = await services.businesses.updateBusiness(businessId, {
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
      })
      await refreshBusinesses()
      push({ title: 'Business updated', description: updated.name, tone: 'success' })
      navigate(`/app/businesses/${businessId}`)
    } catch (error) {
      const safe = toUserSafeError(error)
      push({ title: safe.title, description: safe.message, tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <div>
      <PageHeader title="Edit business" description="System fields like tenant ownership cannot be changed." />
      <Card className="max-w-3xl">
        <CardBody>
          <form className="space-y-4" onSubmit={onSubmit} noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Business name *"
                error={errors.name?.message}
                {...register('name', { required: 'Required' })}
              />
              <Input
                label="Business type *"
                error={errors.businessType?.message}
                {...register('businessType', { required: 'Required' })}
              />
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
            <Input label="Products (comma-separated)" {...register('products')} />
            <Input label="Services (comma-separated)" {...register('services')} />
            <div className="flex gap-2">
              <Button type="submit" loading={submitting}>
                Save changes
              </Button>
              <Link to={`/app/businesses/${businessId}`}>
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
