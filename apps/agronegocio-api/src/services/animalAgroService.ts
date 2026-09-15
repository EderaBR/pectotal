import mongoose from 'mongoose'
import { Animal, IAnimal, CategoriaAnimal } from '../models/LoteGado'
import { LoteGado } from '../models/LoteGado'
import { Fazenda } from '../models/Fazenda'
import { ManejoAgro } from '../models/ManejoAgro'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

// UA factors by category (1 UA = 450 kg body weight equivalent)
const UA_FACTOR: Record<CategoriaAnimal, number> = {
  boi:     1.0,
  vaca:    0.9,
  novilho: 0.75,
  novilha: 0.75,
  garrote: 0.6,
  touro:   1.2,
  bezerro: 0.25,
  bezerra: 0.25,
}

export interface CreateAnimalData {
  lote: string
  fazenda: string
  brinco: number
  brincoEletronico?: string
  nome?: string
  sexo: 'M' | 'F'
  raca: string
  categoria: CategoriaAnimal
  dataNascimento?: Date
  dataEntrada: Date
  pesoEntradaKg?: number
  expectativaPesoCompraKg?: number
  valorAquisicao?: number
  foto?: string
  origem?: 'proprio' | 'comprado' | 'arrendado'
  criadoPor: string
}

export interface UpdateAnimalData {
  lote?: string
  brincoEletronico?: string
  nome?: string
  raca?: string
  categoria?: CategoriaAnimal
  dataNascimento?: Date
  pesoEntradaKg?: number
  valorAquisicao?: number
  foto?: string
  status?: 'ativo' | 'morto' | 'vendido' | 'abatido'
  dataSaida?: Date
  pesoSaidaKg?: number
  valorVenda?: number
}

export interface ListAnimalFilters {
  fazendaId?: string
  loteId?: string
  status?: string
  categoria?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
  gmdMin?: number
  gmdMax?: number
  pesoAtualMin?: number
  pesoAtualMax?: number
  pesoInicialMin?: number
  pesoInicialMax?: number
  duracaoMin?: number
  duracaoMax?: number
}

const SORT_WHITELIST = ['brinco', 'categoria', 'dataEntrada', 'pesoEntradaKg', 'pesoAtualKg', 'pesoInicialKg', 'gmdTotalKg', 'duracaoPesagemDias', 'status', 'createdAt']

// Sentinela para "sem data de saída" nas comparações de intervalo abaixo.
const MAX_DATE = new Date('9999-12-31')

/**
 * Decrementa quantidadeAtual do(s) lote(s) de origem depois que animais saem
 * (venda, mortalidade, abate) e finaliza automaticamente qualquer lote que
 * fique sem nenhum animal ativo — não faz sentido um lote continuar 'ativo'
 * com 0 animais. Best-effort por lote: usado dentro de operações que já são
 * "melhor esforço" (não deve bloquear a operação principal por causa disso).
 */
export async function ajustarLotesAposSaida(
  animaisPorLote: Map<string, number>,
  dataSaida: Date
): Promise<void> {
  for (const [loteId, qtd] of animaisPorLote) {
    try {
      await LoteGado.findByIdAndUpdate(loteId, { $inc: { quantidadeAtual: -qtd } })

      const restantesAtivos = await Animal.countDocuments({ lote: loteId, status: 'ativo' })
      if (restantesAtivos === 0) {
        await LoteGado.findOneAndUpdate(
          { _id: loteId, status: 'ativo' },
          { $set: { status: 'finalizado', ativo: false, dataSaida } }
        )
      }
    } catch (_) { /* best-effort, por lote */ }
  }
}

/**
 * Verifica se o brinco já está ocupado por OUTRO animal na mesma fazenda durante
 * o período informado (dataEntrada → dataSaida). Compara datas em vez de apenas o
 * status atual porque: (1) brincos físicos são reaproveitados — um animal antigo
 * inativo não pode bloquear um novo animal que chegou depois dele sair; (2)
 * lançamentos podem ser retroativos, então o status "no momento" nem sempre
 * reflete quem estava com o brinco em uma data passada.
 * Lança ValidationError em caso de conflito.
 */
