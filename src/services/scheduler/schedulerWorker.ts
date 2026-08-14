/**
 * Server-side / background scheduler worker entry.
 *
 * This is NOT browser-only scheduling. In production this module would run in a
 * Node/worker process that polls due campaigns. The mock SPA exposes
 * `tick()` so tests and a future API route can invoke the same pipeline.
 *
 * Do not rely on the customer's browser remaining open for schedule correctness.
 */

import { campaignSchedulerService } from './campaignSchedulerService'
import { schedulerAdminConfig } from '@/config/scheduler'

let timer: ReturnType<typeof setInterval> | null = null

export const schedulerWorker = {
  /** One worker poll — safe to call from a server cron / queue consumer. */
  async tick(now: Date = new Date()) {
    return campaignSchedulerService.executeDueCampaigns(now)
  },

  /**
   * Development helper only. Production should use a real job runner.
   * Starting this from the UI does not make scheduling "browser-only" —
   * nextRunAt and jobs remain server-side state.
   */
  start(intervalMs = schedulerAdminConfig.workerPollIntervalMs) {
    if (timer) return
    timer = setInterval(() => {
      void this.tick().catch(() => undefined)
    }, intervalMs)
  },

  stop() {
    if (timer) clearInterval(timer)
    timer = null
  },

  isRunning() {
    return timer != null
  },
}
