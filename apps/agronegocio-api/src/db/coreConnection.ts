import mongoose from 'mongoose'

const CORE_MONGO_URI = process.env.CORE_MONGO_URI
  ?? process.env.MONGO_URI?.replace(/\/edera_agronegocio/, '/edera_core')
  ?? 'mongodb://localhost:27017/edera_core'

export const coreConnection = mongoose.createConnection(CORE_MONGO_URI)

coreConnection.on('connected', () => console.log('[coreConnection] connected to edera_core'))
coreConnection.on('error', (err) => console.error('[coreConnection] error:', err))