export async function checkBrincoDisponivel(
  brinco: number,
  fazendaId: string,
  dataEntrada: Date,
  dataSaida?: Date,
  excludeAnimalId?: string
): Promise<void> {
  const query: Record<string, unknown> = {
    brinco,
    fazenda: fazendaId,
    dataEntrada: { $lt: dataSaida ?? MAX_DATE },
    $or: [
      { dataSaida: { $exists: false } },
      { dataSaida: null },
      { dataSaida: { $gt: dataEntrada } },
    ],
  }
  if (excludeAnimalId) query._id = { $ne: excludeAnimalId }

  const conflito = await Animal.findOne(query).select('_id status dataEntrada dataSaida').lean()
  if (conflito) {
    throw new ValidationError(
      `Brinco ${brinco} já está em uso nesta fazenda no período informado ` +
      `(animal ${conflito._id}, status "${conflito.status}", entrada ${new Date(conflito.dataEntrada).toLocaleDateString('pt-BR')}` +
      `${conflito.dataSaida ? `, saída ${new Date(conflito.dataSaida).toLocaleDateString('pt-BR')}` : ''})`
    )
  }
}

export function syncPesagemStats(animal: any) {
  const p: Array<{ data: Date; pesoKg: number }> = animal.pesagens
  if (!p.length) return
  animal.pesoInicialKg = p[0].pesoKg
  animal.pesoAtualKg   = p[p.length - 1].pesoKg
  if (p.length >= 2) {
    const dias = Math.round((new Date(p[p.length - 1].data).getTime() - new Date(p[0].data).getTime()) / 86400000)
    animal.duracaoPesagemDias = dias
    animal.gmdTotalKg = dias > 0 ? (p[p.length - 1].pesoKg - p[0].pesoKg) / dias : 0
  }
}

export async function createAnimal(data: CreateAnimalData): Promise<IAnimal> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  const lote = await LoteGado.findById(data.lote).lean()
  if (!lote) throw new NotFoundError('Lote não encontrado')

  await checkBrincoDisponivel(data.brinco, data.fazenda, data.dataEntrada)

  try {
    return await Animal.create(data)
  } catch (err: any) {
    // Rede de segurança: race condition entre a checagem acima e o insert, pega
    // pelo índice único parcial do banco (status: 'ativo').
    if (err?.code === 11000) {
      throw new ValidationError(`Brinco ${data.brinco} já está em uso por um animal ativo nesta fazenda`)
    }
    throw err
  }
}

export async function listAnimais(filters: ListAnimalFilters = {}) {
  const {
    fazendaId, loteId, status, categoria,
    page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc',
    gmdMin, gmdMax, pesoAtualMin, pesoAtualMax, pesoInicialMin, pesoInicialMax, duracaoMin, duracaoMax,
  } = filters
  const { Types } = mongoose
  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = new Types.ObjectId(fazendaId)
  if (loteId) query.lote = new Types.ObjectId(loteId)
  if (status) query.status = status
  if (categoria) query.categoria = categoria

  function rangeFilter(min: number | undefined, max: number | undefined) {
    if (min === undefined && max === undefined) return undefined
    const f: Record<string, number> = {}
    if (min !== undefined) f.$gte = min
    if (max !== undefined) f.$lte = max
    return f
  }
  const gmdF    = rangeFilter(gmdMin, gmdMax)
  const pAtualF = rangeFilter(pesoAtualMin, pesoAtualMax)
  const pInicF  = rangeFilter(pesoInicialMin, pesoInicialMax)
  const durF    = rangeFilter(duracaoMin, duracaoMax)
  if (gmdF)    query.gmdTotalKg         = gmdF
  if (pAtualF) query.pesoAtualKg        = pAtualF
  if (pInicF)  query.pesoInicialKg      = pInicF
  if (durF)    query.duracaoPesagemDias = durF

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'createdAt'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total, [agg]] = await Promise.all([
    Animal.find(query)
      .populate('fazenda', 'nome')
      .populate('lote', 'nome fase')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Animal.countDocuments(query),
    Animal.aggregate([
      { $match: query },
      { $group: {
        _id: null,
        // Cai pra pesoEntradaKg quando ainda não há pesagem registrada —
        // mesmo fallback já usado na exibição por linha (pesoUltimoAnimal
        // no frontend), senão o resumo fica em branco logo após uma compra,
        // antes do primeiro manejo de pesagem.
        avgPesoAtualKg: { $avg: { $ifNull: ['$pesoAtualKg', '$pesoEntradaKg'] } },
        avgGmdTotalKg:  { $avg: '$gmdTotalKg' },
        // Referência histórica fixa: sempre o peso de entrada, mesmo depois
        // que o animal já foi pesado várias vezes — não se confunde com
        // avgPesoAtualKg, que passa a refletir o peso mais recente assim que
        // a primeira pesagem é registrada.
        avgPesoEntradaKg: { $avg: '$pesoEntradaKg' },
      }},
    ]),
  ])

  const summary = agg
    ? {
        avgPesoAtualKg:   agg.avgPesoAtualKg ?? null,
        avgGmdTotalKg:    agg.avgGmdTotalKg ?? null,
        avgPesoEntradaKg: agg.avgPesoEntradaKg ?? null,
      }
    : { avgPesoAtualKg: null, avgGmdTotalKg: null, avgPesoEntradaKg: null }

  return { data, total, page, limit, summary }
}

