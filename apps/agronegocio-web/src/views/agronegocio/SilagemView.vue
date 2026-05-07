<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { apiFetch } from '../../lib/api'

// ── State ─────────────────────────────────────────────────────────────────────
const activeTab = ref<'silos' | 'ciclos' | 'planejamento'>('silos')
const loading = ref(false)
const error = ref<string | null>(null)

// ── Fazendas (for selector) ───────────────────────────────────────────────────
interface Fazenda { _id: string; nome: string; areaTotal?: number }
const fazendas = ref<Fazenda[]>([])
const selectedFazendaId = ref('')

async function fetchFazendas() {
  const res = await apiFetch<{ data: Fazenda[] }>('/fazendas?limit=100')
  fazendas.value = res.data
  if (res.data.length > 0 && !selectedFazendaId.value) {
    selectedFazendaId.value = res.data[0]._id
  }
}

// ── Culturas ─────────────────────────────────────────────────────────────────
interface CulturaOption { _id: string; nome: string; tipo: string }
const culturas = ref<CulturaOption[]>([])
async function fetchCulturas() {
  try { culturas.value = await apiFetch<CulturaOption[]>('/culturas-forrageiras') }
  catch {}
}

// ── Silos ─────────────────────────────────────────────────────────────────────
interface Silo {
  _id: string; nome: string; tipo: string; capacidadeTon?: number; statusAtual: string
  largura?: number; alturaRebaixo?: number; alturaCentro?: number; comprimento?: number; capacidadeM3?: number
  cicloAtualId?: { nome: string; statusAtual: string } | null
}
const silos = ref<Silo[]>([])
const showSiloModal = ref(false)
const siloForm = ref({
  nome: '', tipo: 'trincheira', capacidadeTon: null as number | null, observacoes: '',
  largura: null as number | null, alturaRebaixo: null as number | null,
  alturaCentro: null as number | null, comprimento: null as number | null,
})
const siloSubmitting = ref(false)

const volumeCalculado = computed(() => {
  const { tipo, largura, alturaRebaixo, alturaCentro, comprimento } = siloForm.value
  if (tipo !== 'superficial') return null
  if (!largura || !comprimento || (alturaRebaixo == null && alturaCentro == null)) return null
  const hr = alturaRebaixo ?? 0
  const hc = alturaCentro ?? 0
  return comprimento * largura * (hr + (2 / 3) * hc)
})

const STATUS_SILO_LABELS: Record<string, string> = {
  disponivel: 'Disponível', em_enchimento: 'Em Enchimento',
  em_fermentacao: 'Fermentando', disponivel_consumo: 'Disponível p/ Consumo', vazio: 'Vazio'
}
const STATUS_SILO_COLORS: Record<string, string> = {
  disponivel: 'bg-green-100 text-green-700',
  em_enchimento: 'bg-yellow-100 text-yellow-700',
  em_fermentacao: 'bg-orange-100 text-orange-700',
  disponivel_consumo: 'bg-blue-100 text-blue-700',
  vazio: 'bg-gray-100 text-gray-600',
}

async function fetchSilos() {
  if (!selectedFazendaId.value) return
  loading.value = true
  try {
    silos.value = await apiFetch<Silo[]>(`/silagem/silos?fazendaId=${selectedFazendaId.value}`)
  } catch (e: any) { error.value = e.message }
  finally { loading.value = false }
}

async function submitSilo() {
  siloSubmitting.value = true
  try {
    const raw: Record<string, unknown> = { ...siloForm.value, fazenda: selectedFazendaId.value }
    if (volumeCalculado.value != null) raw.capacidadeM3 = parseFloat(volumeCalculado.value.toFixed(2))
    const payload = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && v !== ''))
    await apiFetch('/silagem/silos', { method: 'POST', body: JSON.stringify(payload) })
    showSiloModal.value = false
    siloForm.value = { nome: '', tipo: 'trincheira', capacidadeTon: null, observacoes: '', largura: null, alturaRebaixo: null, alturaCentro: null, comprimento: null }
    await fetchSilos()
  } catch (e: any) { alert(e.message) }
  finally { siloSubmitting.value = false }
}

