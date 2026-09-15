/**
 * One-time migration: replace the old full unique index { brinco, fazenda }
 * on Animal with the new partial one, unique only where status: 'ativo'.
 *
 * Changing an index's options in the schema does NOT alter it automatically —
 * Mongoose's autoIndex sees the same key pattern/name already exists in Mongo
 * and leaves it alone. Animal.syncIndexes() reconciles the collection's real
 * indexes with what's declared in models/LoteGado.ts (drops the stale one,
 * builds the new partial one).
 *
 * Run: npx tsx src/scripts/syncAnimalBrincoIndex.ts
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import { Animal } from '../models/LoteGado'

const MONGO_URI = process.env.MONGO_URI
if (!MONGO_URI) { console.error('MONGO_URI not set'); process.exit(1) }

async function run() {
  await mongoose.connect(MONGO_URI!)
  console.log('Connected')

  console.log('Indexes before:')
  console.log(await Animal.collection.indexes())

  const dropped = await Animal.syncIndexes()
  console.log('Indexes dropped/rebuilt by syncIndexes:', dropped)

  console.log('Indexes after:')
  console.log(await Animal.collection.indexes())

  await mongoose.disconnect()
}

run().catch(err => { console.error(err); process.exit(1) })
