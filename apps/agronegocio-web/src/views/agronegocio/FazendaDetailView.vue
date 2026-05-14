<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'
import { useFazendaDefaultStore } from '../../stores/fazendaDefault'

const defaultStore = useFazendaDefaultStore()

const route = useRoute()
const router = useRouter()
const fazendaId = route.params.id as string

// Section driven by route param instead of local tab state
const secao = computed(() => (route.params.secao as string) || 'lotes')

// ── Labels ──────────────────────────────────────────────────────────────────
const FASE_LABELS: Record<string, string> = {
  cria: 'Cria', recria: 'Recria', engorda: 'Engorda', terminacao: 'Terminação', reproducao: 'Reprodução'
}
const CAT_LABELS: Record<string, string> = {
  bezerro: 'Bezerro', bezerra: 'Bezerra', garrote: 'Garrote', novilho: 'Novilho',
  novilha: 'Novilha', touro: 'Touro', vaca: 'Vaca', boi: 'Boi'
}
const TIPO_MANEJO_LABELS: Record<string, string> = {
  vacinacao: 'Vacinação', vermifugacao: 'Vermifugação', carrapaticida: 'Carrapaticida',
  exame_sanitario: 'Exame Sanitário', tratamento: 'Tratamento',
  inseminacao: 'Inseminação', diagnostico_gestacao: 'Diagnóstico de Gestação',
  parto: 'Parto', desmama: 'Desmama', monta_natural: 'Monta Natural',
  suplementacao: 'Suplementação', mineralizacao: 'Mineralização', troca_pasto: 'Troca de Pasto',
  pesagem: 'Pesagem',
  entrada_lote: 'Entrada de Lote', saida_abate: 'Saída p/ Abate', saida_venda: 'Saída p/ Venda',
  transferencia_area: 'Transferência de Área', mortalidade: 'Mortalidade', outro: 'Outro',
}
const NATUREZA_LABELS: Record<string, string> = {
  farmacia: 'Farmácia', nutricional: 'Nutricional', nutricional_acabado: 'Nutricional Acabado', reproducao: 'Reprodução', outro: 'Outro'
}

// ── State ────────────────────────────────────────────────────────────────────
// activeTab removed — secao is derived from route.params.secao above

interface Fazenda {
  _id: string; nome: string; grupoAgro?: { nome: string }; areaTotal?: number
  epocasClimaticas?: { aguas: number[]; seca: number[]; transicaoAguaSeca: number[]; transicaoSecaAgua: number[] }
}
const fazenda = ref<Fazenda | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)

// ── Lotes ────────────────────────────────────────────────────────────────────
interface LoteGado {
  _id: string; nome: string; fase: string; categoria: string; status: string
  quantidadeAtual: number; pesoEntradaTotalKg: number; pesoAtualTotalKg?: number
  area?: { _id: string; nome: string } | null
}
const lotes = ref<LoteGado[]>([])
const lotesTotal = ref(0)
const lotePage = ref(1)
const loteLimit = ref(20)
const lotesLoading = ref(false)
const loteFaseFilter = ref('')
const loteStatusFilter = ref('ativo')
const loteSortBy = ref('dataEntrada')
const loteSortOrder = ref<'asc'|'desc'>('desc')
const showLoteModal = ref(false)
const loteForm = ref({ nome: '', fase: 'engorda', categoria: 'novilho', dataEntrada: '', quantidadeEntrada: 1, pesoEntradaTotalKg: 0 })
const loteSubmitting = ref(false)

const showMoverAreaModal = ref(false)
const moverAreaLote = ref<LoteGado | null>(null)
const novaAreaId = ref<string | null>(null)