// ── Ciclos ────────────────────────────────────────────────────────────────────
interface CicloSilagem {
  _id: string; nome: string; statusAtual: string
  silo?: { nome: string; tipo: string; capacidadeTon: number }
  quantidadeEnsiladaKg?: number; quantidadeDisponivelKg?: number; quantidadeConsumidaKg?: number
  dataInicioColheita?: string; dataVedacao?: string; dataAbertura?: string
  culturaCorte?: string; custoTotal?: number
  culturaForrageira?: { nome: string } | null
  mesColheita?: number
  producaoEstimadaTon?: number
  estimativaNutricional?: { msEstimadaTon: number; proteinaBrutaKg: number; ndtKg: number }
}
const ciclos = ref<CicloSilagem[]>([])
const ciclosTotal = ref(0)
const ciclosPage = ref(1)
const ciclosLimit = ref(20)
const ciclosLoading = ref(false)
const ciclosStatusFilter = ref('')

const ciclosTotalPages   = computed(() => Math.ceil(ciclosTotal.value / ciclosLimit.value))
const ciclosVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, ciclosPage.value - 2); i <= Math.min(ciclosTotalPages.value, ciclosPage.value + 2); i++) pages.push(i)
  return pages
})
function goCiclosPage(n: number) { ciclosPage.value = n; fetchCiclos() }
function clearCiclosFilters() { ciclosStatusFilter.value = ''; ciclosPage.value = 1; fetchCiclos() }
watch(ciclosLimit, () => { ciclosPage.value = 1; fetchCiclos() })
const showCicloModal = ref(false)
const cicloForm = ref({ silo: '', nome: '', culturaCorte: '', areaHaColhida: 0, producaoEstimadaTon: 0, culturaForrageira: '', mesColheita: new Date().getMonth() + 1 })
const showAvancarModal = ref(false)
const avancarCiclo = ref<CicloSilagem | null>(null)
const novoStatus = ref('')
const avancarDados = ref<Record<string, string | number>>({})

const STATUS_CICLO_LABELS: Record<string, string> = {
  planejado: 'Planejado', colheita: 'Colheita', enchimento: 'Enchimento',
  vedacao: 'Vedação', fermentacao: 'Fermentação', pronto: 'Pronto',
  consumo: 'Em Consumo', encerrado: 'Encerrado', cancelado: 'Cancelado'
}
const STATUS_CICLO_COLORS: Record<string, string> = {
  planejado: 'bg-gray-100 text-gray-600',
  colheita: 'bg-yellow-100 text-yellow-700',
  enchimento: 'bg-orange-100 text-orange-700',
  vedacao: 'bg-purple-100 text-purple-700',
  fermentacao: 'bg-amber-100 text-amber-700',
  pronto: 'bg-green-100 text-green-700',
  consumo: 'bg-blue-100 text-blue-700',
  encerrado: 'bg-gray-100 text-gray-500',
  cancelado: 'bg-red-100 text-red-600',
}

const NEXT_STATUS_OPTIONS: Record<string, string[]> = {
  planejado: ['colheita', 'cancelado'],
  colheita: ['enchimento', 'cancelado'],
  enchimento: ['vedacao', 'cancelado'],
  vedacao: ['fermentacao'],
  fermentacao: ['pronto'],
  pronto: ['consumo'],
  consumo: ['encerrado'],
}

async function fetchCiclos() {
  if (!selectedFazendaId.value) return
  ciclosLoading.value = true
  const q = new URLSearchParams({ fazendaId: selectedFazendaId.value, page: String(ciclosPage.value), limit: String(ciclosLimit.value) })
  if (ciclosStatusFilter.value) q.set('statusAtual', ciclosStatusFilter.value)
  const res = await apiFetch<{ data: CicloSilagem[]; total: number }>(`/silagem/ciclos?${q}`)
  ciclos.value = res.data; ciclosTotal.value = res.total
  ciclosLoading.value = false
}

watch(ciclosStatusFilter, () => { ciclosPage.value = 1; fetchCiclos() })

