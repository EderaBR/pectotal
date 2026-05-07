import cron from 'node-cron'
import { processarPlanosAtivos } from './services/planoNutricionalService'

// System user ID used for scheduler-originated records.
// In production, set SCHEDULER_USER_ID env to an actual admin user ObjectId.
const SCHEDULER_USER_ID = process.env.SCHEDULER_USER_ID ?? '000000000000000000000000'

export function startScheduler(): void {
  // Daily at 00:05 — process all active nutritional plans
  cron.schedule('5 0 * * *', async () => {
    console.log('[scheduler] processarPlanosAtivos — start')
    try {
      await processarPlanosAtivos(SCHEDULER_USER_ID)
      console.log('[scheduler] processarPlanosAtivos — done')
    } catch (err) {
      console.error('[scheduler] processarPlanosAtivos — error', err)
    }
  }, { timezone: 'America/Sao_Paulo' })

  console.log('[scheduler] started')
}