export async function getAnimalById(id: string) {
  const animal = await Animal.findById(id)
    .populate('fazenda', 'nome')
    .populate('lote', 'nome fase')
    .lean()
  if (!animal) throw new NotFoundError('Animal não encontrado')
  return animal
}

export async function updateAnimal(id: string, data: UpdateAnimalData) {
  if (data.lote) {
    const lote = await LoteGado.findById(data.lote).lean()
    if (!lote) throw new NotFoundError('Lote não encontrado')
  }

  const animal = await Animal.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  )
    .populate('fazenda', 'nome')
    .populate('lote', 'nome fase')
  if (!animal) throw new NotFoundError('Animal não encontrado')
  return animal
}

export async function addPesagem(
  id: string,
  pesagem: { data: Date; pesoKg: number; responsavel?: string }
) {
  const animal = await Animal.findById(id)
  if (!animal) throw new NotFoundError('Animal não encontrado')

  // Calculate GMD since last pesagem
  let gmdDesdeAnterior: number | undefined
  if (animal.pesagens.length > 0) {
    const ultima = animal.pesagens[animal.pesagens.length - 1]
    const dias = (pesagem.data.getTime() - new Date(ultima.data).getTime()) / (1000 * 86400)
    if (dias > 0) {
      gmdDesdeAnterior = (pesagem.pesoKg - ultima.pesoKg) / dias
    }
  }

  animal.pesagens.push({ ...pesagem, gmdDesdeAnterior } as any)
  syncPesagemStats(animal)
  await animal.save()

  // Auto-create a ManejoAgro record so the weighing appears in the farm's manejo history
  await ManejoAgro.create({
    fazenda: animal.fazenda,
    lote: animal.lote,
    animaisAlvo: [animal._id],
    data: pesagem.data,
    tipoManejo: 'pesagem',
    insumosUsados: [],
    dadosPesagem: {
      quantidadeAnimais: 1,
      pesoTotalKg: pesagem.pesoKg,
      pesagens: [{ brinco: String(animal.brinco), pesoKg: pesagem.pesoKg }],
    },
    responsavel: pesagem.responsavel,
  })

  return animal
}

export async function calcUAFazenda(fazendaId: string): Promise<number> {
  const animais = await Animal.find({ fazenda: fazendaId, status: 'ativo' }).lean()
  return animais.reduce((sum, a) => sum + (UA_FACTOR[a.categoria] ?? 1.0), 0)
}

export async function deleteAnimal(id: string): Promise<void> {
  const animal = await Animal.findById(id)
  if (!animal) throw new NotFoundError('Animal não encontrado')
  await animal.deleteOne()
}

// ── CSV Import ────────────────────────────────────────────────────────────────

function parseCSVLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      fields.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  fields.push(current)
  return fields
}

function parseBRNumber(s: string): number {
  if (!s || s === '' || s === '0') return 0
  // Remove thousand separators (dots), replace decimal comma with dot
  const clean = s.replace(/\./g, '').replace(',', '.')
  const n = parseFloat(clean)
  return isNaN(n) ? 0 : n
}

