import { Link } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { Button, Card, CardBody } from '@/components/ui'

export function UnauthorizedPage() {
  return (
    <section className="mx-auto flex min-h-[70vh] max-w-lg items-center px-4 py-12">
      <Card className="w-full">
        <CardBody className="text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-danger-500" aria-hidden />
          <h1 className="mt-3 text-2xl font-semibold text-ink-900">Unauthorized</h1>
          <p className="mt-2 text-sm text-ink-600">
            You need to sign in to access this page, or your session may have expired.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Link to="/login">
              <Button>Sign in</Button>
            </Link>
            <Link to="/">
              <Button variant="outline">Go home</Button>
            </Link>
          </div>
        </CardBody>
      </Card>
    </section>
  )
}
