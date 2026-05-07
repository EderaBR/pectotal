import express, { Application, Request, Response, NextFunction } from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import morgan from 'morgan'
import { AppError } from './errors'

const isDev = process.env.NODE_ENV !== 'production'

/**
 * Creates a standard Express application with common middleware pre-configured.
 * Each BU API calls this instead of re-implementing the boilerplate.
 */
export function createApp(): Application {
  const app = express()

  const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())

  app.use(morgan(isDev ? 'dev' : 'combined'))

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
        callback(new Error(`CORS: origin '${origin}' not allowed`))
      },
      credentials: true,
    })
  )

  app.use(express.json({ limit: '10mb' }))
  app.use(express.urlencoded({ extended: true, limit: '10mb' }))
  app.use(cookieParser())

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: process.env.SERVICE_NAME ?? 'unknown', timestamp: new Date().toISOString() })
  })

  return app
}

/**
 * Attaches the standard 404 + error handler to an Express app.
 * Call this AFTER registering all routes.
 */
export function attachErrorHandlers(app: Application): void {
  // 404
  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' })
  })

  // Global error handler
  app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        console.error(`[${err.statusCode}] ${req.method} ${req.url} — ${err.message}`, err.stack)
      } else {
        console.warn(`[${err.statusCode}] ${req.method} ${req.url} — ${err.message}`)
      }
      res.status(err.statusCode).json({ error: err.message, code: err.code })
      return
    }
    console.error(`[500] ${req.method} ${req.url} — Unhandled error:`, err)
    res.status(500).json({
      error: isDev ? (err.message || 'Internal server error') : 'Internal server error',
      code: 'INTERNAL_ERROR',
      ...(isDev && { stack: err.stack }),
    })
  })
}
