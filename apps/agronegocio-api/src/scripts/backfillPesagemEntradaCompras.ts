/**
 * Backfill: registra a pesagem de entrada (peso apurado na compra) para
 * animais criados via compraAnimalService.atribuirAnimaisCompra ANTES dessa
 * etapa passar a fazer isso automaticamente — hoje eles têm pesoEntradaKg
 * mas Animal.pesagens[] vazio, então "Nº Pesagens = 0" e nenhum ManejoAgro
 * de pesagem no histórico do lote.
 *
 * Idempotente: só mexe em animais com pesagens[] ainda vazio, e não duplica
 * o ManejoAgro se um já existir pra aquele lote/data com essa observação.
 *
 * Run: npx tsx src/scripts/backfillPesagemEntradaCompras.ts
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import { CompraAnimal } from '../models/CompraAnimal'
import { Animal } from '../models/LoteGado'
import { ManejoAgro } from '../models/ManejoAgro'
import { syncPesagemStats } from '../services/animalAgroService'

const MONGO_URI = process.env.MONGO_URI
if (!MONGO_URI) { console.error('MONGO_URI not set'); process.exit(1) }

async function run() {
  await mongoose.connect(MONGO_URI!)
  console.log('Connected')

  const compras = await CompraAnimal.find({ status: 'completa' })
  console.log(`Found ${compras.length} compra(s) completa(s)`)

  let comprasAfetadas = 0
  let animaisAtualizados = 0
  let manejosGerados = 0

  for (const compra of compras) {
    const porLote = new Map<string, { animaisAlvo: mongoose.Types.ObjectId[]; pesagens: Array<{ brinco: string; pesoKg: number }> }>()

    for (const snap of compra.animaisSnapshot) {
      const animal = await Animal.findById(snap.animalId)
      if (!animal) continue
      if (animal.pesagens.length > 0) continue          // já tem pesagem — não mexe
      const pesoEntradaKg = animal.pesoEntradaKg
      if (!pesoEntradaKg || pesoEntradaKg <= 0) continue // nunca informou peso — nada a fazer

      animal.pesagens.push({ data: compra.data, pesoKg: pesoEntradaKg } as any)
      syncPesagemStats(animal)
      await animal.save()
      animaisAtualizados++

      const loteId = String(animal.lote)
      const grupo = porLote.get(loteId) ?? { animaisAlvo: [], pesagens: [] }
      grupo.animaisAlvo.push(animal._id as mongoose.Types.ObjectId)
      grupo.pesagens.push({ brinco: String(animal.brinco), pesoKg: pesoEntradaKg })
      porLote.set(loteId, grupo)
    }

    if (porLote.size === 0) continue
    comprasAfetadas++

    for (const [loteId, grupo] of porLote) {
      const jaExiste = await ManejoAgro.findOne({
        lote: loteId,
        tipoManejo: 'pesagem',
        data: compra.data,
        observacao: /Pesagem de entrada/,
      }).lean()
      if (jaExiste) continue

      await ManejoAgro.create({
        fazenda: compra.fazenda,
        lote: loteId,
        animaisAlvo: grupo.animaisAlvo,
        data: compra.data,
        tipoManejo: 'pesagem',
        insumosUsados: [],
        dadosPesagem: {
          quantidadeAnimais: grupo.pesagens.length,
          pesoTotalKg: grupo.pesagens.reduce((s, p) => s + p.pesoKg, 0),
          pesagens: grupo.pesagens,
        },
        observacao: 'Pesagem de entrada — registrada retroativamente (backfill)',
      })
      manejosGerados++
      console.log(`  Compra ${compra._id} / lote ${loteId}: ManejoAgro de pesagem criado (${grupo.pesagens.length} animal(is))`)
    }
  }

  console.log(
    `Done — ${comprasAfetadas} compra(s) afetada(s), ` +
    `${animaisAtualizados} animal(is) com pesagem preenchida, ` +
    `${manejosGerados} ManejoAgro(s) de pesagem criado(s)`
  )
  await mongoose.disconnect()
}

run().catch(err => { console.error(err); process.exit(1) })
