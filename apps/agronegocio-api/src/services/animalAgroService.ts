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
}

const SORT_WHITELIST = ['brinco', 'categoria', 'dataEntrada', 'pesoEntradaKg', 'status', 'createdAt']

export async function createAnimal(data: CreateAnimalData): Promise<IAnimal> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  const lote = await LoteGado.findById(data.lote).lean()
  if (!lote) throw new NotFoundError('Lote não encontrado')

  return Animal.create(data)
}

export async function listAnimais(filters: ListAnimalFilters = {}) {
  const { fazendaId, loteId, status, categoria, page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = filters
  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (loteId) query.lote = loteId
  if (status) query.status = status
  if (categoria) query.categoria = categoria

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'createdAt'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    Animal.find(query)
      .populate('fazenda', 'nome')
      .populate('lote', 'nome fase')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Animal.countDocuments(query),
  ])

  return { data, total, page, limit }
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

function mapFaseFromCategoria(cat: CategoriaAnimal): string {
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

    // Skip if animal with same brinco already exists in this fazenda
    const existing = await Animal.findOne({ brinco, fazenda: fazendaId }).lean()
    if (existing) {
      result.skipped++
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
        status: 'ativo',
        origem: 'comprado',
      }

      const brincoEletronico = cols[iEID]?.trim()
      if (brincoEletronico) animalData.brincoEletronico = brincoEletronico

      const sisbov = cols[iSisbov]?.trim()
      if (sisbov) animalData.sisbov = sisbov

      const dataNasc = parseDate(cols[iNasc] ?? '')
      if (dataNasc) animalData.dataNascimento = dataNasc

      const valorAquisicao = parseBRNumber(cols[iCustoCpra] ?? '')
      if (valorAquisicao > 0) animalData.valorAquisicao = valorAquisicao

      const situacao = (cols[iSituacao] ?? '').toLowerCase()
      if (situacao === 'morto') animalData.status = 'morto'
      else if (situacao === 'vendido') animalData.status = 'vendido'
      else if (situacao === 'abatido') animalData.status = 'abatido'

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
        await animal.save()
      }

      // Update lote totals
      await LoteGado.findByIdAndUpdate(loteId, {
        $inc: { quantidadeAtual: 1, quantidadeEntrada: 1, pesoEntradaTotalKg: pesoEntradaKg },
      })

      result.imported++
    } catch (err: any) {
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
      const animal = await Animal.findOne({ brinco: { $in: [brinco, String(brinco)] }, fazenda: fazendaId })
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
      await animal.save()
      result.imported++
    } catch (err: any) {
      result.errors.push(`Brinco ${brinco}: ${err.message}`)
    }
  }

  return result
}
