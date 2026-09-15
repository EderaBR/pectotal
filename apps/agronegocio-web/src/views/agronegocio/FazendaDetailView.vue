<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import L from 'leaflet'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'
import { useFazendaDefaultStore } from '../../stores/fazendaDefault'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardHeader, CardContent, CardTitle, CardDescription } from '@/components/ui/card'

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
  transferencia_area: 'Transferência de Área', mortalidade: 'Mortalidade', troca_lote: 'Troca de Lote', outro: 'Outro',
}
const NATUREZA_LABELS: Record<string, string> = {
  farmacia: 'Farmácia', nutricional: 'Nutricional', nutricional_acabado: 'Nutricional Acabado', reproducao: 'Reprodução', outro: 'Outro'
}

// ── State ────────────────────────────────────────────────────────────────────
// activeTab removed — secao is derived from route.params.secao above

interface Fazenda {
  _id: string; nome: string; grupoAgro?: { nome: string }; areaTotal?: number
  estado?: string; cidade?: string
  localizacaoMapa?: {
    center: { lat: number; lng: number }
    zoom: number
    bounds?: { ne: { lat: number; lng: number }; sw: { lat: number; lng: number } }
  }
  epocasClimaticas?: { aguas: number[]; seca: number[]; transicaoAguaSeca: number[]; transicaoSecaAgua: number[] }
}
const fazenda = ref<Fazenda | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)

// ── Lotes ────────────────────────────────────────────────────────────────────
interface LoteGado {
  _id: string; nome: string; fase?: string; categoria?: string; status: string
  quantidadeAtual: number; pesoEntradaTotalKg: number; pesoAtualTotalKg?: number
  dataEntrada: string; observacao?: string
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
const showLoteModal  = ref(false)
const editingLoteId  = ref<string | null>(null)
const loteForm = ref({
  nome: '', fase: 'engorda', categoria: 'novilho', status: 'ativo',
  dataEntrada: '', quantidadeEntrada: 1, pesoEntradaTotalKg: 0,
  pesoAtualTotalKg: 0, observacao: '',
})
const loteSubmitting = ref(false)

function openNewLote() {
  editingLoteId.value = null
  // fase/categoria/quantidade não são pedidos aqui — o lote se classifica
  // sozinho a partir dos animais atribuídos a ele (compra, etc).
  loteForm.value = { nome: '', fase: '', categoria: '', status: 'ativo', dataEntrada: new Date().toISOString().slice(0, 10), quantidadeEntrada: 0, pesoEntradaTotalKg: 0, pesoAtualTotalKg: 0, observacao: '' }
  showLoteModal.value = true
}

function openEditLote(lote: LoteGado) {
  editingLoteId.value = lote._id
  loteForm.value = {
    nome:              lote.nome,
    fase:              lote.fase ?? '',
    categoria:         lote.categoria ?? '',
    status:            lote.status,
    dataEntrada:       lote.dataEntrada?.slice(0, 10) ?? '',
    quantidadeEntrada: lote.quantidadeAtual,
    pesoEntradaTotalKg: lote.pesoEntradaTotalKg,
    pesoAtualTotalKg:  lote.pesoAtualTotalKg ?? 0,
    observacao:        lote.observacao ?? '',
  }
  showLoteModal.value = true
}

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
    if (editingLoteId.value) {
      await apiFetch(`/lotes/${editingLoteId.value}`, {
        method: 'PATCH',
        body: JSON.stringify({
          nome:             loteForm.value.nome,
          fase:             loteForm.value.fase || undefined,
          categoria:        loteForm.value.categoria || undefined,
          status:           loteForm.value.status,
          pesoAtualTotalKg: loteForm.value.pesoAtualTotalKg || undefined,
          observacao:       loteForm.value.observacao || undefined,
        }),
      })
    } else {
      await apiFetch('/lotes', {
        method: 'POST',
        body: JSON.stringify({
          nome: loteForm.value.nome,
          fazenda: fazendaId,
          dataEntrada: loteForm.value.dataEntrada,
          observacao: loteForm.value.observacao || undefined,
        }),
      })
    }
    showLoteModal.value = false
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
  pesagens: Array<{ data: string; pesoKg: number; gmdDesdeAnterior?: number }>
}
const animais = ref<Animal[]>([])
const animaisTotal = ref(0)
const animaisSummary = ref<{ avgPesoAtualKg: number | null; avgGmdTotalKg: number | null; avgPesoEntradaKg: number | null } | null>(null)
const animaisPage = ref(1)
const animaisLimit = ref(20)
const animaisLoading = ref(false)
const animaisLoteFilter = ref('')
const animaisStatusFilter = ref('ativo')
const showAnimaisFilters = ref(false)
const filterGmdMin       = ref<number | ''>('')
const filterGmdMax       = ref<number | ''>('')
const filterPesoAtualMin = ref<number | ''>('')
const filterPesoAtualMax = ref<number | ''>('')
const filterPesoInicMin  = ref<number | ''>('')
const filterPesoInicMax  = ref<number | ''>('')
const filterDuracaoMin   = ref<number | ''>('')
const filterDuracaoMax   = ref<number | ''>('')

const activeRangeFilters = computed(() =>
  [filterGmdMin.value, filterGmdMax.value,
   filterPesoAtualMin.value, filterPesoAtualMax.value,
   filterPesoInicMin.value, filterPesoInicMax.value,
   filterDuracaoMin.value, filterDuracaoMax.value].filter(v => v !== '').length
)

// ── Bulk selection ────────────────────────────────────────────────────────────
const selectedAnimalIds = ref<string[]>([])
const bulkTipoManejo = ref('pesagem')
const bulkCreating = ref(false)

const allPageSelected = computed(() =>
  animais.value.length > 0 && animais.value.every(a => selectedAnimalIds.value.includes(a._id))
)
const somePageSelected = computed(() =>
  animais.value.some(a => selectedAnimalIds.value.includes(a._id)) && !allPageSelected.value
)

function toggleSelectAll() {
  if (allPageSelected.value) {
    selectedAnimalIds.value = selectedAnimalIds.value.filter(id => !animais.value.some(a => a._id === id))
  } else {
    const newIds = animais.value.map(a => a._id).filter(id => !selectedAnimalIds.value.includes(id))
    selectedAnimalIds.value = [...selectedAnimalIds.value, ...newIds]
  }
}
function toggleAnimal(id: string) {
  if (selectedAnimalIds.value.includes(id)) {
    selectedAnimalIds.value = selectedAnimalIds.value.filter(i => i !== id)
  } else {
    selectedAnimalIds.value = [...selectedAnimalIds.value, id]
  }
}

async function criarManejoEmLote() {
  if (!selectedAnimalIds.value.length || bulkCreating.value) return
  bulkCreating.value = true
  try {
    const manejo = await apiFetch<{ _id: string }>('/manejo-agro', {
      method: 'POST',
      body: JSON.stringify({
        fazenda: fazendaId,
        animaisAlvo: selectedAnimalIds.value,
        data: new Date().toISOString(),
        tipoManejo: bulkTipoManejo.value,
      }),
    })
    selectedAnimalIds.value = []
    router.push(`/agronegocio/manejos/${manejo._id}`)
  } catch (e: any) {
    alert(e.message ?? 'Erro ao criar manejo')
  } finally {
    bulkCreating.value = false
  }
}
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
function clearAnimaisFilters() {
  animaisLoteFilter.value = ''; animaisStatusFilter.value = ''
  filterGmdMin.value = ''; filterGmdMax.value = ''
  filterPesoAtualMin.value = ''; filterPesoAtualMax.value = ''
  filterPesoInicMin.value = ''; filterPesoInicMax.value = ''
  filterDuracaoMin.value = ''; filterDuracaoMax.value = ''
  animaisPage.value = 1; fetchAnimais()
}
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
  // range filters — GMD entered as g/dia → stored as kg/dia; peso in @s → stored as kg
  if (filterGmdMin.value !== '')       q.set('gmdMin',        String(Number(filterGmdMin.value) / 1000))
  if (filterGmdMax.value !== '')       q.set('gmdMax',        String(Number(filterGmdMax.value) / 1000))
  if (filterPesoAtualMin.value !== '') q.set('pesoAtualMin',  String(Number(filterPesoAtualMin.value) * 30))
  if (filterPesoAtualMax.value !== '') q.set('pesoAtualMax',  String(Number(filterPesoAtualMax.value) * 30))
  if (filterPesoInicMin.value !== '')  q.set('pesoInicialMin', String(Number(filterPesoInicMin.value) * 30))
  if (filterPesoInicMax.value !== '')  q.set('pesoInicialMax', String(Number(filterPesoInicMax.value) * 30))
  if (filterDuracaoMin.value !== '')   q.set('duracaoMin',    String(filterDuracaoMin.value))
  if (filterDuracaoMax.value !== '')   q.set('duracaoMax',    String(filterDuracaoMax.value))
  const res = await apiFetch<{ data: Animal[]; total: number; summary: { avgPesoAtualKg: number | null; avgGmdTotalKg: number | null } }>(`/animais-agro?${q}`)
  animais.value = res.data; animaisTotal.value = res.total; animaisSummary.value = res.summary
  animaisLoading.value = false
}

