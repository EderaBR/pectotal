/**
 * Best-effort backfill: preenche animaisSnapshot[].loteId/loteNome em vendas
 * criadas antes desse campo existir (ver models/VendaAnimal.ts).
 *
 * Usa o lote ATUAL de cada animal — não necessariamente o lote em que ele
 * estava no momento da venda. Se o animal foi movido de lote depois da
 * venda, o valor gravado aqui fica impreciso (não há como recuperar o lote
 * histórico real, essa informação nunca foi capturada antes desse campo
 * existir). Animais já excluídos do banco são pulados e reportados.
 *
 * Run: npx tsx src/scripts/backfillVendaLoteSnapshot.ts
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import { VendaAnimal } from '../models/VendaAnimal'
import { Animal, LoteGado } from '../models/LoteGado'

const MONGO_URI = process.env.MONGO_URI
if (!MONGO_URI) { console.error('MONGO_URI not set'); process.exit(1) }

async function run() {
  await mongoose.connect(MONGO_URI!)
  console.log('Connected')

  // Casa vendas com PELO MENOS UM animal no snapshot sem loteNome ainda
  const vendas = await VendaAnimal.find({ 'animaisSnapshot.loteNome': { $exists: false } })
  console.log(`Found ${vendas.length} venda(s) com animal(is) no snapshot sem loteNome`)

  if (vendas.length === 0) {
    await mongoose.disconnect()
    return
  }

  // Coleta todos os animalIds referenciados nesses snapshots, sem duplicar
  const animalIds = new Set<string>()
  for (const venda of vendas) {
    for (const snap of venda.animaisSnapshot) {
      if (!snap.loteNome) animalIds.add(String(snap.animalId))
    }
  }

  const animais = await Animal.find({ _id: { $in: [...animalIds] } }).select('lote').lean()
  const loteIdPorAnimal = new Map<string, string>()
  for (const a of animais) {
    if (a.lote) loteIdPorAnimal.set(String(a._id), String(a.lote))
  }

  const loteIds = [...new Set(loteIdPorAnimal.values())]
  const lotes = await LoteGado.find({ _id: { $in: loteIds } }).select('nome').lean()
  const nomePorLote = new Map<string, string>()
  for (const l of lotes) nomePorLote.set(String(l._id), l.nome)

  let vendasAtualizadas = 0
  let snapshotsPreenchidos = 0
  let animaisNaoEncontrados = 0

  for (const venda of vendas) {
    let mudou = false
    for (const snap of venda.animaisSnapshot) {
      if (snap.loteNome) continue
      const loteId = loteIdPorAnimal.get(String(snap.animalId))
      if (!loteId) {
        animaisNaoEncontrados++
        console.warn(`  Venda ${venda._id}: animal ${snap.animalId} (brinco ${snap.brinco}) não encontrado — pulado`)
        continue
      }
      const nome = nomePorLote.get(loteId)
      if (!nome) continue
      snap.loteId = new mongoose.Types.ObjectId(loteId) as any
      snap.loteNome = nome
      snapshotsPreenchidos++
      mudou = true
    }
    if (mudou) {
      await venda.save()
      vendasAtualizadas++
    }
  }

  console.log(
    `Done — ${vendasAtualizadas} venda(s) atualizada(s), ` +
    `${snapshotsPreenchidos} animal(is) no snapshot preenchido(s), ` +
    `${animaisNaoEncontrados} animal(is) não encontrado(s) (ex.: excluído)`
  )
  await mongoose.disconnect()
}

run().catch(err => { console.error(err); process.exit(1) })