const loteTotalPages   = computed(() => Math.ceil(lotesTotal.value / loteLimit.value))
const loteVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, lotePage.value - 2); i <= Math.min(loteTotalPages.value, lotePage.value + 2); i++) pages.push(i)
  return pages
})
function goLotePage(n: number) { lotePage.value = n; fetchLotes() }
function setLoteSort(f: string) {
  if (loteSortBy.value === f) loteSortOrder.value = loteSortOrder.value === 'asc' ? 'desc' : 'asc'
  else { loteSortBy.value = f; loteSortOrder.value = 'asc' }
  lotePage.value = 1; fetchLotes()
}
function loteSortIcon(f: string) { return loteSortBy.value === f ? (loteSortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function clearLoteFilters() { loteFaseFilter.value = ''; loteStatusFilter.value = ''; lotePage.value = 1; fetchLotes() }
watch(loteLimit, () => { lotePage.value = 1; fetchLotes() })

async function fetchLotes() {
  lotesLoading.value = true
  const q = new URLSearchParams({ fazendaId, page: String(lotePage.value), limit: String(loteLimit.value), sortBy: loteSortBy.value, sortOrder: loteSortOrder.value })
  if (loteFaseFilter.value) q.set('fase', loteFaseFilter.value)
  if (loteStatusFilter.value) q.set('status', loteStatusFilter.value)
  const res = await apiFetch<{ data: LoteGado[]; total: number }>(`/lotes?${q}`)
  lotes.value = res.data; lotesTotal.value = res.total
  lotesLoading.value = false
}

watch([loteFaseFilter, loteStatusFilter], () => { lotePage.value = 1; fetchLotes() })

async function submitLote() {
  loteSubmitting.value = true
  try {
    await apiFetch('/lotes', {
      method: 'POST',
      body: JSON.stringify({ ...loteForm.value, fazenda: fazendaId }),
    })
    showLoteModal.value = false
    loteForm.value = { nome: '', fase: 'engorda', categoria: 'novilho', dataEntrada: '', quantidadeEntrada: 1, pesoEntradaTotalKg: 0 }
    await fetchLotes()
  } catch (e: any) { alert(e.message) }
  finally { loteSubmitting.value = false }
}

async function moverArea() {
  if (!moverAreaLote.value) return
  try {
    await apiFetch(`/lotes/${moverAreaLote.value._id}/mover-area`, {
      method: 'POST',
      body: JSON.stringify({ areaId: novaAreaId.value }),
    })
    showMoverAreaModal.value = false
    await fetchLotes()
  } catch (e: any) { alert(e.message) }
}

// ── Animais ──────────────────────────────────────────────────────────────────
interface Animal {
  _id: string; brinco: number; sexo: string; raca: string; categoria: string
  status: string; pesoEntradaKg: number; lote?: { nome: string }
  pesagens: Array<{ data: string; pesoKg: number }>
}
const animais = ref<Animal[]>([])
const animaisTotal = ref(0)
const animaisPage = ref(1)
const animaisLimit = ref(20)
const animaisLoading = ref(false)
const animaisLoteFilter = ref('')
const animaisStatusFilter = ref('ativo')
const animaisSortBy = ref('brinco')
const animaisSortOrder = ref<'asc'|'desc'>('asc')

const animaisTotalPages   = computed(() => Math.ceil(animaisTotal.value / animaisLimit.value))
const animaisVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, animaisPage.value - 2); i <= Math.min(animaisTotalPages.value, animaisPage.value + 2); i++) pages.push(i)
  return pages
})
function goAnimaisPage(n: number) { animaisPage.value = n; fetchAnimais() }
function setAnimaisSort(f: string) {
  if (animaisSortBy.value === f) animaisSortOrder.value = animaisSortOrder.value === 'asc' ? 'desc' : 'asc'
  else { animaisSortBy.value = f; animaisSortOrder.value = 'asc' }
  animaisPage.value = 1; fetchAnimais()
}
function animaisSortIcon(f: string) { return animaisSortBy.value === f ? (animaisSortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function clearAnimaisFilters() { animaisLoteFilter.value = ''; animaisStatusFilter.value = ''; animaisPage.value = 1; fetchAnimais() }
watch(animaisLimit, () => { animaisPage.value = 1; fetchAnimais() })

const showAnimalModal = ref(false)
const animalForm = ref({
  lote: '', brinco: 0, sexo: 'M', raca: '', categoria: 'novilho',
  dataEntrada: '', expectativaPesoCompraKg: 0, origem: 'comprado',
})
const animalSubmitting = ref(false)

async function submitAnimal() {
  animalSubmitting.value = true
  try {
    await apiFetch('/animais-agro', {
      method: 'POST',
      body: JSON.stringify({ ...animalForm.value, fazenda: fazendaId }),
    })
    showAnimalModal.value = false
    animalForm.value = { lote: '', brinco: 0, sexo: 'M', raca: '', categoria: 'novilho', dataEntrada: '', expectativaPesoCompraKg: 0, origem: 'comprado' }
    await fetchAnimais()
  } catch (e: any) { alert(e.message) }
  finally { animalSubmitting.value = false }
}

async function fetchAnimais() {
  animaisLoading.value = true
  const q = new URLSearchParams({ fazendaId, page: String(animaisPage.value), limit: String(animaisLimit.value), sortBy: animaisSortBy.value, sortOrder: animaisSortOrder.value })
  if (animaisLoteFilter.value) q.set('loteId', animaisLoteFilter.value)
  if (animaisStatusFilter.value) q.set('status', animaisStatusFilter.value)
  const res = await apiFetch<{ data: Animal[]; total: number }>(`/animais-agro?${q}`)
  animais.value = res.data; animaisTotal.value = res.total
  animaisLoading.value = false
}

watch([animaisLoteFilter, animaisStatusFilter], () => { animaisPage.value = 1; fetchAnimais() })

// ── Manejo ───────────────────────────────────────────────────────────────────
interface Manejo {
  _id: string; tipoManejo: string; data: string; lote?: { nome: string }
  insumosUsados?: Array<{ nomeItem: string; quantidade: number; unidade: string }>
  custoTotal?: number; responsavel?: string; observacao?: string
}
const manejos = ref<Manejo[]>([])
const manejosTotal = ref(0)
const manejosPage = ref(1)
const manejosLimit = ref(20)
const manejosLoading = ref(false)
const manejoTipoFilter = ref('')
const manejosSortBy = ref('data')
const manejosSortOrder = ref<'asc'|'desc'>('desc')
const showManejoModal = ref(false)
const manejoForm = ref({
  lote: '', data: '', tipoManejo: 'vacinacao',
  animaisAlvo: [] as string[],
  insumosUsados: [] as Array<{ estoqueItemId: string; quantidade: number; custoUnitario?: number }>,
  responsavel: '', observacao: '',
  dadosVenda: { compradorNome: '', quantidadeAnimais: 0, pesoTotalKg: 0, arrobasTotais: null as number|null, valorPorArroba: null as number|null, valorTotal: 0, notaFiscal: '', destino: '' },
  dadosEntrada: { fornecedorNome: '', quantidadeAnimais: 0, pesoTotalKg: 0, valorTotal: 0, origemLocal: '', notaFiscal: '' },
  dadosPesagem: { pesagens: [] as Array<{ animalId: string; brinco: number; pesoKg: number | null }> },
})
const manejoSubmitting = ref(false)
const manejoLoteAnimais = ref<Array<{ _id: string; brinco: number; nome?: string; pesagens?: Array<{ pesoKg: number }>; expectativaPesoCompraKg?: number }>>([])
const manejoLoteAnimaisLoading = ref(false)
const manejoShowInsumos = computed(() =>
  ['vacinacao','vermifugacao','carrapaticida','exame_sanitario','tratamento','suplementacao','mineralizacao'].includes(manejoForm.value.tipoManejo)
)
const manejoShowVenda   = computed(() => ['saida_abate','saida_venda'].includes(manejoForm.value.tipoManejo))
const manejoShowEntrada = computed(() => manejoForm.value.tipoManejo === 'entrada_lote')
const manejoShowPesagem = computed(() => manejoForm.value.tipoManejo === 'pesagem')
const manejoAnimalSearch = ref('')
const manejoLoteAnimaisFiltrados = computed(() => {
  const q = manejoAnimalSearch.value.trim()
  if (!q) return manejoLoteAnimais.value
  return manejoLoteAnimais.value.filter(a => String(a.brinco).includes(q))
})

watch(() => manejoForm.value.lote, async (loteId) => {
  manejoForm.value.animaisAlvo = []
  if (!loteId) { manejoLoteAnimais.value = []; return }
  manejoLoteAnimaisLoading.value = true
  try {
    const res = await apiFetch<{ data: Array<{ _id: string; brinco: number; nome?: string }> }>(
      `/animais-agro?loteId=${loteId}&status=ativo&limit=200`
    )
    manejoLoteAnimais.value = res.data
  } catch (_) { manejoLoteAnimais.value = [] }
  finally { manejoLoteAnimaisLoading.value = false }
})

function toggleManejoAnimal(id: string) {
  const idx = manejoForm.value.animaisAlvo.indexOf(id)
  if (idx === -1) {
    manejoForm.value.animaisAlvo.push(id)
    if (manejoShowPesagem.value) {
      const animal = manejoLoteAnimais.value.find(a => a._id === id)
      if (animal) manejoForm.value.dadosPesagem.pesagens.push({ animalId: id, brinco: animal.brinco, pesoKg: null })
    }
  } else {
    manejoForm.value.animaisAlvo.splice(idx, 1)
    if (manejoShowPesagem.value) {
      const pi = manejoForm.value.dadosPesagem.pesagens.findIndex(p => p.animalId === id)
      if (pi !== -1) manejoForm.value.dadosPesagem.pesagens.splice(pi, 1)
    }
  }
}
function selectAllManejoAnimais() {
  manejoForm.value.animaisAlvo = manejoLoteAnimais.value.map(a => a._id)
  if (manejoShowPesagem.value) {
    manejoForm.value.dadosPesagem.pesagens = manejoLoteAnimais.value.map(a => ({ animalId: a._id, brinco: a.brinco, pesoKg: null }))
  }
}
function onPesagemInput(animalId: string, value: string) {
  const p = manejoForm.value.dadosPesagem.pesagens.find(p => p.animalId === animalId)
  if (p) p.pesoKg = value === '' ? null : parseFloat(value)
}

watch(showManejoModal, async (open) => {
  if (open && estoqueItensAll.value.length === 0) {
    try {
      const res = await apiFetch<{ data: EstoqueItem[] }>(`/estoque-agro?fazendaId=${fazendaId}&limit=500&sortBy=nome&sortOrder=asc`)
      estoqueItensAll.value = res.data
    } catch { /* non-critical */ }
  }
})

function addManejoInsumo() {
  manejoForm.value.insumosUsados.push({ estoqueItemId: '', quantidade: 1 })
}
function removeManejoInsumo(idx: number) {
  manejoForm.value.insumosUsados.splice(idx, 1)
}

// When an item is selected in the insumo row, pre-fill dosePadrao
function onInsumoItemChange(ins: { estoqueItemId: string; quantidade: number }, itemId: string) {
  ins.estoqueItemId = itemId
  const item = estoqueItensAll.value.find(e => e._id === itemId)
  if (item?.dosePadrao) ins.quantidade = item.dosePadrao
}

// Sum of last known peso for currently selected animals
const somaPesosSelecionados = computed(() => {
  const ids = new Set(manejoForm.value.animaisAlvo)
  return manejoLoteAnimais.value
    .filter(a => ids.has(a._id))
    .reduce((sum, a) => {
      const ultimo = a.pesagens?.length
        ? a.pesagens[a.pesagens.length - 1].pesoKg
        : (a.expectativaPesoCompraKg ?? 0)
      return sum + ultimo
    }, 0)
})

function insumoLabel(itemId: string): string {
  const item = estoqueItensAll.value.find(e => e._id === itemId)
  if (!item) return 'Qtd'
  if (item.modoDosagem === 'por_animal') return `${item.unidade}/animal`
  if (item.modoDosagem === 'por_kg') return `${item.unidade}/kg PV`
  return `Total (${item.unidade})`
}

function fmtDose(n: number): string {
  return n % 1 === 0 ? String(n) : n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
}

function insumoTotalPreview(ins: { estoqueItemId: string; quantidade: number }, itemId: string): string | null {
  const item = estoqueItensAll.value.find(e => e._id === itemId)
  if (!item || item.modoDosagem === 'total') return null
  const n = manejoForm.value.animaisAlvo.length
  if (item.modoDosagem === 'por_animal' && n > 0) {
    const total = ins.quantidade * n
    return `${fmtDose(ins.quantidade)} ${item.unidade} × ${n} animais = ${fmtDose(total)} ${item.unidade} total`
  }
  if (item.modoDosagem === 'por_kg' && somaPesosSelecionados.value > 0) {
    const total = ins.quantidade * somaPesosSelecionados.value
    return `${fmtDose(ins.quantidade)} ${item.unidade}/kg × ${somaPesosSelecionados.value.toFixed(1)} kg = ${fmtDose(total)} ${item.unidade} total`
  }
  return null
}

function resetManejoForm() {
  manejoForm.value = {
    lote: '', data: new Date().toISOString().slice(0,10), tipoManejo: 'vacinacao',
    animaisAlvo: [], insumosUsados: [], responsavel: '', observacao: '',
    dadosVenda: { compradorNome: '', quantidadeAnimais: 0, pesoTotalKg: 0, arrobasTotais: null, valorPorArroba: null, valorTotal: 0, notaFiscal: '', destino: '' },
    dadosEntrada: { fornecedorNome: '', quantidadeAnimais: 0, pesoTotalKg: 0, valorTotal: 0, origemLocal: '', notaFiscal: '' },
    dadosPesagem: { pesagens: [] },
  }
  manejoAnimalSearch.value = ''
  manejoLoteAnimais.value = []
}

async function deleteManejo(id: string) {
  if (!confirm('Excluir este manejo permanentemente?')) return
  try {
    await apiFetch(`/manejo-agro/${id}`, { method: 'DELETE' })
    await fetchManejos()
  } catch (e: any) { alert(e.message) }
}

const manejosTotalPages   = computed(() => Math.ceil(manejosTotal.value / manejosLimit.value))
const manejosVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, manejosPage.value - 2); i <= Math.min(manejosTotalPages.value, manejosPage.value + 2); i++) pages.push(i)
  return pages
})
function goManejosPage(n: number) { manejosPage.value = n; fetchManejos() }
function setManejosSort(f: string) {
  if (manejosSortBy.value === f) manejosSortOrder.value = manejosSortOrder.value === 'asc' ? 'desc' : 'asc'
  else { manejosSortBy.value = f; manejosSortOrder.value = 'asc' }
  manejosPage.value = 1; fetchManejos()
}
function manejosSortIcon(f: string) { return manejosSortBy.value === f ? (manejosSortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function clearManejosFilters() { manejoTipoFilter.value = ''; manejosPage.value = 1; fetchManejos() }
watch(manejosLimit, () => { manejosPage.value = 1; fetchManejos() })

async function fetchManejos() {
  manejosLoading.value = true
  const q = new URLSearchParams({ fazendaId, page: String(manejosPage.value), limit: String(manejosLimit.value), sortBy: manejosSortBy.value, sortOrder: manejosSortOrder.value })
  if (manejoTipoFilter.value) q.set('tipoManejo', manejoTipoFilter.value)
  const res = await apiFetch<{ data: Manejo[]; total: number }>(`/manejo-agro?${q}`)
  manejos.value = res.data; manejosTotal.value = res.total
  manejosLoading.value = false
}

watch([manejoTipoFilter], () => { manejosPage.value = 1; fetchManejos() })

async function submitManejo() {
  manejoSubmitting.value = true
  try {
    const f = manejoForm.value
    const body: Record<string, unknown> = {
      fazenda:     fazendaId,
      lote:        f.lote || undefined,
      data:        f.data,
      tipoManejo:  f.tipoManejo,
      animaisAlvo: f.animaisAlvo.length > 0 ? f.animaisAlvo : undefined,
      insumosUsados: manejoShowInsumos.value && f.insumosUsados.length > 0 ? f.insumosUsados.filter(i => i.estoqueItemId) : undefined,
      dadosVenda:   manejoShowVenda.value ? f.dadosVenda : undefined,
      dadosEntrada: manejoShowEntrada.value ? f.dadosEntrada : undefined,
      dadosPesagem: manejoShowPesagem.value ? {
        quantidadeAnimais: f.dadosPesagem.pesagens.length,
        pesoTotalKg: f.dadosPesagem.pesagens.reduce((s, p) => s + (p.pesoKg ?? 0), 0),
        pesagens: f.dadosPesagem.pesagens.map(p => ({ brinco: String(p.brinco), pesoKg: p.pesoKg ?? 0 })),
      } : undefined,
      responsavel: f.responsavel || undefined,
      observacao:  f.observacao || undefined,
    }
    await apiFetch('/manejo-agro', { method: 'POST', body: JSON.stringify(body) })
    showManejoModal.value = false
    resetManejoForm()
    await fetchManejos()
  } catch (e: any) { alert(e.message) }
  finally { manejoSubmitting.value = false }
}

// ── Estoque ──────────────────────────────────────────────────────────────────
interface EstoqueItem {
  _id: string; codigoNumerico?: number; nome: string; natureza: string; unidade: string
  quantidadeAtual: number; quantidadeReservada: number; custoMedioUnitario: number; custoEstimado?: number
  estoqueMinimo?: number; dataValidade?: string
  modoDosagem?: 'total' | 'por_animal' | 'por_kg'
  dosePadrao?: number
}
const estoqueItens = ref<EstoqueItem[]>([])
const estoqueItensAll = ref<EstoqueItem[]>([])  // flat list for manejo insumo dropdown
const estoqueTotal = ref(0)
const estoquePage = ref(1)
const estoqueLimit = ref(20)
const estoqueLoading = ref(false)
const estoqueNaturezaFilter = ref('')
const estoqueSortBy = ref('nome')
const estoqueSortOrder = ref<'asc'|'desc'>('asc')
const showEstoqueModal = ref(false)
const editingEstoqueId = ref<string | null>(null)
const showEntradaModal = ref(false)
const entradaItemId = ref('')
const entradaForm = ref({ quantidade: 0, custoUnitario: 0 })
const estoqueForm = ref({ nome: '', natureza: 'farmacia', unidade: 'un', estoqueMinimo: 0, custoEstimado: null as number | null, modoDosagem: 'total', dosePadrao: null as number | null })

function openEstoqueEdit(item: EstoqueItem) {
  editingEstoqueId.value = item._id
  estoqueForm.value = {
    nome: item.nome,
    natureza: item.natureza,
    unidade: item.unidade,
    estoqueMinimo: item.estoqueMinimo ?? 0,
    custoEstimado: item.custoEstimado ?? null,
    modoDosagem: item.modoDosagem ?? 'total',
    dosePadrao: item.dosePadrao ?? null,
  }
  showEstoqueModal.value = true
}

async function deleteEstoqueItem(item: EstoqueItem) {
  if (!confirm(`Excluir "${item.nome}" permanentemente? O histórico de movimentações também será removido.`)) return
  try {
    await apiFetch(`/estoque-agro/${item._id}`, { method: 'DELETE' })
    estoqueItensAll.value = []
    await fetchEstoque()
  } catch (e: any) { alert(e.message) }
}

function closeEstoqueModal() {
  showEstoqueModal.value = false
  editingEstoqueId.value = null
  estoqueForm.value = { nome: '', natureza: 'farmacia', unidade: 'un', estoqueMinimo: 0, custoEstimado: null, modoDosagem: 'total', dosePadrao: null }
}

const estoqueTotalPages   = computed(() => Math.ceil(estoqueTotal.value / estoqueLimit.value))
const estoqueVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, estoquePage.value - 2); i <= Math.min(estoqueTotalPages.value, estoquePage.value + 2); i++) pages.push(i)
  return pages
})
function goEstoquePage(n: number) { estoquePage.value = n; fetchEstoque() }
function setEstoqueSort(f: string) {
  if (estoqueSortBy.value === f) estoqueSortOrder.value = estoqueSortOrder.value === 'asc' ? 'desc' : 'asc'
  else { estoqueSortBy.value = f; estoqueSortOrder.value = 'asc' }
  estoquePage.value = 1; fetchEstoque()
}
function estoqueSortIcon(f: string) { return estoqueSortBy.value === f ? (estoqueSortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function clearEstoqueFilters() { estoqueNaturezaFilter.value = ''; estoquePage.value = 1; fetchEstoque() }
watch(estoqueLimit, () => { estoquePage.value = 1; fetchEstoque() })

async function fetchEstoque() {
  estoqueLoading.value = true
  const q = new URLSearchParams({ fazendaId, page: String(estoquePage.value), limit: String(estoqueLimit.value), sortBy: estoqueSortBy.value, sortOrder: estoqueSortOrder.value })
  if (estoqueNaturezaFilter.value) q.set('natureza', estoqueNaturezaFilter.value)
  const res = await apiFetch<{ data: EstoqueItem[]; total: number }>(`/estoque-agro?${q}`)
  estoqueItens.value = res.data; estoqueTotal.value = res.total
  estoqueLoading.value = false
}

watch([estoqueNaturezaFilter], () => { estoquePage.value = 1; fetchEstoque() })

async function submitEstoqueItem() {
  try {
    if (editingEstoqueId.value) {
      await apiFetch(`/estoque-agro/${editingEstoqueId.value}`, {
        method: 'PATCH',
        body: JSON.stringify(estoqueForm.value),
      })
    } else {
      await apiFetch('/estoque-agro', {
        method: 'POST',
        body: JSON.stringify({ ...estoqueForm.value, fazenda: fazendaId }),
      })
    }
    closeEstoqueModal()
    estoqueItensAll.value = []  // force reload on next manejo modal open
    await fetchEstoque()
  } catch (e: any) { alert(e.message) }
}

async function submitEntrada() {
  try {
    await apiFetch(`/estoque-agro/${entradaItemId.value}/entrada`, {
      method: 'POST',
      body: JSON.stringify(entradaForm.value),
    })
    showEntradaModal.value = false
    entradaForm.value = { quantidade: 0, custoUnitario: 0 }
    await fetchEstoque()
  } catch (e: any) { alert(e.message) }
}

// ── Areas ─────────────────────────────────────────────────────────────────────
interface AreaAgro { _id: string; nome: string; tipo: string; caracteristicasFisicas?: { tamanho?: number }; capacidadeUA?: number; observacoes?: string }
const areas = ref<AreaAgro[]>([])

const TIPO_AREA_LABELS: Record<string, string> = {
  pastagem: 'Pastagem', pastagem_rotacionada: 'Pastagem Rotacionada', capineira: 'Capineira',
  ARL: 'ARL', APP: 'APP', confinamento: 'Confinamento', 'semi-confinamento': 'Semi-confinamento',
}

const showAreaModal = ref(false)
const areaForm = ref({ nome: '', tipo: 'pastagem', tamanho: 0, capacidadeUA: 0, observacoes: '' })
const areaSubmitting = ref(false)

async function submitArea() {
  areaSubmitting.value = true
  try {
    await apiFetch('/areas-agro', {
      method: 'POST',
      body: JSON.stringify({
        nome: areaForm.value.nome,
        fazenda: fazendaId,
        tipo: areaForm.value.tipo,
        caracteristicasFisicas: areaForm.value.tamanho ? { tamanho: areaForm.value.tamanho } : undefined,
        capacidadeUA: areaForm.value.capacidadeUA || undefined,
        observacoes: areaForm.value.observacoes || undefined,
      }),
    })
    showAreaModal.value = false
    areaForm.value = { nome: '', tipo: 'pastagem', tamanho: 0, capacidadeUA: 0, observacoes: '' }
    await fetchAreas()
  } catch (e: any) { alert(e.message) }
  finally { areaSubmitting.value = false }
}

async function fetchAreas() {
  const res = await apiFetch<{ data: AreaAgro[]; total: number }>(`/areas-agro?fazendaId=${fazendaId}&limit=100`)
  areas.value = res.data
}

// ── Config / Épocas ──────────────────────────────────────────────────────────
const epocasForm = ref<{ aguas: number[]; seca: number[]; transicaoAguaSeca: number[]; transicaoSecaAgua: number[] }>({
  aguas: [], seca: [], transicaoAguaSeca: [], transicaoSecaAgua: []
})
const epocasSaving = ref(false)

const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']

function toggleMes(epoca: keyof typeof epocasForm.value, mes: number) {
  const arr = epocasForm.value[epoca]
  const idx = arr.indexOf(mes)
  if (idx >= 0) arr.splice(idx, 1)
  else arr.push(mes)
}

function epocaDoMes(mes: number): string | null {
  if (epocasForm.value.aguas.includes(mes)) return 'aguas'
  if (epocasForm.value.seca.includes(mes)) return 'seca'
  if (epocasForm.value.transicaoAguaSeca.includes(mes)) return 'transicaoAguaSeca'
  if (epocasForm.value.transicaoSecaAgua.includes(mes)) return 'transicaoSecaAgua'
  return null
}

async function saveEpocas() {
  epocasSaving.value = true
  try {
    await apiFetch(`/fazendas/${fazendaId}`, {
      method: 'PATCH',
      body: JSON.stringify({ epocasClimaticas: epocasForm.value }),
    })
    alert('Épocas salvas com sucesso!')
  } catch (e: any) { alert(e.message) }
  finally { epocasSaving.value = false }
}

// ── Compras ───────────────────────────────────────────────────────────────────
interface CompraAnimal {
  _id: string; data: string; fazendaOrigem?: { nome: string }
  animaisSnapshot: Array<{ brinco: number | string; raca?: string; categoria?: string; custoTotal: number }>
  valorTotal: number; frete: number; notaFiscal?: string; campoPor: string
}
const compras = ref<CompraAnimal[]>([])
const comprasTotal = ref(0)
const comprasPage = ref(1)
const comprasLimit = ref(20)
const comprasLoading = ref(false)
const comprasDataInicio = ref('')
const comprasDataFim = ref('')
const comprasSortBy = ref('data')
const comprasSortOrder = ref<'asc'|'desc'>('desc')

const comprasTotalPages   = computed(() => Math.ceil(comprasTotal.value / comprasLimit.value))
const comprasVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, comprasPage.value - 2); i <= Math.min(comprasTotalPages.value, comprasPage.value + 2); i++) pages.push(i)
  return pages
})
function goComprasPage(n: number) { comprasPage.value = n; fetchCompras() }
function setComprasSort(f: string) {
  if (comprasSortBy.value === f) comprasSortOrder.value = comprasSortOrder.value === 'asc' ? 'desc' : 'asc'
  else { comprasSortBy.value = f; comprasSortOrder.value = 'asc' }
  comprasPage.value = 1; fetchCompras()
}
function comprasSortIcon(f: string) { return comprasSortBy.value === f ? (comprasSortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function clearComprasFilters() { comprasDataInicio.value = ''; comprasDataFim.value = ''; comprasPage.value = 1; fetchCompras() }
watch(comprasLimit, () => { comprasPage.value = 1; fetchCompras() })
watch([comprasDataInicio, comprasDataFim], () => { comprasPage.value = 1; fetchCompras() })

async function fetchCompras() {
  comprasLoading.value = true
  const q = new URLSearchParams({ fazendaId, page: String(comprasPage.value), limit: String(comprasLimit.value), sortBy: comprasSortBy.value, sortOrder: comprasSortOrder.value })
  if (comprasDataInicio.value) q.set('dataInicio', comprasDataInicio.value)
  if (comprasDataFim.value) q.set('dataFim', comprasDataFim.value)
  const res = await apiFetch<{ data: CompraAnimal[]; total: number }>(`/compras-animais?${q}`)
  compras.value = res.data; comprasTotal.value = res.total
  comprasLoading.value = false
}

async function deleteCompra(id: string) {
  if (!confirm('Excluir esta compra permanentemente?')) return
  try {
    await apiFetch(`/compras-animais/${id}`, { method: 'DELETE' })
    await fetchCompras()
  } catch (e: any) { alert(e.message) }
}

// ── Vendas ────────────────────────────────────────────────────────────────────
interface VendaAnimal {
  _id: string; data: string; comprador?: string
  animaisSnapshot: Array<{ brinco: number | string; raca?: string; categoria?: string; destino?: string }>
  valorTotal: number; frete: number; notaFiscal?: string; vendaEm: string
}
const vendas = ref<VendaAnimal[]>([])
const vendasTotal = ref(0)
const vendasPage = ref(1)
const vendasLimit = ref(20)
const vendasLoading = ref(false)
const vendasDataInicio = ref('')
const vendasDataFim = ref('')
const vendasSortBy = ref('data')
const vendasSortOrder = ref<'asc'|'desc'>('desc')

const vendasTotalPages   = computed(() => Math.ceil(vendasTotal.value / vendasLimit.value))
const vendasVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, vendasPage.value - 2); i <= Math.min(vendasTotalPages.value, vendasPage.value + 2); i++) pages.push(i)
  return pages
})
function goVendasPage(n: number) { vendasPage.value = n; fetchVendas() }
function setVendasSort(f: string) {
  if (vendasSortBy.value === f) vendasSortOrder.value = vendasSortOrder.value === 'asc' ? 'desc' : 'asc'
  else { vendasSortBy.value = f; vendasSortOrder.value = 'asc' }
  vendasPage.value = 1; fetchVendas()
}
function vendasSortIcon(f: string) { return vendasSortBy.value === f ? (vendasSortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function clearVendasFilters() { vendasDataInicio.value = ''; vendasDataFim.value = ''; vendasPage.value = 1; fetchVendas() }
watch(vendasLimit, () => { vendasPage.value = 1; fetchVendas() })
watch([vendasDataInicio, vendasDataFim], () => { vendasPage.value = 1; fetchVendas() })

async function fetchVendas() {
  vendasLoading.value = true
  const q = new URLSearchParams({ fazendaId, page: String(vendasPage.value), limit: String(vendasLimit.value), sortBy: vendasSortBy.value, sortOrder: vendasSortOrder.value })
  if (vendasDataInicio.value) q.set('dataInicio', vendasDataInicio.value)
  if (vendasDataFim.value) q.set('dataFim', vendasDataFim.value)
  const res = await apiFetch<{ data: VendaAnimal[]; total: number }>(`/vendas-animais?${q}`)
  vendas.value = res.data; vendasTotal.value = res.total
  vendasLoading.value = false
}

async function deleteVenda(id: string) {
  if (!confirm('Excluir esta venda permanentemente?')) return
  try {
    await apiFetch(`/vendas-animais/${id}`, { method: 'DELETE' })
    await fetchVendas()
  } catch (e: any) { alert(e.message) }
}

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  loading.value = true; error.value = null
  try {
    fazenda.value = await apiFetch<Fazenda>(`/fazendas/${fazendaId}`)
    if (fazenda.value?.epocasClimaticas) {
      epocasForm.value = {
        aguas: fazenda.value.epocasClimaticas.aguas ?? [],
        seca: fazenda.value.epocasClimaticas.seca ?? [],
        transicaoAguaSeca: fazenda.value.epocasClimaticas.transicaoAguaSeca ?? [],
        transicaoSecaAgua: fazenda.value.epocasClimaticas.transicaoSecaAgua ?? [],
      }
    }
    await Promise.all([fetchLotes(), fetchAreas()])
  } catch (e: any) { error.value = e.message }
  finally { loading.value = false }
}

watch(secao, (tab) => {
  if (tab === 'animais' && animais.value.length === 0) fetchAnimais()
  if (tab === 'manejo' && manejos.value.length === 0) fetchManejos()
  if (tab === 'estoque' && estoqueItens.value.length === 0) fetchEstoque()
  if (tab === 'compras' && compras.value.length === 0) fetchCompras()
  if (tab === 'vendas' && vendas.value.length === 0) fetchVendas()
}, { immediate: true })

onMounted(init)

function fmtDate(d: string) { return d ? new Date(d).toLocaleDateString('pt-BR') : '—' }
function fmtNum(n?: number) { return n != null ? n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—' }
function fmtBRL(n?: number) { return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }
function pesoAtualMedio(lote: LoteGado) {
  const total = lote.pesoAtualTotalKg ?? lote.pesoEntradaTotalKg
  return lote.quantidadeAtual > 0 ? total / lote.quantidadeAtual : 0
}
function pesoUltimoAnimal(a: Animal) {
  return a.pesagens.length ? a.pesagens[a.pesagens.length - 1].pesoKg : a.pesoEntradaKg
}
function disponivel(item: EstoqueItem) { return item.quantidadeAtual - item.quantidadeReservada }
</script>

<template>
  <div>
    <!-- Header -->
    <div class="flex items-center gap-3 mb-6">
      <button @click="router.back()" class="text-gray-400 hover:text-gray-600">← Voltar</button>
      <div v-if="fazenda" class="flex-1">
        <h1 class="text-2xl font-bold text-gray-900">{{ fazenda.nome }}</h1>
        <p class="text-sm text-gray-500">
          {{ fazenda.grupoAgro?.nome }} · {{ fmtNum(fazenda.areaTotal) }} ha
        </p>
      </div>
      <button v-if="fazenda"
        @click="defaultStore.defaultFazendaId === fazendaId ? defaultStore.clearDefault() : defaultStore.setDefault(fazendaId, fazenda.nome)"
        :title="defaultStore.defaultFazendaId === fazendaId ? 'Remover fazenda padrão' : 'Definir como fazenda padrão'"
        :class="defaultStore.defaultFazendaId === fazendaId
          ? 'text-yellow-400 border-yellow-200 bg-yellow-50 hover:bg-yellow-100'
          : 'text-gray-400 border-gray-200 bg-white hover:bg-gray-50 hover:text-yellow-400'"
        class="flex items-center gap-1.5 px-3 py-1.5 text-sm border rounded-lg transition-colors">
        <span class="text-base leading-none">★</span>
        {{ defaultStore.defaultFazendaId === fazendaId ? 'Padrão' : 'Definir padrão' }}
      </button>
    </div>

    <div v-if="loading" class="text-center py-12 text-gray-400">Carregando...</div>
    <div v-else-if="error" class="text-red-500 py-8">{{ error }}</div>

    <div v-else>
      <!-- ─── LOTES TAB ─────────────────────────────────────────────────────── -->
      <div v-if="secao === 'lotes'">
        <div class="flex items-center justify-between mb-4">
          <div class="flex gap-2">
            <select v-model="loteFaseFilter" class="text-sm border rounded px-3 py-1.5">
              <option value="">Todas as fases</option>
              <option v-for="(label, key) in FASE_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
            <select v-model="loteStatusFilter" class="text-sm border rounded px-3 py-1.5">
              <option value="">Todos os status</option>
              <option value="ativo">Ativo</option>
              <option value="finalizado">Finalizado</option>
              <option value="abatido">Abatido</option>
              <option value="vendido">Vendido</option>
            </select>
          </div>
          <button @click="showLoteModal = true" class="btn-primary">+ Novo Lote</button>
        </div>
        <div class="flex justify-end mb-1">
          <button @click="clearLoteFilters" class="text-xs text-gray-400 hover:text-gray-600">Limpar filtros</button>
        </div>

        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 border-b text-xs text-gray-500">
              <tr>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setLoteSort('nome')" class="flex items-center gap-1">Nome {{ loteSortIcon('nome') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setLoteSort('fase')" class="flex items-center gap-1">Fase {{ loteSortIcon('fase') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">Categoria</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setLoteSort('quantidadeAtual')" class="flex items-center gap-1 ml-auto">Qtd {{ loteSortIcon('quantidadeAtual') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">Peso Médio</th>
                <th class="px-4 py-3 text-left font-medium">Área Atual</th>
                <th class="px-4 py-3 text-center font-medium">Status</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-if="lotesLoading"><td colspan="8" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
              <tr v-for="lote in lotes" :key="lote._id" v-else class="hover:bg-gray-50">
                <td class="px-4 py-3 font-medium">{{ lote.nome }}</td>
                <td class="px-4 py-3">{{ FASE_LABELS[lote.fase] ?? lote.fase }}</td>
                <td class="px-4 py-3">{{ CAT_LABELS[lote.categoria] ?? lote.categoria }}</td>
                <td class="px-4 py-3 text-right">{{ lote.quantidadeAtual }}</td>
                <td class="px-4 py-3 text-right">{{ fmtNum(pesoAtualMedio(lote)) }} kg</td>
                <td class="px-4 py-3">{{ lote.area?.nome ?? '—' }}</td>
                <td class="px-4 py-3 text-center">
                  <span :class="['px-2 py-0.5 rounded-full text-xs font-medium',
                    lote.status === 'ativo' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600']">
                    {{ lote.status }}
                  </span>
                </td>
                <td class="px-4 py-3 text-right flex items-center justify-end gap-3">
                  <button @click="() => { moverAreaLote = lote; novaAreaId = lote.area?._id ?? null; showMoverAreaModal = true }"
                    class="text-xs text-blue-600 hover:underline">Mover</button>
                  <router-link :to="`/agronegocio/lotes/${lote._id}`"
                    class="text-xs text-gray-500 hover:underline">Ver</router-link>
                </td>
              </tr>
              <tr v-if="lotes.length === 0">
                <td colspan="8" class="px-4 py-8 text-center text-gray-400">Nenhum lote encontrado</td>
              </tr>
            </tbody>
          </table>
          <div class="px-4 py-3 border-t flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
            <div class="flex items-center gap-3">
              <span>{{ lotesTotal }} lote(s)</span>
              <select v-model.number="loteLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
                <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
              </select>
            </div>
            <div class="flex items-center gap-1">
              <button @click="goLotePage(1)" :disabled="lotePage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
              <button @click="goLotePage(lotePage - 1)" :disabled="lotePage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
              <button v-for="p in loteVisiblePages" :key="p" @click="goLotePage(p)"
                :class="p === lotePage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
                class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
              <button @click="goLotePage(lotePage + 1)" :disabled="lotePage >= loteTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
              <button @click="goLotePage(loteTotalPages)" :disabled="lotePage >= loteTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ─── ANIMAIS TAB ────────────────────────────────────────────────────── -->
      <div v-if="secao === 'animais'">
        <div class="flex items-center justify-between mb-4">
          <div class="flex gap-2">
            <select v-model="animaisLoteFilter" class="text-sm border rounded px-3 py-1.5">
              <option value="">Todos os lotes</option>
              <option v-for="l in lotes" :key="l._id" :value="l._id">{{ l.nome }}</option>
            </select>
            <select v-model="animaisStatusFilter" class="text-sm border rounded px-3 py-1.5">
              <option value="ativo">Ativos</option>
              <option value="">Todos</option>
              <option value="vendido">Vendido</option>
              <option value="abatido">Abatido</option>
              <option value="morto">Morto</option>
            </select>
          </div>
          <button @click="showAnimalModal = true" class="btn-primary">+ Novo Animal</button>
        </div>
        <div class="flex justify-end mb-1">
          <button @click="clearAnimaisFilters" class="text-xs text-gray-400 hover:text-gray-600">Limpar filtros</button>
        </div>

        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 border-b text-xs text-gray-500">
              <tr>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setAnimaisSort('brinco')" class="flex items-center gap-1">Brinco {{ animaisSortIcon('brinco') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setAnimaisSort('categoria')" class="flex items-center gap-1">Categoria {{ animaisSortIcon('categoria') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">Sexo</th>
                <th class="px-4 py-3 text-left font-medium">Raça</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setAnimaisSort('pesoEntradaKg')" class="flex items-center gap-1 ml-auto">Peso Atual {{ animaisSortIcon('pesoEntradaKg') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">Lote</th>
                <th class="px-4 py-3 text-center font-medium">Status</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-if="animaisLoading"><td colspan="8" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
              <tr v-for="a in animais" :key="a._id" v-else class="hover:bg-gray-50">
                <td class="px-4 py-3 font-mono font-medium">{{ a.brinco }}</td>
                <td class="px-4 py-3">{{ CAT_LABELS[a.categoria] ?? a.categoria }}</td>
                <td class="px-4 py-3">{{ a.sexo }}</td>
                <td class="px-4 py-3">{{ a.raca }}</td>
                <td class="px-4 py-3 text-right">{{ fmtNum(pesoUltimoAnimal(a)) }} kg</td>
                <td class="px-4 py-3">{{ a.lote?.nome ?? '—' }}</td>
                <td class="px-4 py-3 text-center">
                  <span :class="['px-2 py-0.5 rounded-full text-xs font-medium',
                    a.status === 'ativo'   ? 'bg-green-100 text-green-700' :
                    a.status === 'morto'   ? 'bg-red-100 text-red-700' :
                    a.status === 'vendido' ? 'bg-blue-100 text-blue-700' :
                                            'bg-gray-100 text-gray-600']">
                    {{ a.status }}
                  </span>
                </td>
                <td class="px-4 py-3 text-right">
                  <router-link :to="`/agronegocio/animais/${a._id}`"
                    class="text-xs text-gray-500 hover:underline">Ver</router-link>
                </td>
              </tr>
              <tr v-if="animais.length === 0">
                <td colspan="8" class="px-4 py-8 text-center text-gray-400">Nenhum animal encontrado</td>
              </tr>
            </tbody>
          </table>
          <div class="px-4 py-3 border-t flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
            <div class="flex items-center gap-3">
              <span>{{ animaisTotal }} animal(is)</span>
              <select v-model.number="animaisLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
                <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
              </select>
            </div>
            <div class="flex items-center gap-1">
              <button @click="goAnimaisPage(1)" :disabled="animaisPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
              <button @click="goAnimaisPage(animaisPage - 1)" :disabled="animaisPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
              <button v-for="p in animaisVisiblePages" :key="p" @click="goAnimaisPage(p)"
                :class="p === animaisPage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
                class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
              <button @click="goAnimaisPage(animaisPage + 1)" :disabled="animaisPage >= animaisTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
              <button @click="goAnimaisPage(animaisTotalPages)" :disabled="animaisPage >= animaisTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ─── MANEJO TAB ─────────────────────────────────────────────────────── -->
      <div v-if="secao === 'manejo'">
        <div class="flex items-center justify-between mb-4">
          <select v-model="manejoTipoFilter" class="text-sm border rounded px-3 py-1.5">
            <option value="">Todos os tipos</option>
            <option v-for="(label, key) in TIPO_MANEJO_LABELS" :key="key" :value="key">{{ label }}</option>
          </select>
          <button @click="showManejoModal = true" class="btn-primary">+ Registrar Manejo</button>
        </div>
        <div class="flex justify-end mb-1">
          <button @click="clearManejosFilters" class="text-xs text-gray-400 hover:text-gray-600">Limpar filtros</button>
        </div>

        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 border-b text-xs text-gray-500">
              <tr>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setManejosSort('data')" class="flex items-center gap-1">Data {{ manejosSortIcon('data') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setManejosSort('tipoManejo')" class="flex items-center gap-1">Tipo {{ manejosSortIcon('tipoManejo') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">Lote</th>
                <th class="px-4 py-3 text-left font-medium">Insumos</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setManejosSort('custoTotal')" class="flex items-center gap-1 ml-auto">Custo {{ manejosSortIcon('custoTotal') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">Responsável</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-if="manejosLoading"><td colspan="7" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
              <tr v-for="m in manejos" :key="m._id" v-else class="hover:bg-gray-50">
                <td class="px-4 py-3">{{ fmtDate(m.data) }}</td>
                <td class="px-4 py-3 font-medium">{{ TIPO_MANEJO_LABELS[m.tipoManejo] ?? m.tipoManejo }}</td>
                <td class="px-4 py-3">{{ m.lote?.nome ?? '—' }}</td>
                <td class="px-4 py-3 text-sm text-gray-500">
                  <span v-for="ins in (m.insumosUsados ?? [])" :key="ins.nomeItem" class="block">
                    {{ ins.nomeItem }}: {{ ins.quantidade }} {{ ins.unidade }}
                  </span>
                </td>
                <td class="px-4 py-3 text-right">{{ fmtBRL(m.custoTotal) }}</td>
                <td class="px-4 py-3">{{ m.responsavel ?? '—' }}</td>
                <td class="px-4 py-3 text-right flex items-center justify-end gap-3">
                  <router-link :to="`/agronegocio/manejos/${m._id}`" class="text-xs text-blue-600 hover:underline">Ver</router-link>
                  <button @click="deleteManejo(m._id)" class="text-xs text-red-500 hover:underline">Excluir</button>
                </td>
              </tr>
              <tr v-if="manejos.length === 0">
                <td colspan="7" class="px-4 py-8 text-center text-gray-400">Nenhum manejo registrado</td>
              </tr>
            </tbody>
          </table>
          <div class="px-4 py-3 border-t flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
            <div class="flex items-center gap-3">
              <span>{{ manejosTotal }} registro(s)</span>
              <select v-model.number="manejosLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
                <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
              </select>
            </div>
            <div class="flex items-center gap-1">
              <button @click="goManejosPage(1)" :disabled="manejosPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
              <button @click="goManejosPage(manejosPage - 1)" :disabled="manejosPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
              <button v-for="p in manejosVisiblePages" :key="p" @click="goManejosPage(p)"
                :class="p === manejosPage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
                class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
              <button @click="goManejosPage(manejosPage + 1)" :disabled="manejosPage >= manejosTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
              <button @click="goManejosPage(manejosTotalPages)" :disabled="manejosPage >= manejosTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ─── ESTOQUE TAB ────────────────────────────────────────────────────── -->
      <div v-if="secao === 'estoque'">
        <div class="flex items-center justify-between mb-4">
          <select v-model="estoqueNaturezaFilter" class="text-sm border rounded px-3 py-1.5">
            <option value="">Todas as naturezas</option>
            <option v-for="(label, key) in NATUREZA_LABELS" :key="key" :value="key">{{ label }}</option>
          </select>
          <button @click="closeEstoqueModal(); showEstoqueModal = true" class="btn-primary">+ Novo Item</button>
        </div>
        <div class="flex justify-end mb-1">
          <button @click="clearEstoqueFilters" class="text-xs text-gray-400 hover:text-gray-600">Limpar filtros</button>
        </div>

        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 border-b text-xs text-gray-500">
              <tr>
                <th class="px-4 py-3 text-left font-medium w-16">
                  <button @click="setEstoqueSort('codigoNumerico')" class="flex items-center gap-1"># {{ estoqueSortIcon('codigoNumerico') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setEstoqueSort('nome')" class="flex items-center gap-1">Item {{ estoqueSortIcon('nome') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setEstoqueSort('natureza')" class="flex items-center gap-1">Natureza {{ estoqueSortIcon('natureza') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setEstoqueSort('quantidadeAtual')" class="flex items-center gap-1 ml-auto">Disponível {{ estoqueSortIcon('quantidadeAtual') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">Reservado</th>
                <th class="px-4 py-3 text-left font-medium">Un</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setEstoqueSort('custoMedioUnitario')" class="flex items-center gap-1 ml-auto">Custo Médio {{ estoqueSortIcon('custoMedioUnitario') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">Custo Estimado</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-if="estoqueLoading"><td colspan="9" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
              <tr v-for="item in estoqueItens" :key="item._id" v-else class="hover:bg-gray-50">
                <td class="px-4 py-3 text-gray-400 text-xs font-mono">{{ item.codigoNumerico ?? '—' }}</td>
                <td class="px-4 py-3 font-medium">
                  {{ item.nome }}
                  <span v-if="item.estoqueMinimo && disponivel(item) < item.estoqueMinimo"
                    class="ml-2 text-xs text-red-500 font-medium">⚠ Baixo</span>
                </td>
                <td class="px-4 py-3">{{ NATUREZA_LABELS[item.natureza] ?? item.natureza }}</td>
                <td class="px-4 py-3 text-right font-medium">{{ fmtNum(disponivel(item)) }}</td>
                <td class="px-4 py-3 text-right text-gray-500">{{ fmtNum(item.quantidadeReservada) }}</td>
                <td class="px-4 py-3">{{ item.unidade }}</td>
                <td class="px-4 py-3 text-right">{{ fmtBRL(item.custoMedioUnitario) }}/{{ item.unidade }}</td>
                <td class="px-4 py-3 text-right">
                  <span v-if="item.custoEstimado != null" class="text-gray-700">{{ fmtBRL(item.custoEstimado) }}/{{ item.unidade }}</span>
                  <span v-else class="text-gray-300">—</span>
                </td>
                <td class="px-4 py-3 text-right flex items-center justify-end gap-3">
                  <button @click="openEstoqueEdit(item)" class="text-xs text-blue-600 hover:underline">Editar</button>
                  <button @click="() => { entradaItemId = item._id; showEntradaModal = true }"
                    class="text-xs text-green-600 hover:underline">Entrada</button>
                  <button v-if="item.quantidadeAtual === 0" @click="deleteEstoqueItem(item)"
                    class="text-xs text-red-500 hover:underline">Excluir</button>
                </td>
              </tr>
              <tr v-if="estoqueItens.length === 0">
                <td colspan="9" class="px-4 py-8 text-center text-gray-400">Nenhum item de estoque</td>
              </tr>
            </tbody>
          </table>
          <div class="px-4 py-3 border-t flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
            <div class="flex items-center gap-3">
              <span>{{ estoqueTotal }} item(s)</span>
              <select v-model.number="estoqueLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
                <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
              </select>
            </div>
            <div class="flex items-center gap-1">
              <button @click="goEstoquePage(1)" :disabled="estoquePage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
              <button @click="goEstoquePage(estoquePage - 1)" :disabled="estoquePage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
              <button v-for="p in estoqueVisiblePages" :key="p" @click="goEstoquePage(p)"
                :class="p === estoquePage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
                class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
              <button @click="goEstoquePage(estoquePage + 1)" :disabled="estoquePage >= estoqueTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
              <button @click="goEstoquePage(estoqueTotalPages)" :disabled="estoquePage >= estoqueTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ─── COMPRAS TAB ───────────────────────────────────────────────────── -->
      <div v-if="secao === 'compras'">
        <div class="flex items-center justify-between mb-4">
          <div class="flex gap-2 flex-wrap">
            <input v-model="comprasDataInicio" type="date" class="text-sm border rounded px-3 py-1.5" title="Data início" />
            <input v-model="comprasDataFim" type="date" class="text-sm border rounded px-3 py-1.5" title="Data fim" />
            <button @click="clearComprasFilters" class="text-sm text-gray-400 hover:text-gray-600">Limpar</button>
          </div>
          <button @click="router.push(`/agronegocio/compras/nova?fazendaId=${fazendaId}`)" class="btn-primary">+ Nova Compra</button>
        </div>

        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 border-b text-xs text-gray-500">
              <tr>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setComprasSort('data')" class="flex items-center gap-1">Data {{ comprasSortIcon('data') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">Fazenda Origem</th>
                <th class="px-4 py-3 text-right font-medium">Animais</th>
                <th class="px-4 py-3 text-left font-medium">Campo por</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setComprasSort('valorTotal')" class="flex items-center gap-1 ml-auto">Valor Total {{ comprasSortIcon('valorTotal') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">Frete</th>
                <th class="px-4 py-3 text-left font-medium">NF</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-if="comprasLoading"><td colspan="8" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
              <tr v-for="c in compras" :key="c._id" v-else class="hover:bg-gray-50">
                <td class="px-4 py-3">{{ fmtDate(c.data) }}</td>
                <td class="px-4 py-3">{{ c.fazendaOrigem?.nome ?? '—' }}</td>
                <td class="px-4 py-3 text-right">{{ c.animaisSnapshot.length }}</td>
                <td class="px-4 py-3 capitalize">{{ c.campoPor }}</td>
                <td class="px-4 py-3 text-right font-medium">{{ fmtBRL(c.valorTotal) }}</td>
                <td class="px-4 py-3 text-right">{{ fmtBRL(c.frete) }}</td>
                <td class="px-4 py-3 text-gray-500">{{ c.notaFiscal ?? '—' }}</td>
                <td class="px-4 py-3 text-right flex items-center justify-end gap-3">
                  <router-link :to="`/agronegocio/compras/${c._id}`" class="text-xs text-blue-600 hover:underline">Ver</router-link>
                  <button @click="deleteCompra(c._id)" class="text-xs text-red-500 hover:underline">Excluir</button>
                </td>
              </tr>
              <tr v-if="compras.length === 0 && !comprasLoading">
                <td colspan="8" class="px-4 py-8 text-center text-gray-400">Nenhuma compra registrada</td>
              </tr>
            </tbody>
          </table>
          <div class="px-4 py-3 border-t flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
            <div class="flex items-center gap-3">
              <span>{{ comprasTotal }} compra(s)</span>
              <select v-model.number="comprasLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
                <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
              </select>
            </div>
            <div class="flex items-center gap-1">
              <button @click="goComprasPage(1)" :disabled="comprasPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
              <button @click="goComprasPage(comprasPage - 1)" :disabled="comprasPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
              <button v-for="p in comprasVisiblePages" :key="p" @click="goComprasPage(p)"
                :class="p === comprasPage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
                class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
              <button @click="goComprasPage(comprasPage + 1)" :disabled="comprasPage >= comprasTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
              <button @click="goComprasPage(comprasTotalPages)" :disabled="comprasPage >= comprasTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ─── VENDAS TAB ─────────────────────────────────────────────────────── -->
      <div v-if="secao === 'vendas'">
        <div class="flex items-center justify-between mb-4">
          <div class="flex gap-2 flex-wrap">
            <input v-model="vendasDataInicio" type="date" class="text-sm border rounded px-3 py-1.5" title="Data início" />
            <input v-model="vendasDataFim" type="date" class="text-sm border rounded px-3 py-1.5" title="Data fim" />
            <button @click="clearVendasFilters" class="text-sm text-gray-400 hover:text-gray-600">Limpar</button>
          </div>
          <button @click="router.push(`/agronegocio/vendas/nova?fazendaId=${fazendaId}`)" class="btn-primary">+ Nova Venda</button>
        </div>

        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 border-b text-xs text-gray-500">
              <tr>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setVendasSort('data')" class="flex items-center gap-1">Data {{ vendasSortIcon('data') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">Comprador</th>
                <th class="px-4 py-3 text-right font-medium">Animais</th>
                <th class="px-4 py-3 text-left font-medium">Modalidade</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setVendasSort('valorTotal')" class="flex items-center gap-1 ml-auto">Valor Total {{ vendasSortIcon('valorTotal') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">Frete</th>
                <th class="px-4 py-3 text-left font-medium">NF</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-if="vendasLoading"><td colspan="8" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
              <tr v-for="v in vendas" :key="v._id" v-else class="hover:bg-gray-50">
                <td class="px-4 py-3">{{ fmtDate(v.data) }}</td>
                <td class="px-4 py-3">{{ v.comprador ?? '—' }}</td>
                <td class="px-4 py-3 text-right">{{ v.animaisSnapshot.length }}</td>
                <td class="px-4 py-3 capitalize">{{ v.vendaEm }}</td>
                <td class="px-4 py-3 text-right font-medium text-green-700">{{ fmtBRL(v.valorTotal) }}</td>
                <td class="px-4 py-3 text-right">{{ fmtBRL(v.frete) }}</td>
                <td class="px-4 py-3 text-gray-500">{{ v.notaFiscal ?? '—' }}</td>
                <td class="px-4 py-3 text-right flex items-center justify-end gap-3">
                  <router-link :to="`/agronegocio/vendas/${v._id}`" class="text-xs text-blue-600 hover:underline">Ver</router-link>
                  <button @click="deleteVenda(v._id)" class="text-xs text-red-500 hover:underline">Excluir</button>
                </td>
              </tr>
              <tr v-if="vendas.length === 0 && !vendasLoading">
                <td colspan="8" class="px-4 py-8 text-center text-gray-400">Nenhuma venda registrada</td>
              </tr>
            </tbody>
          </table>
          <div class="px-4 py-3 border-t flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
            <div class="flex items-center gap-3">
              <span>{{ vendasTotal }} venda(s)</span>
              <select v-model.number="vendasLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
                <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
              </select>
            </div>
            <div class="flex items-center gap-1">
              <button @click="goVendasPage(1)" :disabled="vendasPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
              <button @click="goVendasPage(vendasPage - 1)" :disabled="vendasPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
              <button v-for="p in vendasVisiblePages" :key="p" @click="goVendasPage(p)"
                :class="p === vendasPage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
                class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
              <button @click="goVendasPage(vendasPage + 1)" :disabled="vendasPage >= vendasTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
              <button @click="goVendasPage(vendasTotalPages)" :disabled="vendasPage >= vendasTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ─── AREAS TAB ──────────────────────────────────────────────────────── -->
      <div v-if="secao === 'areas'">
        <div class="flex justify-end mb-4">
          <button @click="showAreaModal = true" class="btn-primary">+ Nova Área</button>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div v-for="area in areas" :key="area._id" class="bg-white rounded-xl border border-gray-200 p-4">
            <h3 class="font-semibold text-gray-900">{{ area.nome }}</h3>
            <p class="text-sm text-gray-500 mt-1">{{ TIPO_AREA_LABELS[area.tipo] ?? area.tipo }}</p>
            <div class="mt-2 text-sm text-gray-600">
              <span v-if="area.caracteristicasFisicas?.tamanho">{{ fmtNum(area.caracteristicasFisicas.tamanho) }} ha · </span>
              <span v-if="area.capacidadeUA">{{ fmtNum(area.capacidadeUA) }} UA</span>
            </div>
            <p v-if="area.observacoes" class="text-xs text-gray-400 mt-1">{{ area.observacoes }}</p>
          </div>
          <div v-if="areas.length === 0" class="col-span-3 text-center py-8 text-gray-400">Nenhuma área cadastrada</div>
        </div>
      </div>

      <!-- ─── CONFIG TAB ──────────────────────────────────────────────────────── -->
      <div v-if="secao === 'config'">
        <h3 class="text-base font-semibold text-gray-700 mb-4">Épocas Climáticas</h3>
        <p class="text-sm text-gray-500 mb-4">Defina quais meses correspondem a cada época na propriedade. Um mês só pode pertencer a uma época.</p>

        <div class="space-y-4">
          <div v-for="(label, key) in { aguas: 'Águas', seca: 'Seca', transicaoAguaSeca: 'Trans. Água→Seca', transicaoSecaAgua: 'Trans. Seca→Água' }" :key="key">
            <div class="flex items-center gap-3">
              <span class="text-sm font-medium w-40" :class="{
                'text-blue-600': key === 'aguas',
                'text-amber-600': key === 'seca',
                'text-orange-500': key === 'transicaoAguaSeca',
                'text-green-600': key === 'transicaoSecaAgua',
              }">{{ label }}</span>
              <div class="flex gap-1 flex-wrap">
                <button
                  v-for="(mLabel, idx) in MESES"
                  :key="idx+1"
                  @click="toggleMes(key as any, idx + 1)"
                  :class="[
                    'px-2 py-1 rounded text-xs font-medium border transition-colors',
                    (epocasForm as any)[key].includes(idx + 1)
                      ? key === 'aguas' ? 'bg-blue-600 text-white border-blue-600'
                      : key === 'seca' ? 'bg-amber-500 text-white border-amber-500'
                      : key === 'transicaoAguaSeca' ? 'bg-orange-400 text-white border-orange-400'
                      : 'bg-green-500 text-white border-green-500'
                      : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400',
                    epocaDoMes(idx + 1) !== null && !(epocasForm as any)[key].includes(idx + 1) ? 'opacity-30' : ''
                  ]"
                >{{ mLabel }}</button>
              </div>
            </div>
          </div>
        </div>

        <div class="mt-6">
          <button @click="saveEpocas" :disabled="epocasSaving" class="btn-primary">
            {{ epocasSaving ? 'Salvando...' : 'Salvar Épocas' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ── Modal Novo Lote ─────────────────────────────────────────────────── -->
    <div v-if="showLoteModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <h2 class="text-lg font-semibold mb-4">Novo Lote</h2>
        <div class="space-y-3">
          <input v-model="loteForm.nome" placeholder="Nome do lote" class="input-field w-full" />
          <div class="grid grid-cols-2 gap-3">
            <select v-model="loteForm.fase" class="input-field">
              <option v-for="(label, key) in FASE_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
            <select v-model="loteForm.categoria" class="input-field">
              <option v-for="(label, key) in CAT_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
          </div>
          <input v-model="loteForm.dataEntrada" type="date" class="input-field w-full" />
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500">Qtd Entrada</label>
              <input v-model.number="loteForm.quantidadeEntrada" type="number" min="1" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Peso Total (kg)</label>
              <input v-model.number="loteForm.pesoEntradaTotalKg" type="number" min="0" step="0.1" class="input-field w-full" />
            </div>
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showLoteModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitLote" :disabled="loteSubmitting" class="btn-primary flex-1">Salvar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Mover Área ───────────────────────────────────────────────── -->
    <div v-if="showMoverAreaModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-4">Mover Lote para Área</h2>
        <p class="text-sm text-gray-600 mb-3">Lote: <strong>{{ moverAreaLote?.nome }}</strong></p>
        <select v-model="novaAreaId" class="input-field w-full mb-4">
          <option :value="null">— Sem área —</option>
          <option v-for="a in areas" :key="a._id" :value="a._id">{{ a.nome }}</option>
        </select>
        <div class="flex gap-3">
          <button @click="showMoverAreaModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="moverArea" class="btn-primary flex-1">Confirmar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Registrar Manejo ─────────────────────────────────────────── -->
    <div v-if="showManejoModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-xl overflow-y-auto max-h-[90vh] p-6">
        <h2 class="text-lg font-semibold mb-4">Registrar Manejo</h2>
        <div class="space-y-3">

          <!-- Base fields -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Lote</label>
              <select v-model="manejoForm.lote" class="input-field w-full">
                <option value="">— Sem lote —</option>
                <option v-for="l in lotes" :key="l._id" :value="l._id">{{ l.nome }}</option>
              </select>
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Data</label>
              <input v-model="manejoForm.data" type="date" class="input-field w-full" />
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Tipo de Manejo</label>
            <select v-model="manejoForm.tipoManejo" class="input-field w-full">
              <option v-for="(label, key) in TIPO_MANEJO_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
          </div>

          <!-- Animal selection (when lote chosen and tipo is not entrada_lote) -->
          <div v-if="manejoForm.lote && !manejoShowEntrada" class="border border-gray-200 rounded-lg p-3">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-medium text-gray-600">
                Animais Alvo
                <span v-if="manejoForm.animaisAlvo.length > 0" class="ml-1 text-green-600">({{ manejoForm.animaisAlvo.length }} selecionados)</span>
              </span>
              <button @click="selectAllManejoAnimais" type="button"
                class="text-xs text-blue-600 hover:underline">Selecionar todos</button>
            </div>
            <input v-model="manejoAnimalSearch" type="text" placeholder="Filtrar por brinco..." class="input-field w-full text-sm mb-2" />
            <div v-if="manejoLoteAnimaisLoading" class="text-xs text-gray-400">Carregando...</div>
            <div v-else-if="manejoLoteAnimais.length === 0" class="text-xs text-gray-400">Nenhum animal ativo neste lote</div>
            <div v-else class="max-h-48 overflow-y-auto space-y-1">
              <label v-for="a in manejoLoteAnimaisFiltrados" :key="a._id"
                class="flex items-center gap-2 text-sm cursor-pointer hover:bg-gray-50 rounded px-1 py-0.5">
                <input type="checkbox" :value="a._id" :checked="manejoForm.animaisAlvo.includes(a._id)"
                  @change="toggleManejoAnimal(a._id)" class="rounded" />
                <span class="font-medium w-16 shrink-0">#{{ a.brinco }}</span>
                <span v-if="a.nome && !manejoShowPesagem" class="text-gray-500 truncate">{{ a.nome }}</span>
                <input v-if="manejoShowPesagem && manejoForm.animaisAlvo.includes(a._id)"
                  :value="manejoForm.dadosPesagem.pesagens.find(p => p.animalId === a._id)?.pesoKg ?? ''"
                  @input="onPesagemInput(a._id, ($event.target as HTMLInputElement).value)"
                  @click.stop
                  type="number" min="0" step="0.1" placeholder="kg"
                  class="input-field w-24 text-sm py-0.5 ml-auto" />
              </label>
            </div>
            <p v-if="manejoShowPesagem && manejoForm.dadosPesagem.pesagens.length > 0" class="text-xs text-blue-600 mt-2">
              Total: {{ manejoForm.dadosPesagem.pesagens.reduce((s, p) => s + (p.pesoKg ?? 0), 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) }} kg
              em {{ manejoForm.dadosPesagem.pesagens.length }} animal(is)
            </p>
          </div>

          <!-- Insumos (sanitário + nutricional) -->
          <div v-if="manejoShowInsumos" class="border border-gray-200 rounded-lg p-3">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-medium text-gray-600">Insumos</span>
              <button @click="addManejoInsumo" type="button" class="text-xs text-blue-600 hover:underline">+ Adicionar</button>
            </div>
            <div v-if="manejoForm.insumosUsados.length === 0" class="text-xs text-gray-400">Nenhum insumo</div>
            <div v-for="(ins, idx) in manejoForm.insumosUsados" :key="idx" class="space-y-1 mb-2">
              <div class="flex gap-2 items-center">
                <select :value="ins.estoqueItemId" @change="onInsumoItemChange(ins, ($event.target as HTMLSelectElement).value)"
                  class="input-field flex-1 text-sm">
                  <option value="">— Selecione item —</option>
                  <option v-for="ei in estoqueItensAll" :key="ei._id" :value="ei._id">{{ ei.nome }} ({{ ei.unidade }})</option>
                </select>
                <div class="flex flex-col items-start w-28">
                  <span class="text-xs text-gray-400 leading-none mb-0.5">{{ insumoLabel(ins.estoqueItemId) }}</span>
                  <input v-model.number="ins.quantidade" type="number" min="0" step="0.001" class="input-field w-full text-sm" />
                </div>
                <input v-model.number="ins.custoUnitario" type="number" min="0" step="0.01" placeholder="R$/un" readonly class="input-field w-20 text-sm bg-gray-50 cursor-not-allowed" />
                <button @click="removeManejoInsumo(idx)" class="text-red-400 hover:text-red-600 text-lg leading-none">×</button>
              </div>
              <p v-if="insumoTotalPreview(ins, ins.estoqueItemId)" class="text-xs text-blue-600 pl-1">
                {{ insumoTotalPreview(ins, ins.estoqueItemId) }}
              </p>
            </div>
          </div>

          <!-- Dados Venda (saida_abate / saida_venda) -->
          <div v-if="manejoShowVenda" class="border border-gray-200 rounded-lg p-3 space-y-2">
            <p class="text-xs font-medium text-gray-600 mb-1">Dados da Venda / Saída</p>
            <div class="grid grid-cols-2 gap-2">
              <input v-model="manejoForm.dadosVenda.compradorNome" placeholder="Comprador" class="input-field text-sm" />
              <input v-model="manejoForm.dadosVenda.notaFiscal" placeholder="NF (opcional)" class="input-field text-sm" />
              <input v-model.number="manejoForm.dadosVenda.quantidadeAnimais" type="number" min="1" placeholder="Qtd. animais" class="input-field text-sm" />
              <input v-model.number="manejoForm.dadosVenda.pesoTotalKg" type="number" min="0" step="0.1" placeholder="Peso total (kg)" class="input-field text-sm" />
              <input v-model.number="manejoForm.dadosVenda.arrobasTotais" type="number" min="0" step="0.01" placeholder="Arrobas totais" class="input-field text-sm" />
              <input v-model.number="manejoForm.dadosVenda.valorPorArroba" type="number" min="0" step="0.01" placeholder="Valor/@" class="input-field text-sm" />
              <input v-model.number="manejoForm.dadosVenda.valorTotal" type="number" min="0" step="0.01" placeholder="Valor total (R$)" class="input-field text-sm" />
              <input v-model="manejoForm.dadosVenda.destino" placeholder="Destino" class="input-field text-sm" />
            </div>
          </div>

          <!-- Dados Entrada (entrada_lote) -->
          <div v-if="manejoShowEntrada" class="border border-gray-200 rounded-lg p-3 space-y-2">
            <p class="text-xs font-medium text-gray-600 mb-1">Dados de Entrada</p>
            <div class="grid grid-cols-2 gap-2">
              <input v-model="manejoForm.dadosEntrada.fornecedorNome" placeholder="Fornecedor" class="input-field text-sm" />
              <input v-model="manejoForm.dadosEntrada.notaFiscal" placeholder="NF (opcional)" class="input-field text-sm" />
              <input v-model.number="manejoForm.dadosEntrada.quantidadeAnimais" type="number" min="1" placeholder="Qtd. animais" class="input-field text-sm" />
              <input v-model.number="manejoForm.dadosEntrada.pesoTotalKg" type="number" min="0" step="0.1" placeholder="Peso total (kg)" class="input-field text-sm" />
              <input v-model.number="manejoForm.dadosEntrada.valorTotal" type="number" min="0" step="0.01" placeholder="Valor total (R$)" class="input-field text-sm" />
              <input v-model="manejoForm.dadosEntrada.origemLocal" placeholder="Origem / Local" class="input-field text-sm" />
            </div>
          </div>

          <!-- Responsável + Observação -->
          <input v-model="manejoForm.responsavel" placeholder="Responsável (opcional)" class="input-field w-full" />
          <textarea v-model="manejoForm.observacao" placeholder="Observação (opcional)" rows="2" class="input-field w-full" />
        </div>

        <div class="flex gap-3 mt-5">
          <button @click="showManejoModal = false; resetManejoForm()" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitManejo" :disabled="manejoSubmitting" class="btn-primary flex-1">
            {{ manejoSubmitting ? 'Salvando...' : 'Salvar' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ── Modal Novo Item Estoque ────────────────────────────────────────── -->
    <div v-if="showEstoqueModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <h2 class="text-lg font-semibold mb-4">{{ editingEstoqueId ? 'Editar Item de Estoque' : 'Novo Item de Estoque' }}</h2>
        <div class="space-y-3">
          <input v-model="estoqueForm.nome" placeholder="Nome do item" class="input-field w-full" />
          <div class="grid grid-cols-2 gap-3">
            <select v-model="estoqueForm.natureza" class="input-field">
              <option v-for="(label, key) in NATUREZA_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
            <select v-model="estoqueForm.unidade" class="input-field">
              <option value="kg">kg</option>
              <option value="g">g</option>
              <option value="L">L</option>
              <option value="mL">mL</option>
              <option value="un">un</option>
              <option value="dose">dose</option>
              <option value="saco">saco</option>
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Estoque mínimo</label>
              <input v-model.number="estoqueForm.estoqueMinimo" type="number" min="0" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Custo Estimado (R$/un)</label>
              <input v-model.number="estoqueForm.custoEstimado" type="number" min="0" step="0.01" placeholder="0,00" class="input-field w-full" />
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Modo de Dosagem em Manejos</label>
            <select v-model="estoqueForm.modoDosagem" class="input-field w-full">
              <option value="total">Total (quantidade total informada)</option>
              <option value="por_animal">Por animal (qtd × nº animais)</option>
              <option value="por_kg">Por kg de peso vivo (dose × peso do animal)</option>
            </select>
          </div>
          <div v-if="estoqueForm.modoDosagem !== 'total'">
            <label class="text-xs text-gray-500 mb-1 block">
              Dose Padrão ({{ estoqueForm.modoDosagem === 'por_kg' ? `${estoqueForm.unidade}/kg` : `${estoqueForm.unidade}/animal` }})
            </label>
            <input v-model.number="estoqueForm.dosePadrao" type="number" min="0" step="0.001" placeholder="0.000" class="input-field w-full" />
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="closeEstoqueModal()" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitEstoqueItem" class="btn-primary flex-1">Salvar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Entrada Estoque ──────────────────────────────────────────── -->
    <div v-if="showEntradaModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-4">Registrar Entrada</h2>
        <div class="space-y-3">
          <div>
            <label class="text-xs text-gray-500">Quantidade</label>
            <input v-model.number="entradaForm.quantidade" type="number" min="0.001" step="0.001" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500">Custo Unitário (R$)</label>
            <input v-model.number="entradaForm.custoUnitario" type="number" min="0" step="0.01" class="input-field w-full" />
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showEntradaModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitEntrada" class="btn-primary flex-1">Confirmar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Novo Animal ───────────────────────────────────────────────── -->
    <div v-if="showAnimalModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <h2 class="text-lg font-semibold mb-4">Novo Animal</h2>
        <div class="space-y-3">
          <div>
            <label class="text-xs text-gray-500">Lote (obrigatório)</label>
            <select v-model="animalForm.lote" class="input-field w-full">
              <option value="">— Selecione o lote —</option>
              <option v-for="l in lotes" :key="l._id" :value="l._id">{{ l.nome }}</option>
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500">Brinco</label>
              <input v-model.number="animalForm.brinco" type="number" min="1" placeholder="Ex: 1" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Sexo</label>
              <select v-model="animalForm.sexo" class="input-field w-full">
                <option value="M">Macho</option>
                <option value="F">Fêmea</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500">Raça</label>
              <input v-model="animalForm.raca" placeholder="Ex: Nelore" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Categoria</label>
              <select v-model="animalForm.categoria" class="input-field w-full">
                <option v-for="(label, key) in CAT_LABELS" :key="key" :value="key">{{ label }}</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500">Data de Entrada</label>
              <input v-model="animalForm.dataEntrada" type="date" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Expectativa de Peso na Compra (kg)</label>
              <input v-model.number="animalForm.expectativaPesoCompraKg" type="number" min="0" step="0.1" class="input-field w-full" />
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500">Origem</label>
            <select v-model="animalForm.origem" class="input-field w-full">
              <option value="comprado">Comprado</option>
              <option value="nascido">Nascido na fazenda</option>
              <option value="transferido">Transferido</option>
            </select>
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showAnimalModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitAnimal" :disabled="animalSubmitting || !animalForm.lote" class="btn-primary flex-1">Salvar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Nova Área ────────────────────────────────────────────────── -->
    <div v-if="showAreaModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <h2 class="text-lg font-semibold mb-4">Nova Área</h2>
        <div class="space-y-3">
          <div>
            <label class="text-xs text-gray-500">Nome</label>
            <input v-model="areaForm.nome" placeholder="Ex: Piquete Norte" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500">Tipo</label>
            <select v-model="areaForm.tipo" class="input-field w-full">
              <option v-for="(label, key) in TIPO_AREA_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500">Tamanho (ha)</label>
              <input v-model.number="areaForm.tamanho" type="number" min="0" step="0.01" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Capacidade (UA)</label>
              <input v-model.number="areaForm.capacidadeUA" type="number" min="0" step="0.1" class="input-field w-full" />
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500">Observações</label>
            <textarea v-model="areaForm.observacoes" rows="2" placeholder="Opcional" class="input-field w-full" />
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showAreaModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitArea" :disabled="areaSubmitting || !areaForm.nome" class="btn-primary flex-1">Salvar</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.btn-primary { @apply px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50; }
.btn-secondary { @apply px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200; }
.input-field { @apply border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500; }
</style>