watch([animaisLoteFilter, animaisStatusFilter], () => { animaisPage.value = 1; fetchAnimais() })

let rangeFilterTimer: ReturnType<typeof setTimeout> | null = null
watch([filterGmdMin, filterGmdMax, filterPesoAtualMin, filterPesoAtualMax, filterPesoInicMin, filterPesoInicMax, filterDuracaoMin, filterDuracaoMax], () => {
  if (rangeFilterTimer) clearTimeout(rangeFilterTimer)
  rangeFilterTimer = setTimeout(() => { animaisPage.value = 1; fetchAnimais() }, 400)
})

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
const manejoShowInsumos       = computed(() =>
  ['vacinacao','vermifugacao','carrapaticida','exame_sanitario','tratamento','suplementacao','mineralizacao'].includes(manejoForm.value.tipoManejo)
)
const manejoShowVenda         = computed(() => ['saida_abate','saida_venda'].includes(manejoForm.value.tipoManejo))
const manejoShowEntrada       = computed(() => manejoForm.value.tipoManejo === 'entrada_lote')
const manejoShowPesagem       = computed(() => manejoForm.value.tipoManejo === 'pesagem')
const manejoShowTransferencia = computed(() => manejoForm.value.tipoManejo === 'transferencia_area')

const manejoNovaAreaId   = ref('')
const manejoLoteAreaAtual = computed(() =>
  lotes.value.find(l => l._id === manejoForm.value.lote)?.area ?? null
)

watch(() => manejoForm.value.tipoManejo, () => { manejoNovaAreaId.value = '' })
watch(() => manejoForm.value.lote,       () => { manejoNovaAreaId.value = '' })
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
  manejoNovaAreaId.value = ''
  manejoNovoPiqueteId.value = ''
  manejoDestPiquetes.value = []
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
      dadosTransferencia: manejoShowTransferencia.value ? {
        areaDestino:    manejoNovaAreaId.value || undefined,
        piqueteDestino: manejoNovoPiqueteId.value || undefined,
      } : undefined,
      responsavel: f.responsavel || undefined,
      observacao:  f.observacao || undefined,
    }
    await apiFetch('/manejo-agro', { method: 'POST', body: JSON.stringify(body) })
    if (manejoShowTransferencia.value && f.lote) {
      await apiFetch(`/lotes/${f.lote}/mover-area`, {
        method: 'POST',
        body: JSON.stringify({
          areaId:    manejoNovaAreaId.value || null,
          piqueteId: manejoNovoPiqueteId.value || null,
        }),
      })
      await fetchLotes()
    }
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
const estoqueForm = ref({ nome: '', natureza: 'farmacia', unidade: 'un', estoqueMinimo: 0, custoEstimado: null as number | null, modoDosagem: 'total', dosePadrao: null as number | null })

// ── Pedidos de Compra (única via de entrada no estoque) ─────────────────────
interface PedidoCompraEstoque {
  _id: string; data: string; fornecedor?: { nome: string }
  itens: Array<{ estoqueItemNome: string; quantidadeSolicitada: number }>
  valorTotal: number; status: 'pendente' | 'recebido' | 'cancelado'
}
const pedidosCompra = ref<PedidoCompraEstoque[]>([])
const pedidosLoading = ref(false)

async function fetchPedidosCompra() {
  pedidosLoading.value = true
  try {
    const res = await apiFetch<{ data: PedidoCompraEstoque[]; total: number }>(`/pedidos-compra-estoque?fazendaId=${fazendaId}&limit=20`)
    pedidosCompra.value = res.data
  } catch (_) { pedidosCompra.value = [] }
  finally { pedidosLoading.value = false }
}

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

// ── Areas ─────────────────────────────────────────────────────────────────────
interface AreaAgro { _id: string; nome: string; tipo: string; caracteristicasFisicas?: { tamanho?: number }; capacidadeUA?: number; observacoes?: string }
const areas = ref<AreaAgro[]>([])

const TIPO_AREA_LABELS: Record<string, string> = {
  pastagem: 'Pastagem', pastagem_rotacionada: 'Pastagem Rotacionada', capineira: 'Capineira',
  ARL: 'ARL', APP: 'APP', confinamento: 'Confinamento', 'semi-confinamento': 'Semi-confinamento',
}

const showAreaModal   = ref(false)
const editingAreaId   = ref<string | null>(null)
const areaForm        = ref({ nome: '', tipo: 'pastagem', tamanho: 0, capacidadeUA: 0, observacoes: '' })
const areaSubmitting  = ref(false)
const deletingAreaId  = ref<string | null>(null)

function openNewArea() {
  editingAreaId.value = null
  areaForm.value = { nome: '', tipo: 'pastagem', tamanho: 0, capacidadeUA: 0, observacoes: '' }
  showAreaModal.value = true
}

function openEditArea(area: AreaAgro) {
  editingAreaId.value = area._id
  areaForm.value = {
    nome:        area.nome,
    tipo:        area.tipo,
    tamanho:     area.caracteristicasFisicas?.tamanho ?? 0,
    capacidadeUA: area.capacidadeUA ?? 0,
    observacoes: area.observacoes ?? '',
  }
  showAreaModal.value = true
}

async function submitArea() {
  areaSubmitting.value = true
  try {
    const body = {
      nome: areaForm.value.nome,
      tipo: areaForm.value.tipo,
      caracteristicasFisicas: areaForm.value.tamanho ? { tamanho: areaForm.value.tamanho } : undefined,
      capacidadeUA: areaForm.value.capacidadeUA || undefined,
      observacoes: areaForm.value.observacoes || undefined,
    }
    if (editingAreaId.value) {
      await apiFetch(`/areas-agro/${editingAreaId.value}`, { method: 'PATCH', body: JSON.stringify(body) })
    } else {
      await apiFetch('/areas-agro', { method: 'POST', body: JSON.stringify({ ...body, fazenda: fazendaId }) })
    }
    showAreaModal.value = false
    await fetchAreas()
  } catch (e: any) { alert(e.message) }
  finally { areaSubmitting.value = false }
}

async function deleteArea(id: string) {
  if (!confirm('Excluir esta área?')) return
  deletingAreaId.value = id
  try {
    await apiFetch(`/areas-agro/${id}`, { method: 'DELETE' })
    await fetchAreas()
  } catch (e: any) { alert(e.message) }
  finally { deletingAreaId.value = null }
}

interface AreaLote { _id: string; nome: string; fase: string; status: string; quantidadeAtual: number; atual: boolean; periodos: Array<{ dataEntrada: string; dataSaida: string | null }> }
const areaLotes = ref<Record<string, AreaLote[]>>({})
const areaLotesExpanded = ref<Record<string, boolean>>({})
const areaPiqueteCount = ref<Record<string, number>>({})

async function fetchAreas() {
  const res = await apiFetch<{ data: AreaAgro[]; total: number }>(`/areas-agro?fazendaId=${fazendaId}&limit=100`)
  areas.value = res.data
  await refreshPiqueteCounts()
}

async function refreshPiqueteCounts() {
  const rotacionadas = areas.value.filter(a => a.tipo === 'pastagem_rotacionada')
  if (rotacionadas.length === 0) return
  const res = await apiFetch<{ data: Array<{ area: { _id: string } }>; total: number }>(
    `/piquetes?fazendaId=${fazendaId}&limit=500&sortBy=nome&sortOrder=asc`
  )
  const counts: Record<string, number> = {}
  for (const p of res.data) {
    const areaId = typeof p.area === 'string' ? p.area : (p.area as any)?._id
    if (areaId) counts[areaId] = (counts[areaId] ?? 0) + 1
  }
  areaPiqueteCount.value = counts
}

async function toggleAreaLotes(areaId: string) {
  areaLotesExpanded.value[areaId] = !areaLotesExpanded.value[areaId]
  if (areaLotesExpanded.value[areaId] && !areaLotes.value[areaId]) {
    const data = await apiFetch<AreaLote[]>(`/areas-agro/${areaId}/lotes`)
    areaLotes.value[areaId] = data
  }
}

// ── Piquetes ──────────────────────────────────────────────────────────────────
interface Piquete { _id: string; nome: string; tamanho?: number }