function mapCategoria(csvCat: string): CategoriaAnimal {
  const lower = csvCat.toLowerCase()
  if (lower.startsWith('garrote')) return 'garrote'
  if (lower.startsWith('novilho')) return 'novilho'
  if (lower.startsWith('novilha')) return 'novilha'
  if (lower.startsWith('bezerro') || lower === 'bezerros') return 'bezerro'
  if (lower.startsWith('bezerra')) return 'bezerra'
  if (lower.startsWith('touro') || lower === 'touros') return 'touro'
  if (lower.startsWith('vaca') || lower === 'vacas') return 'vaca'
  if (lower.startsWith('boi') || lower === 'bois') return 'boi'
  return 'novilho'
}

export function mapFaseFromCategoria(cat: CategoriaAnimal): string {
  if (cat === 'bezerro' || cat === 'bezerra') return 'cria'
  if (cat === 'garrote') return 'recria'
  if (cat === 'novilho' || cat === 'novilha') return 'recria'
  if (cat === 'boi') return 'engorda'
  if (cat === 'vaca' || cat === 'touro') return 'reproducao'
  return 'recria'
}

function parseDate(s: string): Date | undefined {
  if (!s || s.trim() === '') return undefined
  // Handles YYYY-MM-DD and DD/MM/YYYY HH:MM
  if (s.includes('/')) {
    const [datePart] = s.split(' ')
    const [d, m, y] = datePart.split('/')
    if (d && m && y) return new Date(`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`)
    return undefined
  }
  const d = new Date(s)
  return isNaN(d.getTime()) ? undefined : d
}

export interface ImportResult {
  imported: number
  skipped: number
  errors: string[]
}

export interface PesagemImportResult {
  imported: number
  skipped: number    // already has pesagem on that date
  notFound: number   // no animal with that brinco in this fazenda
  errors: string[]
}

