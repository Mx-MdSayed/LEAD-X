import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { APP_NAME, APP_TAGLINE } from '@/config/app'
import { Button } from '@/components/ui'

export function LandingPage() {
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(15,118,110,0.08),transparent_45%),radial-gradient(circle_at_80%_20%,rgba(15,23,42,0.06),transparent_40%)]" />
      <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-24">
        <div>
          <p className="font-display text-4xl font-semibold tracking-tight text-ink-950 sm:text-5xl">
            {APP_NAME}
          </p>
          <h1 className="mt-3 max-w-xl text-balance text-2xl font-medium text-ink-800 sm:text-3xl">
            {APP_TAGLINE}
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-600">
            Discover, verify, qualify, and score higher-quality business leads — then manage and
            export them with confidence. LeadX helps you find relevant prospects without fabricating
            contacts or guaranteeing fake volumes.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register">
              <Button size="lg">
                Start with ₹99 trial
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/pricing">
              <Button size="lg" variant="outline">
                View pricing
              </Button>
            </Link>
          </div>
        </div>

        <div className="relative min-h-[320px] overflow-hidden rounded-3xl border border-ink-200 bg-[linear-gradient(160deg,#0f766e_0%,#134e4a_45%,#0f172a_100%)] p-6 text-white shadow-[var(--shadow-elevated)]">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
          <div className="relative space-y-4">
            <p className="text-sm uppercase tracking-[0.2em] text-brand-200">Core journey</p>
            <ul className="space-y-3 text-sm">
              {[
                'Describe your lead requirement in natural language',
                'Review AI-generated targeting criteria',
                'Activate campaigns for ongoing discovery',
                'Verify, qualify, score, and manage leads',
                'Export what matters — never fabricate volume',
              ].map((step) => (
                <li
                  key={step}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur-sm"
                >
                  {step}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