async function submitCiclo() {
  try {
    const payload: Record<string, unknown> = { ...cicloForm.value, fazenda: selectedFazendaId.value }
    if (!payload.culturaForrageira) delete payload.culturaForrageira
    await apiFetch('/silagem/ciclos', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    showCicloModal.value = false
    cicloForm.value = { silo: '', nome: '', culturaCorte: '', areaHaColhida: 0, producaoEstimadaTon: 0, culturaForrageira: '', mesColheita: new Date().getMonth() + 1 }
    await fetchSilos(); await fetchCiclos()
  } catch (e: any) { alert(e.message) }
}

async function confirmarAvancar() {
  if (!avancarCiclo.value || !novoStatus.value) return
  try {
    await apiFetch(`/silagem/ciclos/${avancarCiclo.value._id}/avancar`, {
      method: 'POST',
      body: JSON.stringify({ novoStatus: novoStatus.value, ...avancarDados.value }),
    })
    showAvancarModal.value = false
    await fetchSilos(); await fetchCiclos()
  } catch (e: any) { alert(e.message) }
}

// ── Planejamento (calculadora) ────────────────────────────────────────────────
const calcUA = ref(0)
const calcMeses = ref(6)
const calcProd = ref(30)
const calcResult = ref<{ areaHa: number; totalKgNecessario: number } | null>(null)

async function calcularArea() {
  const q = new URLSearchParams({
    uaTotal: String(calcUA.value),
    meses: String(calcMeses.value),
    producaoTonHaAno: String(calcProd.value),
  })
  calcResult.value = await apiFetch<{ areaHa: number; totalKgNecessario: number }>(`/silagem/calcular-area?${q}`)
}

// ── Init ──────────────────────────────────────────────────────────────────────
watch(selectedFazendaId, () => {
  fetchSilos()
  fetchCiclos()
})

watch(activeTab, (tab) => {
  if (tab === 'silos') fetchSilos()
  if (tab === 'ciclos') fetchCiclos()
})

onMounted(async () => {
  await fetchFazendas()
  fetchCulturas()
  if (selectedFazendaId.value) { fetchSilos(); fetchCiclos() }
})

function fmtDate(d?: string) { return d ? new Date(d).toLocaleDateString('pt-BR') : '—' }
function fmtNum(n?: number) { return n != null ? n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—' }
function fmtBRL(n?: number) { return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }
function consumoPerc(c: CicloSilagem) {
  const total = c.quantidadeDisponivelKg ?? 0
  const consumido = c.quantidadeConsumidaKg ?? 0
  return total > 0 ? Math.round((consumido / total) * 100) : 0
}
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-900">Silagem</h1>
      <select v-model="selectedFazendaId" class="text-sm border rounded px-3 py-2">
        <option v-for="f in fazendas" :key="f._id" :value="f._id">{{ f.nome }}</option>
      </select>
    </div>

    <!-- Tabs -->
    <div class="flex gap-1 mb-6 border-b border-gray-200">
      <button v-for="tab in [{ key: 'silos', label: 'Silos' }, { key: 'ciclos', label: 'Ciclos' }, { key: 'planejamento', label: 'Planejamento' }]"
        :key="tab.key" @click="activeTab = tab.key as any"
        :class="['px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
          activeTab === tab.key ? 'border-green-600 text-green-700' : 'border-transparent text-gray-500 hover:text-gray-700']">
        {{ tab.label }}
      </button>
    </div>

    <!-- ─── SILOS ──────────────────────────────────────────────────────────── -->
    <div v-if="activeTab === 'silos'">
      <div class="flex justify-end mb-4">
        <button @click="showSiloModal = true" class="btn-primary">+ Novo Silo</button>
      </div>
      <div v-if="loading" class="text-center py-12 text-gray-400">Carregando...</div>
      <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div v-for="silo in silos" :key="silo._id" class="bg-white rounded-xl border border-gray-200 p-5">
          <div class="flex items-start justify-between mb-3">
            <h3 class="font-semibold text-gray-900">{{ silo.nome }}</h3>
            <span :class="['px-2 py-0.5 rounded-full text-xs font-medium', STATUS_SILO_COLORS[silo.statusAtual] ?? 'bg-gray-100']">
              {{ STATUS_SILO_LABELS[silo.statusAtual] ?? silo.statusAtual }}
            </span>
          </div>
          <p class="text-sm text-gray-500 capitalize">
            {{ silo.tipo }}
            <span v-if="silo.capacidadeM3"> · {{ silo.capacidadeM3.toFixed(1) }} m³</span>
            <span v-else-if="silo.capacidadeTon"> · {{ silo.capacidadeTon }} ton</span>
          </p>
          <div v-if="silo.cicloAtualId" class="mt-2 text-xs text-blue-600 bg-blue-50 rounded px-2 py-1">
            Ciclo: {{ silo.cicloAtualId.nome }}
          </div>
        </div>
        <div v-if="silos.length === 0" class="col-span-3 text-center py-12 text-gray-400">Nenhum silo cadastrado</div>
      </div>
    </div>

    <!-- ─── CICLOS ─────────────────────────────────────────────────────────── -->
    <div v-if="activeTab === 'ciclos'">
      <div class="flex items-center justify-between mb-4">
        <select v-model="ciclosStatusFilter" class="text-sm border rounded px-3 py-1.5">
          <option value="">Todos os status</option>
          <option v-for="(label, key) in STATUS_CICLO_LABELS" :key="key" :value="key">{{ label }}</option>
        </select>
        <button @click="showCicloModal = true" class="btn-primary">+ Novo Ciclo</button>
      </div>
      <div class="flex justify-end mb-1">
        <button @click="clearCiclosFilters" class="text-xs text-gray-400 hover:text-gray-600">Limpar filtros</button>
      </div>

      <div v-if="ciclosLoading" class="text-center py-12 text-gray-400">Carregando...</div>
      <div v-else class="space-y-3">
        <div v-for="ciclo in ciclos" :key="ciclo._id" class="bg-white rounded-xl border border-gray-200 p-5">
          <div class="flex items-start justify-between mb-2">
            <div>
              <h3 class="font-semibold text-gray-900">{{ ciclo.nome }}</h3>
              <p class="text-sm text-gray-500">
                {{ ciclo.silo?.nome }} · {{ ciclo.culturaForrageira?.nome ?? ciclo.culturaCorte ?? '—' }}
              </p>
              <p v-if="ciclo.estimativaNutricional" class="text-xs text-green-700 mt-0.5">
                MS est.: {{ fmtNum(ciclo.estimativaNutricional.msEstimadaTon) }} t ·
                PB: {{ fmtNum(ciclo.estimativaNutricional.proteinaBrutaKg) }} kg ·
                NDT: {{ fmtNum(ciclo.estimativaNutricional.ndtKg) }} kg
              </p>
            </div>
            <span :class="['px-2 py-0.5 rounded-full text-xs font-medium', STATUS_CICLO_COLORS[ciclo.statusAtual] ?? 'bg-gray-100']">
              {{ STATUS_CICLO_LABELS[ciclo.statusAtual] ?? ciclo.statusAtual }}
            </span>
          </div>
          <div class="grid grid-cols-3 gap-3 text-sm text-gray-600 mt-3">
            <div><span class="text-xs text-gray-400 block">Ensilado</span>{{ fmtNum(ciclo.quantidadeEnsiladaKg) }} kg</div>
            <div><span class="text-xs text-gray-400 block">Disponível</span>{{ fmtNum(ciclo.quantidadeDisponivelKg) }} kg</div>
            <div><span class="text-xs text-gray-400 block">Consumido</span>{{ consumoPerc(ciclo) }}%</div>
          </div>
          <div v-if="ciclo.statusAtual === 'consumo'" class="mt-2">
            <div class="bg-gray-100 rounded-full h-2 overflow-hidden">
              <div class="bg-green-500 h-2 rounded-full" :style="{ width: consumoPerc(ciclo) + '%' }"></div>
            </div>
          </div>
          <div class="mt-3 flex gap-2" v-if="NEXT_STATUS_OPTIONS[ciclo.statusAtual]?.length">
            <button @click="() => { avancarCiclo = ciclo; novoStatus = NEXT_STATUS_OPTIONS[ciclo.statusAtual]?.[0] ?? ''; avancarDados = {}; showAvancarModal = true }"
              class="text-xs btn-primary">Avançar Status</button>
          </div>
        </div>
        <div v-if="ciclos.length === 0" class="text-center py-12 text-gray-400">Nenhum ciclo encontrado</div>
      </div>

      <div class="mt-4 flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
        <div class="flex items-center gap-3">
          <span>{{ ciclosTotal }} ciclo(s)</span>
          <select v-model.number="ciclosLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
            <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
          </select>
        </div>
        <div class="flex items-center gap-1">
          <button @click="goCiclosPage(1)" :disabled="ciclosPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
          <button @click="goCiclosPage(ciclosPage - 1)" :disabled="ciclosPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
          <button v-for="p in ciclosVisiblePages" :key="p" @click="goCiclosPage(p)"
            :class="p === ciclosPage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
            class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
          <button @click="goCiclosPage(ciclosPage + 1)" :disabled="ciclosPage >= ciclosTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
          <button @click="goCiclosPage(ciclosTotalPages)" :disabled="ciclosPage >= ciclosTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
        </div>
      </div>
    </div>

    <!-- ─── PLANEJAMENTO ───────────────────────────────────────────────────── -->
    <div v-if="activeTab === 'planejamento'">
      <div class="bg-white rounded-xl border border-gray-200 p-6 max-w-lg">
        <h2 class="text-lg font-semibold text-gray-900 mb-4">Calculadora de Área de Capineira</h2>
        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">Total de UA no rebanho</label>
            <input v-model.number="calcUA" type="number" min="0" step="0.1" class="input-field w-full" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">Meses de consumo</label>
            <input v-model.number="calcMeses" type="number" min="1" max="12" class="input-field w-full" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">Produção estimada (ton/ha/ano)</label>
            <input v-model.number="calcProd" type="number" min="1" step="0.5" class="input-field w-full" />
          </div>
          <button @click="calcularArea" class="btn-primary w-full">Calcular</button>
        </div>
        <div v-if="calcResult" class="mt-6 bg-green-50 rounded-xl p-4">
          <h3 class="font-semibold text-green-800 mb-3">Resultado</h3>
          <div class="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p class="text-green-600 text-xs mb-1">Área necessária</p>
              <p class="text-2xl font-bold text-green-800">{{ calcResult.areaHa }} ha</p>
            </div>
            <div>
              <p class="text-green-600 text-xs mb-1">Total de silagem</p>
              <p class="text-2xl font-bold text-green-800">{{ fmtNum(calcResult.totalKgNecessario / 1000) }} ton</p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ── Modal Novo Silo ───────────────────────────────────────────────── -->
    <div v-if="showSiloModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-4">Novo Silo</h2>
        <div class="space-y-3">
          <input v-model="siloForm.nome" placeholder="Nome do silo" class="input-field w-full" />
          <select v-model="siloForm.tipo" class="input-field w-full">
            <option value="trincheira">Trincheira</option>
            <option value="bag">Bag</option>
            <option value="torta">Torta</option>
            <option value="superficial">Superficial</option>
          </select>

          <!-- Dimensões físicas (apenas para Superficial) -->
          <template v-if="siloForm.tipo === 'superficial'">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-xs text-gray-500">Largura (m)</label>
                <input v-model.number="siloForm.largura" type="number" min="0" step="0.1" class="input-field w-full" />
              </div>
              <div>
                <label class="text-xs text-gray-500">Comprimento (m)</label>
                <input v-model.number="siloForm.comprimento" type="number" min="0" step="0.1" class="input-field w-full" />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-xs text-gray-500">Alt. rebaixo (m)</label>
                <input v-model.number="siloForm.alturaRebaixo" type="number" min="0" step="0.01" class="input-field w-full" />
              </div>
              <div>
                <label class="text-xs text-gray-500">Alt. centro/cume (m)</label>
                <input v-model.number="siloForm.alturaCentro" type="number" min="0" step="0.01" class="input-field w-full" />
              </div>
            </div>
            <div class="bg-green-50 rounded-lg px-4 py-2 flex items-center justify-between">
              <span class="text-xs text-gray-500">Volume calculado</span>
              <span class="font-semibold text-green-700">
                {{ volumeCalculado != null ? volumeCalculado.toFixed(2) + ' m³' : '—' }}
              </span>
            </div>
          </template>

          <!-- Capacidade em toneladas (outros tipos) -->
          <div v-else>
            <label class="text-xs text-gray-500">Capacidade (ton)</label>
            <input v-model.number="siloForm.capacidadeTon" type="number" min="0" class="input-field w-full" />
          </div>

          <textarea v-model="siloForm.observacoes" placeholder="Observações" rows="2" class="input-field w-full" />
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showSiloModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitSilo" :disabled="siloSubmitting" class="btn-primary flex-1">Salvar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Novo Ciclo ──────────────────────────────────────────────── -->
    <div v-if="showCicloModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-4">Novo Ciclo de Silagem</h2>
        <div class="space-y-3">
          <select v-model="cicloForm.silo" class="input-field w-full">
            <option value="">Selecionar silo...</option>
            <option v-for="s in silos.filter(x => x.statusAtual === 'disponivel' || x.statusAtual === 'vazio')"
              :key="s._id" :value="s._id">{{ s.nome }}</option>
          </select>
          <input v-model="cicloForm.nome" placeholder="Nome do ciclo (ex: Silagem Milho Jan/2026)" class="input-field w-full" />
          <input v-model="cicloForm.culturaCorte" placeholder="Cultura (ex: milho, sorgo)" class="input-field w-full" />
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500">Área colhida (ha)</label>
              <input v-model.number="cicloForm.areaHaColhida" type="number" step="0.1" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Produção estimada (ton)</label>
              <input v-model.number="cicloForm.producaoEstimadaTon" type="number" step="0.1" class="input-field w-full" />
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Cultura Forrageira (opcional)</label>
            <select v-model="cicloForm.culturaForrageira" class="input-field w-full">
              <option value="">— Cultura (opcional) —</option>
              <option v-for="c in culturas" :key="c._id" :value="c._id">{{ c.nome }}</option>
            </select>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Mês de colheita</label>
            <select v-model.number="cicloForm.mesColheita" class="input-field w-full">
              <option v-for="(m, i) in ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']" :key="i+1" :value="i+1">{{ m }}</option>
            </select>
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showCicloModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitCiclo" class="btn-primary flex-1">Salvar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Avançar Status ──────────────────────────────────────────── -->
    <div v-if="showAvancarModal && avancarCiclo" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-2">Avançar Status</h2>
        <p class="text-sm text-gray-500 mb-4">{{ avancarCiclo.nome }}</p>
        <div class="space-y-3">
          <div>
            <label class="text-xs text-gray-500">Novo Status</label>
            <select v-model="novoStatus" class="input-field w-full">
              <option v-for="s in NEXT_STATUS_OPTIONS[avancarCiclo.statusAtual]" :key="s" :value="s">
                {{ STATUS_CICLO_LABELS[s] ?? s }}
              </option>
            </select>
          </div>
          <template v-if="novoStatus === 'enchimento' || novoStatus === 'vedacao'">
            <div>
              <label class="text-xs text-gray-500">Quantidade ensilada (kg)</label>
              <input v-model.number="(avancarDados as any).quantidadeEnsiladaKg" type="number" class="input-field w-full" />
            </div>
          </template>
          <template v-if="novoStatus === 'vedacao'">
            <div>
              <label class="text-xs text-gray-500">Data de vedação</label>
              <input v-model="(avancarDados as any).dataVedacao" type="date" class="input-field w-full" />
            </div>
          </template>
          <template v-if="novoStatus === 'pronto'">
            <div>
              <label class="text-xs text-gray-500">Data de abertura</label>
              <input v-model="(avancarDados as any).dataAbertura" type="date" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500">Quantidade disponível (kg)</label>
              <input v-model.number="(avancarDados as any).quantidadeDisponivelKg" type="number" class="input-field w-full" />
            </div>
          </template>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showAvancarModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="confirmarAvancar" class="btn-primary flex-1">Confirmar</button>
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
