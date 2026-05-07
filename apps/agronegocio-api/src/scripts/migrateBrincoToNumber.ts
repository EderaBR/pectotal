/**
 * One-time migration: convert Animal.brinco from String → Number
 * in all existing documents where the stored value is a string.
 *
 * Run: npx ts-node -e "require('dotenv/config'); require('./src/scripts/migrateBrincoToNumber')"
 * Or:  npx tsx src/scripts/migrateBrincoToNumber.ts
 */
import 'dotenv/config'
import mongoose from 'mongoose'

const MONGO_URI = process.env.MONGO_URI
if (!MONGO_URI) { console.error('MONGO_URI not set'); process.exit(1) }

async function run() {
  await mongoose.connect(MONGO_URI!)
  console.log('Connected')

  // Use raw collection to find docs where brinco is stored as a string
  const col = mongoose.connection.collection('animals')

  const docs = await col.find({ brinco: { $type: 'string' } }).toArray()
  console.log(`Found ${docs.length} animal(s) with string brinco`)

  let updated = 0
  for (const doc of docs) {
    const num = parseInt(doc.brinco, 10)
    if (isNaN(num)) {
      console.warn(`  Skipping _id ${doc._id}: brinco "${doc.brinco}" is not a valid number`)
      continue
    }
    await col.updateOne({ _id: doc._id }, { $set: { brinco: num } })
    updated++
  }

  console.log(`Done — migrated ${updated} document(s)`)
  await mongoose.disconnect()
}

run().catch(err => { console.error(err); process.exit(1) })
