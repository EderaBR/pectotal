/**
 * Reconciliação: recalcula LoteGado.quantidadeAtual a partir da contagem
 * real de Animal com status='ativo' por lote (fonte da verdade), corrigindo
 * o desvio acumulado por fluxos que nunca decrementaram esse contador —
 * venda (antes da correção em vendaAnimalService.createVenda) e mortalidade
 * (que ainda hoje não decrementa; fora do escopo desta migration).
 *
 * Também finaliza automaticamente qualquer lote 'ativo' que já esteja com 0
 * animais ativos — não faz sentido um lote continuar ativo vazio.
 *
 * Run: npx tsx src/scripts/backfillLoteQuantidadeAtual.ts
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import { LoteGado, Animal } from '../models/LoteGado'

const MONGO_URI = process.env.MONGO_URI
if (!MONGO_URI) { console.error('MONGO_URI not set'); process.exit(1) }

async function run() {
  await mongoose.connect(MONGO_URI!)
  console.log('Connected')

  const contagens = await Animal.aggregate([
    { $match: { status: 'ativo' } },
    { $group: { _id: '$lote', qtd: { $sum: 1 } } },
  ])
  const qtdPorLote = new Map<string, number>()
  for (const c of contagens) qtdPorLote.set(String(c._id), c.qtd)

  const lotes = await LoteGado.find({})
  console.log(`Found ${lotes.length} lote(s)`)

  let corrigidos = 0
  let finalizados = 0

  for (const lote of lotes) {
    const real = qtdPorLote.get(String(lote._id)) ?? 0
    if (lote.quantidadeAtual !== real) {
      console.log(`  Lote ${lote._id} (${lote.nome}): quantidadeAtual ${lote.quantidadeAtual} → ${real}`)
      lote.quantidadeAtual = real
      corrigidos++
    }
    if (real === 0 && lote.status === 'ativo') {
      console.log(`  Lote ${lote._id} (${lote.nome}): finalizado automaticamente (0 animais ativos)`)
      lote.status = 'finalizado'
      lote.ativo = false
      if (!lote.dataSaida) lote.dataSaida = new Date()
      finalizados++
    }
    if (lote.isModified()) await lote.save()
  }

  console.log(`Done — ${corrigidos} lote(s) com quantidadeAtual corrigido, ${finalizados} lote(s) finalizado(s) automaticamente`)
  await mongoose.disconnect()
}

run().catch(err => { console.error(err); process.exit(1) })
