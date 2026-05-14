import 'dotenv/config'
import mongoose from 'mongoose'
import { Animal } from '../models/LoteGado'

const MONGO_URI = process.env.MONGO_URI
if (!MONGO_URI) { console.error('MONGO_URI não definido'); process.exit(1) }

const BRINCO = 34
const DATA_ALVO = new Date(Date.UTC(2026, 4, 14)) // 14/05/2026 UTC

async function run() {
  await mongoose.connect(MONGO_URI!)

  const animal = await Animal.findOne({ brinco: BRINCO })
  if (!animal) { console.error(`Animal brinco ${BRINCO} não encontrado`); return }

  console.log(`Animal encontrado: brinco ${animal.brinco} — ${animal.pesagens.length} pesagens`)

  const idx = animal.pesagens.findIndex(
    p => new Date(p.data).toDateString() === DATA_ALVO.toDateString()
  )

  if (idx === -1) {
    console.error(`Pesagem com data ${DATA_ALVO.toISOString().slice(0, 10)} não encontrada`)
    console.log('Datas existentes:', animal.pesagens.map((p, i) => `[${i + 1}] ${new Date(p.data).toISOString().slice(0, 10)} — ${p.pesoKg}kg`))
    return
  }

  const pesagem = animal.pesagens[idx]
  console.log(`Removendo pesagem [${idx + 1}]: data=${new Date(pesagem.data).toISOString().slice(0, 10)}, peso=${pesagem.pesoKg}kg`)

  animal.pesagens.splice(idx, 1)

  // Recalculate GMD for the entry immediately after the removed one
  if (idx < animal.pesagens.length) {
    const anterior = idx > 0 ? animal.pesagens[idx - 1] : null
    const atual = animal.pesagens[idx]
    if (anterior) {
      const dias = (new Date(atual.data).getTime() - new Date(anterior.data).getTime()) / (1000 * 86400)
      atual.gmdDesdeAnterior = dias > 0 ? (atual.pesoKg - anterior.pesoKg) / dias : undefined
    } else {
      atual.gmdDesdeAnterior = undefined
    }
  }

  await animal.save()
  console.log(`✅ Pesagem removida. Animal agora tem ${animal.pesagens.length} pesagens.`)
}

run()
  .catch(err => { console.error(err); process.exit(1) })
  .finally(() => mongoose.disconnect())