const showPiqueteModal    = ref(false)
const piqueteArea         = ref<AreaAgro | null>(null)
const piqueteNumero       = ref(4)
const piqueteRows         = ref<{ nome: string; tamanho: number | null }[]>([])
const piqueteSubmitting   = ref(false)

const piqueteSomaTamanhos = computed(() =>
  piqueteRows.value.reduce((s, r) => s + (Number(r.tamanho) || 0), 0)
)
const piqueteAreaTamanho  = computed(() => piqueteArea.value?.caracteristicasFisicas?.tamanho ?? 0)
const piqueteSomaValida   = computed(() =>
  piqueteAreaTamanho.value === 0 || piqueteSomaTamanhos.value <= piqueteAreaTamanho.value + 0.001
)

async function openPiqueteConfig(area: AreaAgro) {
  piqueteArea.value = area
  piqueteRows.value = []
  showPiqueteModal.value = true
  try {
    const res = await apiFetch<{ data: Array<{ _id: string; nome: string; tamanho?: number }> }>(
      `/piquetes?areaId=${area._id}&limit=100&sortBy=nome&sortOrder=asc`
    )
    if (res.data.length > 0) {
      piqueteRows.value = [...res.data]
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' }))
        .map(p => ({ nome: p.nome, tamanho: p.tamanho ?? null }))
      piqueteNumero.value = res.data.length
    } else {
      piqueteNumero.value = 4
      distribuirPiquetes()
    }
  } catch (e: any) { alert(e.message) }
}

function distribuirPiquetes() {
  const n = Math.max(1, piqueteNumero.value)
  const tamanhoTotal = piqueteAreaTamanho.value
  const tamanhoBase = tamanhoTotal > 0 ? +(tamanhoTotal / n).toFixed(4) : null
  piqueteRows.value = Array.from({ length: n }, (_, i) => ({
    nome: `Piquete ${i + 1}`,
    tamanho: tamanhoBase,
  }))
}

async function submitPiquetes() {
  if (!piqueteArea.value) return
  piqueteSubmitting.value = true
  try {
    await apiFetch('/piquetes/bulk', {
      method: 'POST',
      body: JSON.stringify({
        areaId:   piqueteArea.value._id,
        piquetes: piqueteRows.value.map(r => ({
          nome:    r.nome,
          tamanho: (Number(r.tamanho) > 0) ? Number(r.tamanho) : undefined,
        })),
      }),
    })
    showPiqueteModal.value = false
    await refreshPiqueteCounts()
    // Reload piquetes for the area in the manejo dropdown cache
    if (manejoNovaAreaId.value === piqueteArea.value._id) {
      await fetchManejoPiquetes(piqueteArea.value._id)
    }
  } catch (e: any) { alert(e.message) }
  finally { piqueteSubmitting.value = false }
}

// Piquetes for manejo transferencia
const manejoNovoPiqueteId   = ref('')
const manejoDestPiquetes    = ref<Piquete[]>([])
const manejoDestAreaObj     = computed(() => areas.value.find(a => a._id === manejoNovaAreaId.value) ?? null)
const manejoDestEhRotac     = computed(() => manejoDestAreaObj.value?.tipo === 'pastagem_rotacionada')

async function fetchManejoPiquetes(areaId: string) {
  const res = await apiFetch<{ data: Piquete[] }>(`/piquetes?areaId=${areaId}&limit=100&sortBy=nome&sortOrder=asc`)
  manejoDestPiquetes.value = res.data
}

watch(manejoNovaAreaId, async (id) => {
  manejoNovoPiqueteId.value = ''
  manejoDestPiquetes.value = []
  if (id && manejoDestEhRotac.value) {
    await fetchManejoPiquetes(id)
  }
})

// ── Overview KPIs ─────────────────────────────────────────────────────────────
const kpiAnimais = computed(() => lotes.value.reduce((s, l) => s + l.quantidadeAtual, 0))
const kpiPesoTotal = computed(() => lotes.value.reduce((s, l) => s + (l.pesoAtualTotalKg ?? l.pesoEntradaTotalKg), 0))

const EPOCAS_BAR: Record<string, { label: string; bar: string; dot: string }> = {
  aguas:             { label: 'Águas',            bar: 'bg-blue-600 text-white',   dot: 'bg-blue-600' },
  seca:              { label: 'Seca',             bar: 'bg-amber-700 text-white',  dot: 'bg-amber-700' },
  transicaoAguaSeca: { label: 'Trans. Água→Seca', bar: 'bg-orange-400 text-white', dot: 'bg-orange-400' },
  transicaoSecaAgua: { label: 'Trans. Seca→Água', bar: 'bg-green-500 text-white',  dot: 'bg-green-500' },
}
function epocaBarClass(m: number): string {
  const key = epocaDoMes(m)
  return key ? EPOCAS_BAR[key].bar : 'bg-muted text-muted-foreground'
}
function fmtPeso(kg: number): string {
  return kg >= 1000
    ? `${(kg / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`
    : `${kg.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kg`
}

// ── Mapa Leaflet + Mapbox ─────────────────────────────────────────────────────
const MAPBOX_TOKEN = (import.meta.env.VITE_MAPBOX_TOKEN ?? '') as string

const mapEl       = ref<HTMLDivElement | null>(null)
const mapMode     = ref<'view' | 'draw'>('view')
const drawCorner1 = ref<L.LatLng | null>(null)
const pendingLoc  = ref<{ center: { lat: number; lng: number }; zoom: number; bounds: { ne: { lat: number; lng: number }; sw: { lat: number; lng: number } } } | null>(null)
const savingLoc   = ref(false)

let leafletMap:  L.Map | null = null
let drawnRect:   L.Rectangle | null = null
let previewRect: L.Rectangle | null = null

function buildTileLayer(): L.TileLayer {
  if (MAPBOX_TOKEN) {
    return L.tileLayer(
      `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/tiles/512/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`,
      { attribution: '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright">OSM</a>', tileSize: 512, zoomOffset: -1, maxZoom: 22 }
    )
  }
  return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19,
  })
}

async function geocodeCidade(cidade?: string, estado?: string): Promise<{ lat: number; lng: number } | null> {
  const q = [cidade, estado, 'Brasil'].filter(Boolean).join(', ')
  if (!q.trim()) return null
  try {
    if (MAPBOX_TOKEN) {
      const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json?country=br&limit=1&access_token=${MAPBOX_TOKEN}`)
      const d = await r.json()
      const c = d?.features?.[0]?.center
      if (c) return { lat: c[1], lng: c[0] }
    } else {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=br`, { headers: { 'Accept-Language': 'pt-BR' } })
      const d = await r.json()
      if (d?.[0]) return { lat: parseFloat(d[0].lat), lng: parseFloat(d[0].lon) }
    }
  } catch { /* ignore */ }
  return null
}

function applyRect(bounds: L.LatLngBounds) {
  drawnRect?.remove()
  drawnRect = L.rectangle(bounds, { color: '#2563eb', weight: 2, fillColor: '#2563eb', fillOpacity: 0.08 }).addTo(leafletMap!)
  leafletMap!.fitBounds(bounds, { padding: [24, 24] })
  const center = bounds.getCenter()
  pendingLoc.value = {
    center: { lat: center.lat, lng: center.lng },
    zoom:   leafletMap!.getZoom(),
    bounds: { ne: { lat: bounds.getNorthEast().lat, lng: bounds.getNorthEast().lng }, sw: { lat: bounds.getSouthWest().lat, lng: bounds.getSouthWest().lng } },
  }
}

function onMapClick(e: L.LeafletMouseEvent) {
  if (mapMode.value !== 'draw') return
  if (!drawCorner1.value) {
    drawCorner1.value = e.latlng
  } else {
    previewRect?.remove(); previewRect = null
    applyRect(L.latLngBounds(drawCorner1.value, e.latlng))
    mapMode.value = 'view'
    drawCorner1.value = null
    if (leafletMap) leafletMap.getContainer().style.cursor = ''
  }
}

function onMouseMove(e: L.LeafletMouseEvent) {
  if (mapMode.value !== 'draw' || !drawCorner1.value) return
  previewRect?.remove()
  previewRect = L.rectangle(L.latLngBounds(drawCorner1.value, e.latlng), {
    color: '#2563eb', weight: 1.5, dashArray: '5 5', fillOpacity: 0.05,
  }).addTo(leafletMap!)
}

function toggleDrawMode() {
  if (mapMode.value === 'draw') {
    previewRect?.remove(); previewRect = null
    drawCorner1.value = null
    mapMode.value = 'view'
    if (leafletMap) leafletMap.getContainer().style.cursor = ''
  } else {
    pendingLoc.value = null
    drawCorner1.value = null
    mapMode.value = 'draw'
    if (leafletMap) leafletMap.getContainer().style.cursor = 'crosshair'
  }
  // Resize after CSS transition completes (300ms)
  setTimeout(() => leafletMap?.invalidateSize(), 320)
}