// loteMapping: csvLoteName → existing loteId  OR  'new' (create)
export async function importAnimaisCSV(
  fazendaId: string,
  csvContent: string,
  criadoPorId: string,
  loteMapping: Record<string, string>  // csvName → loteId or 'new'
): Promise<ImportResult> {
  const fazenda = await Fazenda.findById(fazendaId).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  const lines = csvContent.split(/\r?\n/).filter(l => l.trim() !== '')
  if (lines.length < 2) return { imported: 0, skipped: 0, errors: ['CSV sem dados'] }

  const headers = parseCSVLine(lines[0])
  const idx = (name: string) => headers.indexOf(name)

  // Column indices
  const iSexo      = idx('Sexo')
  const iNumero    = idx('Número')
  const iEID       = idx('EID')
  const iLote      = idx('Lote')
  const iLoteDe    = idx('No Lote Desde')
  const iCustoCpra = idx('Custo de Compra')
  const iPeso      = idx('Peso')
  const iData      = idx('Data')
  const iCategoria = idx('Categoria')
  const iRaca      = idx('Raça')
  const iNasc      = idx('Nascimento')
  const iSituacao  = idx('Situação')
  const iSisbov    = idx('SISBOV')
  const iPesoCompra = idx('Peso de Compra')
  const iArea      = idx('Área')
  const iPiquete   = idx('Piquete')

  const result: ImportResult = { imported: 0, skipped: 0, errors: [] }
  const loteCache: Record<string, string> = {}  // loteName → loteId

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i])
    if (cols.length < 5) continue

    const brincoRaw = cols[iNumero]?.trim()
    const brinco = brincoRaw ? parseInt(brincoRaw, 10) : NaN
    if (!brincoRaw || isNaN(brinco)) {
      result.errors.push(`Linha ${i + 1}: número de brinco inválido ou vazio — ignorado`)
      continue
    }

    try {
      const loteName = cols[iLote]?.trim() || 'Sem Lote'
      const categoria = mapCategoria(cols[iCategoria] ?? '')
      const sexo = (cols[iSexo] ?? '').toLowerCase().startsWith('f') ? 'F' : 'M'
      const dataEntrada = parseDate(cols[iLoteDe]) ?? new Date()
      const pesoPesagem = parseBRNumber(cols[iPeso] ?? '')
      const dataPesagem = parseDate(cols[iData] ?? '')
      const pesoCompra  = parseBRNumber(cols[iPesoCompra] ?? '')
      const pesoEntradaKg = pesoCompra > 0 ? pesoCompra : (pesoPesagem > 0 ? pesoPesagem : 0)

      const situacao = (cols[iSituacao] ?? '').toLowerCase()
      const statusInicial: 'ativo' | 'morto' | 'vendido' | 'abatido' =
        situacao === 'morto' ? 'morto' :
        situacao === 'vendido' ? 'vendido' :
        situacao === 'abatido' ? 'abatido' : 'ativo'
      // Se a linha já chega com situação terminal, registra dataSaida (aproximada
      // pela data da pesagem da linha, senão a própria entrada) — sem isso a
      // checagem de disponibilidade de brinco abaixo não tem o que comparar.
      const dataSaidaInicial = statusInicial !== 'ativo' ? (dataPesagem ?? dataEntrada) : undefined

      // Checa se o brinco está livre no período — considera sobreposição de datas,
      // não só o status atual, pois brincos físicos são reaproveitados.
      await checkBrincoDisponivel(brinco, fazendaId, dataEntrada, dataSaidaInicial)

      // Resolve lote from mapping
      if (!loteCache[loteName]) {
        const mapped = loteMapping[loteName]
        if (!mapped) {
          result.errors.push(`Linha ${i + 1}: lote "${loteName}" sem mapeamento — ignorado`)
          continue
        }
        if (mapped === 'new') {
          const newLote = await LoteGado.create({
            nome: loteName,
            fazenda: fazendaId,
            fase: mapFaseFromCategoria(categoria),
            categoria,
            dataEntrada,
            quantidadeEntrada: 0,
            quantidadeAtual: 0,
            pesoEntradaTotalKg: 0,
            criadoPor: criadoPorId,
          })
          loteCache[loteName] = String(newLote._id)
        } else {
          loteCache[loteName] = mapped  // existing lote ID
        }
      }
      const loteId = loteCache[loteName]

      const animalData: any = {
        lote: loteId,
        fazenda: fazendaId,
        brinco,
        sexo,
        raca: cols[iRaca]?.trim() || 'Não informado',
        categoria,
        dataEntrada,
        pesoEntradaKg,
        criadoPor: criadoPorId,
        status: statusInicial,
        origem: 'comprado',
      }
      if (dataSaidaInicial) animalData.dataSaida = dataSaidaInicial

      const brincoEletronico = cols[iEID]?.trim()
      if (brincoEletronico) animalData.brincoEletronico = brincoEletronico

      const sisbov = cols[iSisbov]?.trim()
      if (sisbov) animalData.sisbov = sisbov

      const dataNasc = parseDate(cols[iNasc] ?? '')
      if (dataNasc) animalData.dataNascimento = dataNasc

      const valorAquisicao = parseBRNumber(cols[iCustoCpra] ?? '')
      if (valorAquisicao > 0) animalData.valorAquisicao = valorAquisicao

      // Create the animal
      const animal = await Animal.create(animalData)

      // Add current pesagem if different from entry weight
      if (pesoPesagem > 0 && dataPesagem && pesoPesagem !== pesoEntradaKg) {
        let gmdDesdeAnterior: number | undefined
        const dias = (dataPesagem.getTime() - dataEntrada.getTime()) / (1000 * 86400)
        if (dias > 0 && pesoEntradaKg > 0) {
          gmdDesdeAnterior = (pesoPesagem - pesoEntradaKg) / dias
        }
        animal.pesagens.push({ data: dataPesagem, pesoKg: pesoPesagem, gmdDesdeAnterior } as any)
        syncPesagemStats(animal)
        await animal.save()
      }

      // Update lote totals
      await LoteGado.findByIdAndUpdate(loteId, {
        $inc: { quantidadeAtual: 1, quantidadeEntrada: 1, pesoEntradaTotalKg: pesoEntradaKg },
      })

      result.imported++
    } catch (err: any) {
      if (err instanceof ValidationError) result.skipped++
      result.errors.push(`Linha ${i + 1} (brinco ${brinco}): ${err.message}`)
    }
  }

  return result
}

// ── Pesagem Import ─────────────────────────────────────────────────────────────
// CSV format: ID,Gênero,Número,EID,Peso,GMD,GMD Geral,Observação
// Matches animals by brinco (Número column) within the fazenda.

