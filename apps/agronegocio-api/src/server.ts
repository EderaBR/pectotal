import 'dotenv/config'
import mongoose from 'mongoose'
import app from './app'
import { startScheduler } from './scheduler'

const PORT = parseInt(process.env.PORT ?? '3003', 10)
const MONGO_URI = process.env.MONGO_URI

if (!MONGO_URI) {
  console.error('MONGO_URI is not set')
  process.exit(1)
}

async function start(): Promise<void> {
  try {
    await mongoose.connect(MONGO_URI!)
    console.log(`agronegocio-api: connected to MongoDB at ${MONGO_URI}`)

    app.listen(PORT, () => {
      console.log(`agronegocio-api: listening on port ${PORT}`)
    })
    startScheduler()
  } catch (err) {
    console.error('agronegocio-api: failed to start', err)
    process.exit(1)
  }
}

start()