async function saveLocalizacao() {
  if (!pendingLoc.value) return
  savingLoc.value = true
  try {
    await apiFetch(`/fazendas/${fazendaId}`, { method: 'PATCH', body: JSON.stringify({ localizacaoMapa: pendingLoc.value }) })
    if (fazenda.value) fazenda.value.localizacaoMapa = pendingLoc.value
    pendingLoc.value = null
  } catch (e: any) { alert(e.message) }
  finally { savingLoc.value = false }
}

async function initMap() {
  if (!mapEl.value || !fazenda.value) return
  leafletMap?.remove(); leafletMap = null; drawnRect = null

  const faz = fazenda.value
  let center: [number, number] = [-14.235, -51.925]
  let zoom = 4

  if (faz.localizacaoMapa?.center) {
    center = [faz.localizacaoMapa.center.lat, faz.localizacaoMapa.center.lng]
    zoom   = faz.localizacaoMapa.zoom
  } else if (faz.cidade || faz.estado) {
    const g = await geocodeCidade(faz.cidade, faz.estado)
    if (g) { center = [g.lat, g.lng]; zoom = 11 }
  }

  // Guard: element may have been removed while geocoding awaited
  if (!mapEl.value) return

  leafletMap = L.map(mapEl.value, { zoomControl: true, scrollWheelZoom: false }).setView(center, zoom)
  buildTileLayer().addTo(leafletMap)
  leafletMap.on('click', onMapClick)
  leafletMap.on('mousemove', onMouseMove)
  // Force Leaflet to recalculate container size (needed when container was hidden)
  leafletMap.invalidateSize()

  if (faz.localizacaoMapa?.bounds) {
    const b = faz.localizacaoMapa.bounds
    drawnRect = L.rectangle(
      L.latLngBounds([b.sw.lat, b.sw.lng], [b.ne.lat, b.ne.lng]),
      { color: '#2563eb', weight: 2, fillColor: '#2563eb', fillOpacity: 0.08 }
    ).addTo(leafletMap)
    leafletMap.fitBounds(drawnRect.getBounds(), { padding: [24, 24] })
  }
}


onBeforeUnmount(() => { leafletMap?.remove(); leafletMap = null })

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
  status?: 'pendente_atribuicao' | 'completa'; quantidadeAnimais?: number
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
  statusApuracaoRendimento?: 'nao_aplicavel' | 'pendente' | 'apurado'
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
  // Init map AFTER loading=false so the v-else DOM block is rendered
  if (secao.value === 'resumo' && fazenda.value) {
    await nextTick()
    initMap()
  }
}

watch(secao, async (tab, prevTab) => {
  if (tab === 'animais' && animais.value.length === 0) fetchAnimais()
  if (tab === 'manejo'  && manejos.value.length === 0) fetchManejos()
  if (tab === 'estoque' && estoqueItens.value.length === 0) fetchEstoque()
  if (tab === 'pedidos-compra' && pedidosCompra.value.length === 0) fetchPedidosCompra()
  if (tab === 'compras' && compras.value.length === 0) fetchCompras()
  if (tab === 'vendas'  && vendas.value.length === 0) fetchVendas()
  // Entering resumo after fazenda already loaded (navigation between tabs)
  if (tab === 'resumo' && fazenda.value && !leafletMap) {
    await nextTick()
    initMap()
  }
  // Leaving resumo: destroy map to free resources
  if (prevTab === 'resumo' && tab !== 'resumo') {
    previewRect?.remove(); drawnRect?.remove()
    leafletMap?.remove(); leafletMap = null
    mapMode.value = 'view'; pendingLoc.value = null; drawCorner1.value = null
  }
}, { immediate: true })

onMounted(init)