export async function importPesagemCSV(
  fazendaId: string,
  csvContent: string,
  dataPesagem: Date
): Promise<PesagemImportResult> {
  const fazenda = await Fazenda.findById(fazendaId).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  const lines = csvContent.split(/\r?\n/).filter(l => l.trim() !== '')
  if (lines.length < 2) return { imported: 0, skipped: 0, notFound: 0, errors: ['CSV sem dados'] }

  const headers = parseCSVLine(lines[0])
  const idx = (name: string) => headers.indexOf(name)

  const iNumero = idx('Número')
  const iPeso   = idx('Peso')

  if (iNumero === -1 || iPeso === -1) {
    throw new ValidationError('CSV inválido: colunas "Número" e "Peso" são obrigatórias')
  }

  const result: PesagemImportResult = { imported: 0, skipped: 0, notFound: 0, errors: [] }

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i])
    if (cols.length < 2) continue

    const brincoRaw = cols[iNumero]?.trim()
    const brinco = brincoRaw ? parseInt(brincoRaw, 10) : NaN
    if (!brincoRaw || isNaN(brinco)) continue

    const pesoRaw = cols[iPeso]?.trim()
    const pesoKg = pesoRaw ? parseBRNumber(pesoRaw) : NaN
    if (!pesoRaw || isNaN(pesoKg) || pesoKg <= 0) {
      result.errors.push(`Brinco ${brinco}: peso inválido "${pesoRaw}"`)
      continue
    }

    try {
      // Restrito ao animal ATIVO com esse brinco: como o número é reaproveitado,
      // pode haver registros antigos (vendido/morto/abatido) com o mesmo brinco
      // nesta fazenda — a pesagem deve valer para quem está com o brinco agora.
      const animal = await Animal.findOne({
        brinco: { $in: [brinco, String(brinco)] },
        fazenda: fazendaId,
        status: 'ativo',
      })
      if (!animal) { result.notFound++; continue }

      // Skip if animal already has a pesagem on the same calendar day
      const alreadyExists = animal.pesagens.some(
        p => new Date(p.data).toDateString() === dataPesagem.toDateString()
      )
      if (alreadyExists) { result.skipped++; continue }

      // Calculate GMD since last pesagem
      let gmdDesdeAnterior: number | undefined
      if (animal.pesagens.length > 0) {
        const ultima = animal.pesagens[animal.pesagens.length - 1]
        const dias = (dataPesagem.getTime() - new Date(ultima.data).getTime()) / (1000 * 86400)
        if (dias > 0) gmdDesdeAnterior = (pesoKg - ultima.pesoKg) / dias
      }

      animal.pesagens.push({ data: dataPesagem, pesoKg, gmdDesdeAnterior } as any)
      syncPesagemStats(animal)
      await animal.save()
      result.imported++
    } catch (err: any) {
      result.errors.push(`Brinco ${brinco}: ${err.message}`)
    }
  }

  return result
}

export async function moverAnimaisParaLote(data: {
  animalIds: string[]
  loteId: string
  observacao?: string
  criadoPorId: string
}) {
  const { Types } = mongoose
  const loteDestino = await LoteGado.findById(data.loteId).lean()
  if (!loteDestino) throw new NotFoundError('Lote de destino não encontrado')

  const animals = await Animal.find({ _id: { $in: data.animalIds } }).select('fazenda lote')
  if (!animals.length) throw new NotFoundError('Nenhum animal encontrado')

  // tally source lotes for count adjustments
  const sourceDeltas = new Map<string, number>()
  for (const a of animals) {
    const src = a.lote.toString()
    sourceDeltas.set(src, (sourceDeltas.get(src) ?? 0) + 1)
  }

  await Animal.updateMany({ _id: { $in: data.animalIds } }, { $set: { lote: new Types.ObjectId(data.loteId) } })

  for (const [loteId, count] of sourceDeltas) {
    await LoteGado.findByIdAndUpdate(loteId, { $inc: { quantidadeAtual: -count } })
  }
  await LoteGado.findByIdAndUpdate(data.loteId, { $inc: { quantidadeAtual: animals.length } })

  await ManejoAgro.create({
    fazenda: animals[0].fazenda,
    lote: new Types.ObjectId(data.loteId),
    animaisAlvo: data.animalIds.map(id => new Types.ObjectId(id)),
    data: new Date(),
    tipoManejo: 'outro',
    observacao: data.observacao ?? `Transferência para lote ${loteDestino.nome}`,
    criadoPor: new Types.ObjectId(data.criadoPorId),
  })

  return { moved: animals.length }
}
