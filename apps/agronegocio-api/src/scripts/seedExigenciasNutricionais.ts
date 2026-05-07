/**
 * Seed script for BR-CORTE 2023 nutritional requirements data.
 * Run: npx ts-node src/scripts/seedExigenciasNutricionais.ts
 * Idempotent — uses upsert on the unique index.
 */
import mongoose from 'mongoose'
import dotenv from 'dotenv'
import { ExigenciaNutricional } from '../models/ExigenciaNutricional'
import { EXIGENCIAS_DATA } from './exigenciasData'

dotenv.config()

async function main() {
  const uri = process.env.MONGO_URI
  if (!uri) throw new Error('MONGO_URI not set')

  await mongoose.connect(uri)
  console.log('Connected to MongoDB')

  const ops = EXIGENCIAS_DATA.map((row) => ({
    updateOne: {
      filter: {
        sistemaProducao: row.sistemaProducao,
        grupoGenetico:   row.grupoGenetico,
        classeSexual:    row.classeSexual,
        pesoCorpKg:      row.pesoCorpKg,
        gmd:             row.gmd,
      },
      update: { $set: row },
      upsert: true,
    },
  }))

  const result = await ExigenciaNutricional.bulkWrite(ops)
  console.log(`Seeded: ${result.upsertedCount} inserted, ${result.modifiedCount} updated`)

  await mongoose.disconnect()
  console.log('Done')
}

main().catch((err) => { console.error(err); process.exit(1) })