function fmtDate(d: string) { return d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—' }
function fmtNum(n?: number) { return n != null ? n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—' }
function fmtBRL(n?: number) { return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }
function pesoAtualMedio(lote: LoteGado) {
  const total = lote.pesoAtualTotalKg ?? lote.pesoEntradaTotalKg
  return lote.quantidadeAtual > 0 ? total / lote.quantidadeAtual : 0
}
function pesoUltimoAnimal(a: Animal) {
  return a.pesagens.length ? a.pesagens[a.pesagens.length - 1].pesoKg : a.pesoEntradaKg
}
function duracaoDias(a: Animal) {
  if (a.pesagens.length < 2) return null
  return Math.round((new Date(a.pesagens[a.pesagens.length - 1].data).getTime() - new Date(a.pesagens[0].data).getTime()) / 86400000)
}
function gmdPeriodo(a: Animal) {
  const dias = duracaoDias(a)
  if (!dias) return null
  return ((a.pesagens[a.pesagens.length - 1].pesoKg - a.pesagens[0].pesoKg) / dias * 1000)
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
      <!-- ─── RESUMO ───────────────────────────────────────────────────────────── -->
      <div v-if="secao === 'resumo'" class="space-y-6">

        <!-- Info cards + KPIs -->
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Card class="col-span-2 sm:col-span-2">
            <CardContent class="pt-5 pb-4 space-y-1">
              <p class="text-xs text-muted-foreground uppercase tracking-wide font-medium">Fazenda</p>
              <p class="text-xl font-semibold leading-tight">{{ fazenda!.nome }}</p>
              <p class="text-sm text-muted-foreground">{{ fazenda!.grupoAgro?.nome ?? '—' }}</p>
              <p v-if="fazenda!.estado || fazenda!.cidade" class="text-sm text-muted-foreground">
                {{ [fazenda!.cidade, fazenda!.estado].filter(Boolean).join(', ') }}
              </p>
              <p class="text-sm font-medium pt-1">
                {{ fazenda!.areaTotal ? fmtNum(fazenda!.areaTotal) + ' ha' : '—' }}
                <span class="text-muted-foreground font-normal"> área total</span>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent class="pt-5 pb-4">
              <p class="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-1">Animais</p>
              <p class="text-3xl font-bold tracking-tight">{{ kpiAnimais.toLocaleString('pt-BR') }}</p>
              <p class="text-xs text-muted-foreground mt-1">em {{ lotesTotal }} lote(s) ativo(s)</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent class="pt-5 pb-4">
              <p class="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-1">Peso Total</p>
              <p class="text-3xl font-bold tracking-tight">{{ fmtPeso(kpiPesoTotal) }}</p>
              <p class="text-xs text-muted-foreground mt-1">
                {{ kpiAnimais > 0 ? fmtPeso(kpiPesoTotal / kpiAnimais) + '/cab.' : '—' }}
              </p>
            </CardContent>
          </Card>
        </div>

        <!-- Épocas climáticas -->
        <Card v-if="epocasForm.aguas.length || epocasForm.seca.length || epocasForm.transicaoAguaSeca.length || epocasForm.transicaoSecaAgua.length">
          <CardContent class="pt-5 pb-4 space-y-3">
            <p class="text-sm font-medium">Épocas Climáticas</p>
            <div class="flex rounded-md overflow-hidden border h-8">
              <div v-for="m in 12" :key="m"
                :class="['flex-1 flex items-center justify-center text-[10px] font-semibold select-none', epocaBarClass(m)]">
                {{ MESES[m - 1].slice(0, 1) }}
              </div>
            </div>
            <div class="flex flex-wrap gap-x-4 gap-y-1">
              <span v-for="(cfg, key) in EPOCAS_BAR" :key="key"
                v-show="epocasForm[key as keyof typeof epocasForm].length > 0"
                class="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span :class="['w-2.5 h-2.5 rounded-full shrink-0', cfg.dot]"></span>
                {{ cfg.label }}
              </span>
            </div>
          </CardContent>
        </Card>

        <!-- Mapa de localização -->
        <Card class="overflow-hidden">
          <div class="flex items-center justify-between px-5 pt-4 pb-3">
            <p class="text-sm font-medium">Localização</p>
            <div class="flex items-center gap-2">
              <span v-if="mapMode === 'draw'" class="text-xs text-primary font-medium animate-pulse">
                {{ drawCorner1 ? 'Clique no 2º canto da fazenda' : 'Clique no 1º canto da fazenda' }}
              </span>
              <Button v-if="pendingLoc && mapMode === 'view'" size="sm" :disabled="savingLoc" @click="saveLocalizacao">
                {{ savingLoc ? 'Salvando...' : 'Salvar área' }}
              </Button>
              <Button size="sm" variant="outline" @click="toggleDrawMode">
                {{ mapMode === 'draw' ? 'Cancelar' : fazenda!.localizacaoMapa?.bounds ? 'Redefinir área' : 'Definir área' }}
              </Button>
            </div>
          </div>

          <!-- mapEl always in DOM so ref is never null; v-show controls visibility -->
          <div v-show="secao === 'resumo'" ref="mapEl" class="relative transition-[height] duration-300 ease-in-out"
               :style="{ height: mapMode === 'draw' ? '1152px' : '288px' }">
            <!-- overlay when no location data yet -->
            <div v-if="fazenda && !fazenda.localizacaoMapa && !fazenda.cidade && !fazenda.estado"
                 class="absolute inset-0 z-[400] flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground bg-background/80 pointer-events-none">
              <svg class="w-6 h-6 opacity-40" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>
              <span>Defina cidade e estado no cadastro para centrar o mapa</span>
            </div>
          </div>
        </Card>

        <!-- Atalhos de navegação -->
        <div>
          <p class="text-sm font-medium text-muted-foreground mb-3">Acessar seção</p>
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button v-for="nav in [
              { secao: 'lotes',   label: 'Lotes',   desc: lotesTotal + ' lote(s)', icon: 'M19 11H7.83l4.88-4.88c.39-.39.39-1.03 0-1.42-.39-.39-1.02-.39-1.41 0l-6.59 6.59c-.39.39-.39 1.02 0 1.41l6.59 6.59c.39.39 1.02.39 1.41 0 .39-.39.39-1.02 0-1.41L7.83 13H19c.55 0 1-.45 1-1s-.45-1-1-1z' },
              { secao: 'animais', label: 'Animais', desc: kpiAnimais + ' animal(is)', icon: 'M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z' },
              { secao: 'manejo',  label: 'Manejos', desc: 'histórico', icon: 'M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zM5 3H3v18h18V3H5zm14 16H5V8h14v11z' },
              { secao: 'areas',   label: 'Áreas',   desc: areas.length + ' área(s)', icon: 'M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5c0 .28.22.5.5.5l.16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5c0-.28-.22-.5-.5-.5z' },
              { secao: 'estoque', label: 'Estoque', desc: 'insumos', icon: 'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V6h16v12z' },
              { secao: 'compras', label: 'Compras', desc: 'negócios', icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z' },
            ]" :key="nav.secao"
              @click="router.push(`/agronegocio/fazendas/${fazendaId}/${nav.secao}`)"
              class="flex items-center gap-3 p-3 rounded-lg border border-border bg-background hover:bg-muted/50 transition-colors text-left group">
              <div class="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                <svg class="w-4 h-4 text-primary" viewBox="0 0 24 24" fill="currentColor">
                  <path :d="nav.icon" />
                </svg>
              </div>
              <div class="min-w-0">
                <p class="text-sm font-medium truncate">{{ nav.label }}</p>
                <p class="text-xs text-muted-foreground truncate">{{ nav.desc }}</p>
              </div>
              <svg class="ml-auto w-4 h-4 text-muted-foreground/50 shrink-0 group-hover:text-muted-foreground transition-colors" viewBox="0 0 24 24" fill="currentColor">
                <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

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
          <button @click="openNewLote" class="btn-primary">+ Novo Lote</button>
        </div>
        <div class="flex justify-end mb-1">
          <button @click="clearLoteFilters" class="text-xs text-gray-400 hover:text-gray-600">Limpar filtros</button>
        </div>

        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div class="overflow-x-auto">
          <table class="w-full text-sm min-w-[600px]">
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
                <td class="px-4 py-3">{{ lote.fase ? (FASE_LABELS[lote.fase] ?? lote.fase) : '—' }}</td>
                <td class="px-4 py-3">{{ lote.categoria ? (CAT_LABELS[lote.categoria] ?? lote.categoria) : '—' }}</td>
                <td class="px-4 py-3 text-right">{{ lote.quantidadeAtual }}</td>
                <td class="px-4 py-3 text-right">{{ fmtNum(pesoAtualMedio(lote)) }} kg</td>
                <td class="px-4 py-3">{{ lote.area?.nome ?? '—' }}</td>
                <td class="px-4 py-3 text-center">
                  <span :class="['px-2 py-0.5 rounded-full text-xs font-medium',
                    lote.status === 'ativo' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600']">
                    {{ lote.status }}
                  </span>
                </td>
                <td class="px-4 py-3 text-right">
                  <div class="flex items-center justify-end gap-3">
                    <button @click="openEditLote(lote)" class="text-xs text-gray-600 hover:underline">Editar</button>
                    <button @click="() => { moverAreaLote = lote; novaAreaId = lote.area?._id ?? null; showMoverAreaModal = true }"
                      class="text-xs text-blue-600 hover:underline">Mover</button>
                    <router-link :to="`/agronegocio/lotes/${lote._id}`"
                      class="text-xs text-gray-500 hover:underline">Ver</router-link>
                  </div>
                </td>
              </tr>
              <tr v-if="lotes.length === 0">
                <td colspan="8" class="px-4 py-8 text-center text-gray-400">Nenhum lote encontrado</td>
              </tr>
            </tbody>
          </table>
          </div>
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
        <div class="flex items-center justify-between mb-3">
          <div class="flex flex-wrap gap-2 items-center">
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
            <button
              @click="showAnimaisFilters = !showAnimaisFilters"
              :class="['text-sm border rounded px-3 py-1.5 flex items-center gap-1.5 transition-colors',
                showAnimaisFilters || activeRangeFilters > 0
                  ? 'bg-green-50 border-green-300 text-green-700'
                  : 'border-gray-300 text-gray-600 hover:bg-gray-50']"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2a1 1 0 01-.293.707L13 13.414V19a1 1 0 01-.553.894l-4 2A1 1 0 017 21v-7.586L3.293 6.707A1 1 0 013 6V4z"/>
              </svg>
              Filtros
              <span v-if="activeRangeFilters > 0" class="bg-green-600 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center leading-none">{{ activeRangeFilters }}</span>
            </button>
            <button v-if="activeRangeFilters > 0 || animaisLoteFilter || animaisStatusFilter !== 'ativo'" @click="clearAnimaisFilters" class="text-xs text-gray-400 hover:text-red-500">✕ Limpar</button>
          </div>
          <button @click="showAnimalModal = true" class="btn-primary">+ Novo Animal</button>
        </div>

        <!-- Range filter panel -->
        <div v-if="showAnimaisFilters" class="bg-gray-50 border border-gray-200 rounded-xl p-4 mb-3 grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <div class="text-xs font-medium text-gray-600 mb-1.5">GMD (g/dia)</div>
            <div class="flex items-center gap-1">
              <input v-model.number="filterGmdMin" type="number" placeholder="mín" class="w-full text-xs border rounded px-2 py-1.5 bg-white" min="0" />
              <span class="text-gray-400 text-xs">–</span>
              <input v-model.number="filterGmdMax" type="number" placeholder="máx" class="w-full text-xs border rounded px-2 py-1.5 bg-white" min="0" />
            </div>
          </div>
          <div>
            <div class="text-xs font-medium text-gray-600 mb-1.5">Peso Atual (@s)</div>
            <div class="flex items-center gap-1">
              <input v-model.number="filterPesoAtualMin" type="number" placeholder="mín" class="w-full text-xs border rounded px-2 py-1.5 bg-white" min="0" step="0.1" />
              <span class="text-gray-400 text-xs">–</span>
              <input v-model.number="filterPesoAtualMax" type="number" placeholder="máx" class="w-full text-xs border rounded px-2 py-1.5 bg-white" min="0" step="0.1" />
            </div>
          </div>
          <div>
            <div class="text-xs font-medium text-gray-600 mb-1.5">Peso Inicial (@s)</div>
            <div class="flex items-center gap-1">
              <input v-model.number="filterPesoInicMin" type="number" placeholder="mín" class="w-full text-xs border rounded px-2 py-1.5 bg-white" min="0" step="0.1" />
              <span class="text-gray-400 text-xs">–</span>
              <input v-model.number="filterPesoInicMax" type="number" placeholder="máx" class="w-full text-xs border rounded px-2 py-1.5 bg-white" min="0" step="0.1" />
            </div>
          </div>
          <div>
            <div class="text-xs font-medium text-gray-600 mb-1.5">Duração (dias)</div>
            <div class="flex items-center gap-1">
              <input v-model.number="filterDuracaoMin" type="number" placeholder="mín" class="w-full text-xs border rounded px-2 py-1.5 bg-white" min="0" />
              <span class="text-gray-400 text-xs">–</span>
              <input v-model.number="filterDuracaoMax" type="number" placeholder="máx" class="w-full text-xs border rounded px-2 py-1.5 bg-white" min="0" />
            </div>
          </div>
        </div>

        <!-- Summary bar -->
        <div v-if="animaisSummary" class="flex flex-wrap gap-6 text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-xl px-5 py-3 mb-3">
          <span class="text-xs text-gray-400 self-center">{{ animaisTotal }} animal(is)</span>
          <span>Peso médio:
            <strong class="text-gray-800">{{ animaisSummary.avgPesoAtualKg !== null ? fmtNum(animaisSummary.avgPesoAtualKg) + ' kg' : '—' }}</strong>
          </span>
          <span>Peso médio (@s):
            <strong class="text-gray-800">{{ animaisSummary.avgPesoAtualKg !== null ? (animaisSummary.avgPesoAtualKg / 30).toFixed(2) + ' @' : '—' }}</strong>
          </span>
          <span>GMD médio:
            <strong class="text-gray-800">{{ animaisSummary.avgGmdTotalKg !== null ? (animaisSummary.avgGmdTotalKg * 1000).toFixed(0) + ' g/dia' : '—' }}</strong>
          </span>
          <span title="Referência histórica fixa — não muda depois da primeira pesagem, ao contrário do Peso médio acima">Peso médio de entrada (@s):
            <strong class="text-gray-800">{{ animaisSummary.avgPesoEntradaKg !== null ? (animaisSummary.avgPesoEntradaKg / 30).toFixed(2) + ' @' : '—' }}</strong>
          </span>
        </div>

        <!-- Bulk action bar -->
        <div v-if="selectedAnimalIds.length > 0" class="flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl px-4 py-2.5 mb-3">
          <span class="text-sm font-medium text-green-800">{{ selectedAnimalIds.length }} animal(is) selecionado(s)</span>
          <div class="flex items-center gap-2 ml-auto">
            <select v-model="bulkTipoManejo" class="text-xs border border-green-300 rounded-lg px-2 py-1.5 bg-white text-gray-700">
              <option v-for="(label, key) in TIPO_MANEJO_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
            <button
              @click="criarManejoEmLote"
              :disabled="bulkCreating"
              class="text-xs bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg px-3 py-1.5 font-medium"
            >
              {{ bulkCreating ? 'Criando...' : 'Criar Manejo →' }}
            </button>
            <button @click="selectedAnimalIds = []" class="text-xs text-gray-400 hover:text-gray-600">Desmarcar</button>
          </div>
        </div>

        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div class="overflow-x-auto">
          <table class="w-full text-sm min-w-[900px]">
            <thead class="bg-gray-50 border-b text-xs text-gray-500">
              <tr>
                <th class="px-3 py-3 w-8">
                  <input type="checkbox" :checked="allPageSelected" :indeterminate="somePageSelected" @change="toggleSelectAll" class="rounded" />
                </th>
                <th class="px-4 py-3 text-left font-medium">
                  <button @click="setAnimaisSort('brinco')" class="flex items-center gap-1">Brinco {{ animaisSortIcon('brinco') }}</button>
                </th>
                <th class="px-4 py-3 text-left font-medium">Sexo</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setAnimaisSort('pesoAtualKg')" class="flex items-center gap-1 ml-auto">Peso Atual {{ animaisSortIcon('pesoAtualKg') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">Peso Atual (@s)</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setAnimaisSort('pesoInicialKg')" class="flex items-center gap-1 ml-auto">Peso Inicial (@s) {{ animaisSortIcon('pesoInicialKg') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setAnimaisSort('gmdTotalKg')" class="flex items-center gap-1 ml-auto">GMD (g/dia) {{ animaisSortIcon('gmdTotalKg') }}</button>
                </th>
                <th class="px-4 py-3 text-right font-medium">Penúlt. Pesagem</th>
                <th class="px-4 py-3 text-right font-medium">Últ. Pesagem (kg)</th>
                <th class="px-4 py-3 text-right font-medium">GMD Últ. Pesagem</th>
                <th class="px-4 py-3 text-right font-medium">
                  <button @click="setAnimaisSort('duracaoPesagemDias')" class="flex items-center gap-1 ml-auto">Duração (dias) {{ animaisSortIcon('duracaoPesagemDias') }}</button>
                </th>
                <th class="px-4 py-3 text-center font-medium">Status</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-if="animaisLoading"><td colspan="13" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
              <tr v-for="a in animais" :key="a._id" v-else
                :class="['hover:bg-gray-50', selectedAnimalIds.includes(a._id) ? 'bg-green-50' : '']">
                <td class="px-3 py-3">
                  <input type="checkbox" :checked="selectedAnimalIds.includes(a._id)" @change="toggleAnimal(a._id)" class="rounded" />
                </td>
                <td class="px-4 py-3 font-mono font-medium">{{ a.brinco }}</td>
                <td class="px-4 py-3">{{ a.sexo }}</td>
                <td class="px-4 py-3 text-right">{{ fmtNum(pesoUltimoAnimal(a)) }} kg</td>
                <td class="px-4 py-3 text-right">{{ (pesoUltimoAnimal(a) / 30).toFixed(2) }} @</td>
                <td class="px-4 py-3 text-right">{{ a.pesagens.length ? (a.pesagens[0].pesoKg / 30).toFixed(2) + ' @' : '—' }}</td>
                <td class="px-4 py-3 text-right">{{ gmdPeriodo(a) !== null ? gmdPeriodo(a)!.toFixed(0) : '—' }}</td>
                <td class="px-4 py-3 text-right">
                  <template v-if="a.pesagens.length >= 2">
                    <div>{{ fmtDate(a.pesagens[a.pesagens.length - 2].data) }}</div>
                    <div class="text-xs text-gray-500">{{ fmtNum(a.pesagens[a.pesagens.length - 2].pesoKg) }} kg</div>
                  </template>
                  <template v-else>—</template>
                </td>
                <td class="px-4 py-3 text-right">
                  <template v-if="a.pesagens.length">
                    <div>{{ fmtDate(a.pesagens[a.pesagens.length - 1].data) }}</div>
                    <div class="text-xs text-gray-500">{{ fmtNum(a.pesagens[a.pesagens.length - 1].pesoKg) }} kg</div>
                  </template>
                  <template v-else>—</template>
                </td>
                <td class="px-4 py-3 text-right">
                  {{ a.pesagens.length && a.pesagens[a.pesagens.length - 1].gmdDesdeAnterior != null
                    ? (a.pesagens[a.pesagens.length - 1].gmdDesdeAnterior! * 1000).toFixed(0) + ' g/dia'
                    : '—' }}
                </td>
                <td class="px-4 py-3 text-right">{{ duracaoDias(a) ?? '—' }}</td>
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
                <td colspan="13" class="px-4 py-8 text-center text-gray-400">Nenhum animal encontrado</td>
              </tr>
            </tbody>
          </table>
          </div>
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
          <div class="overflow-x-auto">
          <table class="w-full text-sm min-w-[600px]">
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
          </div>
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
          <div class="overflow-x-auto">
          <table class="w-full text-sm min-w-[600px]">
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
                  <router-link :to="`/agronegocio/pedidos-compra-estoque/nova?fazendaId=${fazendaId}&itemId=${item._id}`"
                    class="text-gray-400 hover:text-green-600" title="Novo pedido de compra deste item">🧾</router-link>
                  <button @click="openEstoqueEdit(item)" class="text-xs text-blue-600 hover:underline">Editar</button>
                  <button @click="deleteEstoqueItem(item)"
                    :class="item.quantidadeAtual === 0 ? 'text-red-500 hover:underline' : 'invisible pointer-events-none'"
                    class="text-xs">Excluir</button>
                </td>
              </tr>
              <tr v-if="estoqueItens.length === 0">
                <td colspan="9" class="px-4 py-8 text-center text-gray-400">Nenhum item de estoque</td>
              </tr>
            </tbody>
          </table>
          </div>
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

      <!-- ─── PEDIDOS DE COMPRA (ESTOQUE) TAB ───────────────────────────────── -->
      <div v-if="secao === 'pedidos-compra'">
        <div class="flex items-center justify-between mb-4">
          <h2 class="font-semibold text-gray-800">Pedidos de Compra</h2>
          <button @click="router.push(`/agronegocio/pedidos-compra-estoque/nova?fazendaId=${fazendaId}`)" class="btn-primary">+ Novo Pedido</button>
        </div>
        <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div class="overflow-x-auto">
          <table class="w-full text-sm min-w-[600px]">
            <thead class="bg-gray-50 border-b text-xs text-gray-500">
              <tr>
                <th class="px-4 py-3 text-left font-medium">Data</th>
                <th class="px-4 py-3 text-left font-medium">Fornecedor</th>
                <th class="px-4 py-3 text-right font-medium">Itens</th>
                <th class="px-4 py-3 text-right font-medium">Valor Total</th>
                <th class="px-4 py-3 text-left font-medium">Status</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-if="pedidosLoading"><td colspan="6" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
              <tr v-for="p in pedidosCompra" :key="p._id" v-else class="hover:bg-gray-50">
                <td class="px-4 py-3">{{ fmtDate(p.data) }}</td>
                <td class="px-4 py-3">{{ p.fornecedor?.nome ?? '—' }}</td>
                <td class="px-4 py-3 text-right">{{ p.itens.length }}</td>
                <td class="px-4 py-3 text-right font-medium">{{ fmtBRL(p.valorTotal) }}</td>
                <td class="px-4 py-3">
                  <span :class="['px-2 py-0.5 rounded-full text-xs font-medium',
                    p.status === 'recebido'  ? 'bg-green-100 text-green-700' :
                    p.status === 'cancelado' ? 'bg-gray-100 text-gray-500' :
                                               'bg-amber-100 text-amber-700']">
                    {{ p.status === 'recebido' ? 'Recebido' : p.status === 'cancelado' ? 'Cancelado' : 'Pendente' }}
                  </span>
                </td>
                <td class="px-4 py-3 text-right flex items-center justify-end gap-3">
                  <router-link v-if="p.status === 'pendente'" :to="`/agronegocio/pedidos-compra-estoque/${p._id}/receber`" class="text-xs text-amber-600 hover:underline font-medium">Confirmar Recebimento</router-link>
                  <router-link :to="`/agronegocio/pedidos-compra-estoque/${p._id}`" class="text-xs text-blue-600 hover:underline">Ver</router-link>
                </td>
              </tr>
              <tr v-if="pedidosCompra.length === 0 && !pedidosLoading">
                <td colspan="6" class="px-4 py-8 text-center text-gray-400">Nenhum pedido de compra registrado</td>
              </tr>
            </tbody>
          </table>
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
          <div class="overflow-x-auto">
          <table class="w-full text-sm min-w-[600px]">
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
                <td class="px-4 py-3 text-right">
                  {{ c.quantidadeAnimais ?? c.animaisSnapshot.length }}
                  <span v-if="c.status === 'pendente_atribuicao'"
                    class="ml-1 text-xs font-medium px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 align-middle"
                    title="Animais ainda sem brinco/lote atribuído">
                    pendente
                  </span>
                </td>
                <td class="px-4 py-3 capitalize">{{ c.campoPor }}</td>
                <td class="px-4 py-3 text-right font-medium">{{ fmtBRL(c.valorTotal) }}</td>
                <td class="px-4 py-3 text-right">{{ fmtBRL(c.frete) }}</td>
                <td class="px-4 py-3 text-gray-500">{{ c.notaFiscal ?? '—' }}</td>
                <td class="px-4 py-3 text-right flex items-center justify-end gap-3">
                  <router-link v-if="c.status === 'pendente_atribuicao'" :to="`/agronegocio/compras/${c._id}/atribuir`" class="text-xs text-amber-600 hover:underline font-medium">Atribuir</router-link>
                  <router-link :to="`/agronegocio/compras/${c._id}`" class="text-xs text-blue-600 hover:underline">Ver</router-link>
                  <button @click="deleteCompra(c._id)" class="text-xs text-red-500 hover:underline">Excluir</button>
                </td>
              </tr>
              <tr v-if="compras.length === 0 && !comprasLoading">
                <td colspan="8" class="px-4 py-8 text-center text-gray-400">Nenhuma compra registrada</td>
              </tr>
            </tbody>
          </table>
          </div>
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
          <div class="overflow-x-auto">
          <table class="w-full text-sm min-w-[600px]">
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
                <td class="px-4 py-3 text-right font-medium text-green-700">
                  {{ fmtBRL(v.valorTotal) }}
                  <span v-if="v.statusApuracaoRendimento === 'pendente'"
                    class="ml-1 text-xs font-medium px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 align-middle"
                    title="Valor estimado em pé — aguardando apuração de rendimento de carcaça do frigorífico">
                    apuração pendente
                  </span>
                </td>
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
          </div>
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
          <Button @click="openNewArea">+ Nova Área</Button>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <Card v-for="area in areas" :key="area._id" class="flex flex-col">
            <CardHeader class="pb-2">
              <div class="flex items-start justify-between gap-2">
                <CardTitle class="text-base leading-snug">{{ area.nome }}</CardTitle>
                <div class="flex gap-1 shrink-0">
                  <Button variant="outline" size="sm" @click="openEditArea(area)">Editar</Button>
                  <Button variant="destructive" size="sm" :disabled="deletingAreaId === area._id" @click="deleteArea(area._id)">Excluir</Button>
                </div>
              </div>
              <div class="flex items-center gap-2 flex-wrap mt-0.5">
                <CardDescription>{{ TIPO_AREA_LABELS[area.tipo] ?? area.tipo }}</CardDescription>
                <span v-if="area.tipo === 'pastagem_rotacionada'"
                  class="text-xs px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-600 font-medium">
                  {{ areaPiqueteCount[area._id] ?? 0 }} piquete{{ (areaPiqueteCount[area._id] ?? 0) !== 1 ? 's' : '' }}
                </span>
              </div>
            </CardHeader>
            <CardContent class="pt-0 flex flex-col gap-1.5">
              <p v-if="area.caracteristicasFisicas?.tamanho || area.capacidadeUA" class="text-sm text-muted-foreground">
                <span v-if="area.caracteristicasFisicas?.tamanho">{{ fmtNum(area.caracteristicasFisicas.tamanho) }} ha</span>
                <span v-if="area.caracteristicasFisicas?.tamanho && area.capacidadeUA"> · </span>
                <span v-if="area.capacidadeUA">{{ fmtNum(area.capacidadeUA) }} UA</span>
              </p>
              <p v-if="area.observacoes" class="text-xs text-muted-foreground/70">{{ area.observacoes }}</p>

              <div class="flex gap-3 mt-1">
                <Button v-if="area.tipo === 'pastagem_rotacionada'" variant="link" size="sm"
                  class="h-auto p-0 text-indigo-600" @click="openPiqueteConfig(area)">
                  Configurar Piquetes ›
                </Button>
                <Button variant="link" size="sm" class="h-auto p-0 text-primary" @click="toggleAreaLotes(area._id)">
                  {{ areaLotesExpanded[area._id] ? 'Ocultar lotes ▴' : 'Ver lotes ▾' }}
                </Button>
              </div>

              <!-- Lotes expandível -->
              <div v-if="areaLotesExpanded[area._id]" class="mt-1 border-t pt-2">
                <p v-if="!areaLotes[area._id]" class="text-xs text-muted-foreground">Carregando...</p>
                <p v-else-if="areaLotes[area._id].length === 0" class="text-xs text-muted-foreground">Nenhum lote nesta área</p>
                <table v-else class="w-full text-xs">
                  <thead>
                    <tr class="text-muted-foreground uppercase tracking-wide">
                      <th class="py-1 text-left font-medium">Lote</th>
                      <th class="py-1 text-left font-medium">Entrada</th>
                      <th class="py-1 text-left font-medium">Saída</th>
                      <th class="py-1 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border">
                    <tr v-for="l in [...areaLotes[area._id]].sort((a, b) => {
                      const aDate = a.periodos[0]?.dataEntrada ?? ''
                      const bDate = b.periodos[0]?.dataEntrada ?? ''
                      return new Date(bDate).getTime() - new Date(aDate).getTime()
                    })" :key="l._id" class="hover:bg-muted/40">
                      <td class="py-1 pr-2">
                        <router-link :to="`/agronegocio/lotes/${l._id}`" class="text-primary hover:underline font-medium">{{ l.nome }}</router-link>
                        <span v-if="l.atual" class="ml-1 text-green-600 text-[10px]">(atual)</span>
                      </td>
                      <td class="py-1 pr-2 text-muted-foreground">{{ l.periodos[0]?.dataEntrada ? new Date(l.periodos[0].dataEntrada).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—' }}</td>
                      <td class="py-1 pr-2 text-muted-foreground">{{ l.periodos[l.periodos.length - 1]?.dataSaida ? new Date(l.periodos[l.periodos.length - 1].dataSaida!).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—' }}</td>
                      <td class="py-1 text-right">
                        <span :class="['px-1.5 py-0.5 rounded-full text-[10px]', l.status === 'ativo' ? 'bg-green-100 text-green-700' : 'bg-muted text-muted-foreground']">{{ l.status }}</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
          <p v-if="areas.length === 0" class="col-span-3 text-center py-8 text-muted-foreground">Nenhuma área cadastrada</p>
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

    <!-- ── Modal Lote (criar / editar) ──────────────────────────────────── -->
    <div v-if="showLoteModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <h2 class="text-lg font-semibold mb-4">{{ editingLoteId ? 'Editar Lote' : 'Novo Lote' }}</h2>
        <div class="space-y-3">
          <input v-model="loteForm.nome" placeholder="Nome do lote" class="input-field w-full" />

          <!-- Campos apenas para criação: o lote nasce só com nome/data — fase,
               categoria e quantidade se definem sozinhos conforme animais vão
               sendo atribuídos a ele (compra, etc). -->
          <template v-if="!editingLoteId">
            <div>
              <label class="text-xs text-gray-500">Data de Entrada</label>
              <input v-model="loteForm.dataEntrada" type="date" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Observação</label>
              <textarea v-model="loteForm.observacao" rows="2" placeholder="Opcional" class="input-field w-full" />
            </div>
            <p class="text-xs text-gray-400">Fase e categoria são calculadas automaticamente a partir dos animais atribuídos ao lote.</p>
          </template>

          <!-- Campos apenas para edição: fase/categoria continuam ajustáveis
               manualmente aqui, caso a classificação automática precise de correção. -->
          <template v-if="editingLoteId">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-xs text-gray-500">Fase</label>
                <select v-model="loteForm.fase" class="input-field w-full">
                  <option value="">— Sem classificação —</option>
                  <option v-for="(label, key) in FASE_LABELS" :key="key" :value="key">{{ label }}</option>
                </select>
              </div>
              <div>
                <label class="text-xs text-gray-500">Categoria</label>
                <select v-model="loteForm.categoria" class="input-field w-full">
                  <option value="">— Sem classificação —</option>
                  <option v-for="(label, key) in CAT_LABELS" :key="key" :value="key">{{ label }}</option>
                </select>
              </div>
            </div>
            <div>
              <label class="text-xs text-gray-500">Status</label>
              <select v-model="loteForm.status" class="input-field w-full">
                <option value="ativo">Ativo</option>
                <option value="finalizado">Finalizado</option>
                <option value="abatido">Abatido</option>
                <option value="vendido">Vendido</option>
              </select>
            </div>
            <div>
              <label class="text-xs text-gray-500">Peso Atual Total (kg)</label>
              <input v-model.number="loteForm.pesoAtualTotalKg" type="number" min="0" step="0.1" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Observação</label>
              <textarea v-model="loteForm.observacao" rows="2" placeholder="Opcional" class="input-field w-full" />
            </div>
          </template>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showLoteModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitLote" :disabled="loteSubmitting || !loteForm.nome" class="btn-primary flex-1">
            {{ loteSubmitting ? 'Salvando...' : 'Salvar' }}
          </button>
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

          <!-- Transferência de Área -->
          <div v-if="manejoShowTransferencia" class="border border-gray-200 rounded-lg p-3 space-y-2">
            <p class="text-xs font-medium text-gray-600 mb-1">Transferência de Área</p>
            <div class="flex items-center gap-2">
              <span class="text-xs text-gray-500 w-24 shrink-0">Área atual:</span>
              <span class="text-sm font-medium text-gray-800">
                {{ manejoLoteAreaAtual ? manejoLoteAreaAtual.nome : '— sem área —' }}
              </span>
            </div>
            <div class="flex items-center gap-2">
              <label class="text-xs text-gray-500 w-24 shrink-0">Nova área:</label>
              <select v-model="manejoNovaAreaId" class="input-field text-sm flex-1">
                <option value="">— Nenhuma (retirar de área) —</option>
                <option
                  v-for="a in areas.filter(a => a._id !== manejoLoteAreaAtual?._id)"
                  :key="a._id"
                  :value="a._id"
                >{{ a.nome }}{{ a.tipo === 'pastagem_rotacionada' ? ' (rotacionada)' : '' }}</option>
              </select>
            </div>
            <div v-if="manejoDestEhRotac" class="flex items-center gap-2">
              <label class="text-xs text-gray-500 w-24 shrink-0">Piquete:</label>
              <div class="flex-1">
                <select v-if="manejoDestPiquetes.length > 0" v-model="manejoNovoPiqueteId" class="input-field text-sm w-full">
                  <option value="">— Selecione o piquete —</option>
                  <option v-for="p in manejoDestPiquetes" :key="p._id" :value="p._id">
                    {{ p.nome }}{{ p.tamanho ? ` (${p.tamanho} ha)` : '' }}
                  </option>
                </select>
                <p v-else class="text-xs text-amber-600">Nenhum piquete cadastrado para esta área. Configure os piquetes na aba Áreas.</p>
              </div>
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

    <!-- ── Modal Área (criar / editar) ──────────────────────────────────── -->
    <div v-if="showAreaModal" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <Card class="w-full max-w-md shadow-xl">
        <CardHeader>
          <CardTitle class="text-lg">{{ editingAreaId ? 'Editar Área' : 'Nova Área' }}</CardTitle>
        </CardHeader>
        <CardContent class="space-y-4">
          <div class="space-y-1.5">
            <Label>Nome</Label>
            <Input v-model="areaForm.nome" placeholder="Ex: Pasto Norte" />
          </div>
          <div class="space-y-1.5">
            <Label>Tipo</Label>
            <select v-model="areaForm.tipo" class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <option v-for="(label, key) in TIPO_AREA_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <Label>Tamanho (ha)</Label>
              <input v-model.number="areaForm.tamanho" type="number" min="0" step="0.01"
                class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </div>
            <div class="space-y-1.5">
              <Label>Capacidade (UA)</Label>
              <input v-model.number="areaForm.capacidadeUA" type="number" min="0" step="0.1"
                class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </div>
          </div>
          <div class="space-y-1.5">
            <Label>Observações</Label>
            <textarea v-model="areaForm.observacoes" rows="2" placeholder="Opcional"
              class="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none" />
          </div>
          <div class="flex gap-3 pt-2">
            <Button variant="outline" class="flex-1" @click="showAreaModal = false">Cancelar</Button>
            <Button class="flex-1" :disabled="areaSubmitting || !areaForm.nome" @click="submitArea">
              {{ areaSubmitting ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
    <!-- ── Modal Configurar Piquetes ───────────────────────────────────────── -->
    <div v-if="showPiqueteModal" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <Card class="w-full max-w-lg shadow-xl overflow-y-auto max-h-[90vh]">
        <CardHeader class="pb-3">
          <CardTitle class="text-lg">Configurar Piquetes</CardTitle>
          <CardDescription>
            {{ piqueteArea?.nome }}
            <span v-if="piqueteAreaTamanho"> · {{ piqueteAreaTamanho }} ha total</span>
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-4">
          <!-- Distribuição rápida -->
          <div class="flex items-end gap-3">
            <div class="flex-1 space-y-1.5">
              <Label>Número de piquetes</Label>
              <input v-model.number="piqueteNumero" type="number" min="1" max="50"
                class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </div>
            <Button variant="outline" @click="distribuirPiquetes">Distribuir igualmente</Button>
          </div>

          <!-- Tabela de piquetes -->
          <div class="space-y-2">
            <div class="grid grid-cols-[1fr_120px_32px] gap-2 px-1 text-xs font-medium text-muted-foreground">
              <span>Nome</span><span>Tamanho (ha)</span><span></span>
            </div>
            <div v-for="(row, idx) in piqueteRows" :key="idx" class="grid grid-cols-[1fr_120px_32px] gap-2 items-center">
              <Input v-model="row.nome" :placeholder="`Piquete ${idx + 1}`" class="h-9" />
              <input v-model.number="row.tamanho" type="number" min="0" step="0.01" placeholder="ha"
                class="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              <button @click="piqueteRows.splice(idx, 1)"
                class="flex items-center justify-center h-9 w-8 rounded-md text-destructive hover:bg-destructive/10 text-lg leading-none">×</button>
            </div>
            <Button variant="link" size="sm" class="h-auto p-0 text-primary"
              @click="piqueteRows.push({ nome: `Piquete ${piqueteRows.length + 1}`, tamanho: null })">
              + Adicionar piquete
            </Button>
          </div>

          <!-- Rodapé com soma -->
          <div class="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-sm">
            <span class="text-muted-foreground">
              Soma: <strong class="text-foreground">{{ piqueteSomaTamanhos.toFixed(2) }} ha</strong>
              <span v-if="piqueteAreaTamanho" class="text-muted-foreground"> / {{ piqueteAreaTamanho }} ha</span>
            </span>
            <span v-if="!piqueteSomaValida" class="text-destructive text-xs font-medium">Excede o total da área</span>
          </div>

          <div class="flex gap-3 pt-1">
            <Button variant="outline" class="flex-1" @click="showPiqueteModal = false">Cancelar</Button>
            <Button class="flex-1" :disabled="piqueteSubmitting || !piqueteSomaValida || piqueteRows.length === 0" @click="submitPiquetes">
              {{ piqueteSubmitting ? 'Salvando...' : 'Salvar Piquetes' }}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>

<style scoped>
.btn-primary { @apply px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50; }
.btn-secondary { @apply px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200; }
.input-field { @apply border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500; }
</style>
