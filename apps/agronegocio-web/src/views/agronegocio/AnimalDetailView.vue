<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'
import {
  Chart,
  LineController, LineElement, PointElement,
  LinearScale, CategoryScale, TimeScale,
  Tooltip, Legend,
} from 'chart.js'

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend)

// ── Types ─────────────────────────────────────────────────────────────────────
interface Pesagem {
  data: string
  pesoKg: number
  gmdDesdeAnterior?: number
  responsavel?: string
}

interface Animal {
  _id: string
  brinco: number
  brincoEletronico?: string
  nome?: string
  sexo: string
  raca: string
  categoria: string
  status: string
  origem: string
  dataNascimento?: string
  dataEntrada: string
  pesoEntradaKg: number
  valorAquisicao?: number
  dataCompra?: string
  sisbov?: string
  lote?: { _id: string; nome: string }
  fazenda?: { _id: string; nome: string }
  pesagens: Pesagem[]
}

interface Manejo {
  _id: string
  data: string
  tipoManejo: string
  responsavel?: string
  observacao?: string
  custoTotal?: number
  animaisAlvo?: string[]
  insumosUsados: Array<{ nomeItem: string; quantidade: number; unidade: string }>
}

function custoAnimal(m: Manejo): number | undefined {
  if (m.custoTotal == null) return undefined
  const qtd = m.animaisAlvo?.length ?? 1
  return m.custoTotal / (qtd > 0 ? qtd : 1)
}

// ── State ─────────────────────────────────────────────────────────────────────
const route  = useRoute()
const router = useRouter()
const animalId = computed(() => route.params.id as string)

const animal   = ref<Animal | null>(null)
const manejos  = ref<Manejo[]>([])
const loading  = ref(true)
const error    = ref('')
const manejosLoading = ref(false)

// Compra vinculada
interface CompraSnapshot { animalId: string; valorUnitario: number; custoTotal: number }
interface Compra { _id: string; data: string; valorTotal: number; frete: number; comissao: number; extras: number; animaisSnapshot: CompraSnapshot[] }
const compraAnimal = ref<Compra | null>(null)

interface CustoLinha { data: string; descricao: string; valor: number; acumulado: number }

const custosTimeline = computed((): CustoLinha[] => {
  if (!animal.value) return []
  const linhas: CustoLinha[] = []
  let acumulado = 0

  const valorAq = valorAquisicaoFinal.value
  if (valorAq != null) {
    acumulado += valorAq
    const dataAq = animal.value.dataCompra ?? compraAnimal.value?.data ?? animal.value.dataEntrada
    linhas.push({ data: dataAq, descricao: 'Aquisição', valor: valorAq, acumulado })
  }

  const manejosComCusto = [...manejos.value]
    .filter(m => custoAnimal(m) != null && custoAnimal(m)! > 0)
    .sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime())

  for (const m of manejosComCusto) {
    const valor = custoAnimal(m)!
    acumulado += valor
    linhas.push({ data: m.data, descricao: TIPO_LABELS[m.tipoManejo] ?? m.tipoManejo, valor, acumulado })
  }

  return linhas
})

const custoTotalAcumulado = computed(() => custosTimeline.value.reduce((s, l) => s + l.valor, 0))

const valorAquisicaoFinal = computed(() => {
  if (!animal.value) return undefined
  if (compraAnimal.value) {
    const c = compraAnimal.value
    const snap = c.animaisSnapshot.find(s => s.animalId === animal.value!._id)
    if (snap) {
      const rateioUnitario = c.animaisSnapshot.length > 0
        ? (c.frete + c.comissao + c.extras) / c.animaisSnapshot.length
        : 0
      return +(snap.valorUnitario + rateioUnitario).toFixed(2)
    }
  }
  return animal.value.valorAquisicao
})

// Edit modal
const showEditModal = ref(false)
const editSubmitting = ref(false)
const editForm = ref({
  nome: '', raca: '', categoria: '',
  brincoEletronico: '', sisbov: '',
  dataNascimento: '',
  pesoEntradaKg: null as number | null,
  valorAquisicao: null as number | null,
  status: 'ativo' as string,
  dataSaida: '',
  pesoSaidaKg: null as number | null,
  valorVenda: null as number | null,
})

// Delete
const showDeleteConfirm = ref(false)
const deleteSubmitting  = ref(false)

// Pesagem modal (quick add)
const showPesagemModal = ref(false)
const pesagemForm = ref({ data: '', pesoKg: 0, responsavel: '' })
const pesagemSubmitting = ref(false)

// Chart
const chartCanvas = ref<HTMLCanvasElement | null>(null)
let chartInstance: Chart | null = null

// ── Labels ────────────────────────────────────────────────────────────────────
const CATEGORIA_LABELS: Record<string, string> = {
  bezerro: 'Bezerro', bezerra: 'Bezerra', garrote: 'Garrote',
  novilho: 'Novilho', novilha: 'Novilha', touro: 'Touro',
  vaca: 'Vaca', boi: 'Boi',
}
const TIPO_LABELS: Record<string, string> = {
  vacinacao: 'Vacinação', vermifugacao: 'Vermifugação', carrapaticida: 'Carrapaticida',
  exame_sanitario: 'Exame Sanitário', tratamento: 'Tratamento',
  inseminacao: 'Inseminação', diagnostico_gestacao: 'Diagnóstico Gestação',
  parto: 'Parto', desmama: 'Desmama', monta_natural: 'Monta Natural',
  suplementacao: 'Suplementação', mineralizacao: 'Mineralização', troca_pasto: 'Troca de Pasto',
  entrada_lote: 'Entrada de Lote', saida_abate: 'Saída p/ Abate', saida_venda: 'Saída p/ Venda',
  transferencia_area: 'Transferência de Área', mortalidade: 'Mortalidade', outro: 'Outro',
}
const ORIGEM_LABELS: Record<string, string> = {
  proprio: 'Próprio', comprado: 'Comprado', arrendado: 'Arrendado',
}

// ── Computed ─────────────────────────────────────────────────────────────────
const pesoAtual = computed(() => {
  if (!animal.value) return null
  if (animal.value.pesagens.length > 0)
    return animal.value.pesagens[animal.value.pesagens.length - 1].pesoKg
  return animal.value.pesoEntradaKg
})

const gmdAtual = computed(() => {
  if (!animal.value || animal.value.pesagens.length < 2) return null
  return animal.value.pesagens[animal.value.pesagens.length - 1].gmdDesdeAnterior ?? null
})

const manejosNonPesagem = computed(() =>
  manejos.value.filter(m => m.tipoManejo !== 'pesagem')
)

// ── Data Fetch ────────────────────────────────────────────────────────────────
async function fetchAnimal() {
  loading.value = true
  error.value   = ''
  try {
    animal.value = await apiFetch<Animal>(`/animais-agro/${animalId.value}`)
    // Buscar compra vinculada para obter Custo Final/Cab (inclui rateio de frete, comissão e extras)
    try {
      const res = await apiFetch<{ data: Compra[] }>(`/compras-animais?animalId=${animalId.value}&limit=1`)
      compraAnimal.value = res.data[0] ?? null
    } catch (_) { compraAnimal.value = null }
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

async function fetchManejos() {
  manejosLoading.value = true
  try {
    const res = await apiFetch<{ data: Manejo[] }>(`/manejo-agro?animalId=${animalId.value}&limit=100&sortBy=data&sortOrder=desc`)
    manejos.value = res.data
  } catch (_) {
    manejos.value = []
  } finally {
    manejosLoading.value = false
  }
}

// ── Chart ─────────────────────────────────────────────────────────────────────
function buildChart() {
  if (!chartCanvas.value || !animal.value) return
  if (chartInstance) { chartInstance.destroy(); chartInstance = null }

  const sorted = [...animal.value.pesagens].sort(
    (a, b) => new Date(a.data).getTime() - new Date(b.data).getTime()
  )
  if (sorted.length === 0) return

  const labels = sorted.map(p => new Date(p.data).toLocaleDateString('pt-BR', { timeZone: 'UTC' }))
  const pesos  = sorted.map(p => p.pesoKg)
  const gmds   = sorted.map(p => p.gmdDesdeAnterior != null ? +(p.gmdDesdeAnterior * 1000).toFixed(0) : null)

  chartInstance = new Chart(chartCanvas.value, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Peso (kg)',
          data: pesos,
          borderColor: '#16a34a',
          backgroundColor: 'rgba(22,163,74,0.1)',
          yAxisID: 'yPeso',
          tension: 0.3,
          pointRadius: 4,
          fill: true,
        },
        {
          label: 'GMD (g/dia)',
          data: gmds,
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37,99,235,0.05)',
          yAxisID: 'yGmd',
          tension: 0.3,
          pointRadius: 4,
          fill: false,
          spanGaps: false,
        },
      ],
    },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top' },
        tooltip: {
          callbacks: {
            label: ctx => {
              if (ctx.datasetIndex === 0) return ` Peso: ${ctx.parsed.y} kg`
              return ctx.parsed.y != null ? ` GMD: ${ctx.parsed.y} g/dia` : ' GMD: —'
            },
          },
        },
      },
      scales: {
        yPeso: {
          type: 'linear',
          position: 'left',
          title: { display: true, text: 'Peso (kg)' },
          grid: { color: 'rgba(0,0,0,0.05)' },
        },
        yGmd: {
          type: 'linear',
          position: 'right',
          title: { display: true, text: 'GMD (g/dia)' },
          grid: { drawOnChartArea: false },
        },
      },
    },
  })
}

// ── Edit ──────────────────────────────────────────────────────────────────────
function openEdit() {
  if (!animal.value) return
  editForm.value = {
    nome:             animal.value.nome ?? '',
    raca:             animal.value.raca,
    categoria:        animal.value.categoria,
    brincoEletronico: animal.value.brincoEletronico ?? '',
    sisbov:           animal.value.sisbov ?? '',
    dataNascimento:   animal.value.dataNascimento ? animal.value.dataNascimento.slice(0, 10) : '',
    pesoEntradaKg:    animal.value.pesoEntradaKg,
    valorAquisicao:   animal.value.valorAquisicao ?? null,
    status:           animal.value.status,
    dataSaida:        '',
    pesoSaidaKg:      null,
    valorVenda:       null,
  }
  showEditModal.value = true
}

async function submitEdit() {
  editSubmitting.value = true
  try {
    const body: Record<string, unknown> = {
      nome:             editForm.value.nome || undefined,
      raca:             editForm.value.raca,
      categoria:        editForm.value.categoria,
      brincoEletronico: editForm.value.brincoEletronico || undefined,
      sisbov:           editForm.value.sisbov || undefined,
      dataNascimento:   editForm.value.dataNascimento || undefined,
      pesoEntradaKg:    editForm.value.pesoEntradaKg ?? undefined,
      valorAquisicao:   editForm.value.valorAquisicao ?? undefined,
      status:           editForm.value.status,
      dataSaida:        editForm.value.dataSaida || undefined,
      pesoSaidaKg:      editForm.value.pesoSaidaKg ?? undefined,
      valorVenda:       editForm.value.valorVenda ?? undefined,
    }
    animal.value = await apiFetch<Animal>(`/animais-agro/${animalId.value}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
    showEditModal.value = false
    await nextTick()
    buildChart()
  } catch (e: any) { alert(e.message) }
  finally { editSubmitting.value = false }
}

// ── Delete ────────────────────────────────────────────────────────────────────
async function confirmDelete() {
  deleteSubmitting.value = true
  try {
    await apiFetch(`/animais-agro/${animalId.value}`, { method: 'DELETE' })
    const fazendaId = typeof animal.value?.fazenda === 'object'
      ? animal.value?.fazenda?._id
      : animal.value?.fazenda
    router.push(fazendaId ? `/agronegocio/fazendas/${fazendaId}/animais` : '/agronegocio/fazendas')
  } catch (e: any) { alert(e.message) }
  finally { deleteSubmitting.value = false }
}

// ── Pesagem ───────────────────────────────────────────────────────────────────
async function submitPesagem() {
  pesagemSubmitting.value = true
  try {
    const updated = await apiFetch<Animal>(`/animais-agro/${animalId.value}/pesagem`, {
      method: 'POST',
      body: JSON.stringify(pesagemForm.value),
    })
    animal.value = updated
    showPesagemModal.value = false
    pesagemForm.value = { data: '', pesoKg: 0, responsavel: '' }
    await nextTick()
    buildChart()
  } catch (e: any) { alert(e.message) }
  finally { pesagemSubmitting.value = false }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmtDate(d?: string) { return d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—' }
function fmtNum(n?: number | null) { return n != null ? n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—' }
function fmtBRL(n?: number | null) { return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }
function fmtGmd(g?: number | null) {
  if (g == null) return '—'
  return `${(g * 1000).toFixed(0)} g/dia`
}

// ── Lifecycle ─────────────────────────────────────────────────────────────────
onMounted(async () => {
  await fetchAnimal()
  await fetchManejos()
  await nextTick()
  buildChart()
})

onBeforeUnmount(() => {
  if (chartInstance) { chartInstance.destroy(); chartInstance = null }
})
</script>

<template>
  <div class="p-6 max-w-5xl mx-auto space-y-6">

    <!-- Loading / Error -->
    <div v-if="loading" class="text-gray-400 text-sm">Carregando...</div>
    <div v-else-if="error" class="text-red-600 text-sm">{{ error }}</div>

    <template v-else-if="animal">

      <!-- ── Header ───────────────────────────────────────────────────────── -->
      <div class="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div class="flex items-center gap-3">
            <button @click="router.back()" class="text-gray-400 hover:text-gray-600 text-xl leading-none">←</button>
            <h1 class="text-2xl font-bold text-gray-900">
              Brinco #{{ animal.brinco }}
              <span v-if="animal.nome" class="text-gray-500 font-normal text-xl"> — {{ animal.nome }}</span>
            </h1>
            <span :class="['px-2.5 py-0.5 rounded-full text-xs font-medium',
              animal.status === 'ativo' ? 'bg-green-100 text-green-700' :
              animal.status === 'morto' ? 'bg-red-100 text-red-700' :
              'bg-gray-100 text-gray-600']">
              {{ animal.status }}
            </span>
          </div>
          <p class="mt-1 text-sm text-gray-500 ml-9">
            {{ CATEGORIA_LABELS[animal.categoria] ?? animal.categoria }} ·
            {{ animal.sexo === 'M' ? 'Macho' : 'Fêmea' }} ·
            {{ animal.raca }}
            <span v-if="animal.lote"> · Lote: {{ animal.lote.nome }}</span>
            <span v-if="animal.fazenda"> · {{ animal.fazenda.nome }}</span>
          </p>
        </div>
        <div class="flex gap-2">
          <button @click="() => { pesagemForm.data = new Date().toISOString().slice(0,10); showPesagemModal = true }"
            class="px-3 py-1.5 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700">
            + Pesagem
          </button>
          <button @click="openEdit"
            class="px-3 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">
            Editar
          </button>
          <button @click="showDeleteConfirm = true"
            class="px-3 py-1.5 text-sm border border-red-200 text-red-600 rounded-lg hover:bg-red-50">
            Excluir
          </button>
        </div>
      </div>

      <!-- ── Section 1: Animal Info ─────────────────────────────────────── -->
      <div class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-4">Informações do Animal</h2>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-sm">
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Peso Atual</p>
            <p class="font-semibold text-gray-900">{{ fmtNum(pesoAtual) }} kg</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">GMD Recente</p>
            <p class="font-semibold text-gray-900">{{ fmtGmd(gmdAtual) }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Nº Pesagens</p>
            <p class="text-gray-700">{{ animal.pesagens.length }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Data de Entrada</p>
            <p class="text-gray-700">{{ fmtDate(animal.dataEntrada) }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Nascimento</p>
            <p class="text-gray-700">{{ fmtDate(animal.dataNascimento) }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Origem</p>
            <p class="text-gray-700">{{ ORIGEM_LABELS[animal.origem] ?? animal.origem }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Valor Aquisição</p>
            <p class="text-gray-700">
              {{ fmtBRL(valorAquisicaoFinal) }}
              <span v-if="compraAnimal" class="text-xs text-green-600 ml-1">(c/ frete/comissão)</span>
            </p>
          </div>
          <div v-if="animal.brincoEletronico">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Brinco Eletrônico</p>
            <p class="text-gray-700">{{ animal.brincoEletronico }}</p>
          </div>
          <div v-if="animal.sisbov">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">SISBOV</p>
            <p class="text-gray-700">{{ animal.sisbov }}</p>
          </div>
        </div>
      </div>

      <!-- ── Section 2: Pesagem & GMD ───────────────────────────────────── -->
      <div class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-4">Evolução de Peso e GMD</h2>

        <div v-if="animal.pesagens.length === 0" class="text-sm text-gray-400 text-center py-8">
          Nenhuma pesagem registrada
        </div>
        <template v-else>
          <!-- Chart -->
          <div class="mb-6" style="height: 280px; position: relative;">
            <canvas ref="chartCanvas" />
          </div>

          <!-- 2.1 Pesagem table -->
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead>
                <tr class="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                  <th class="px-4 py-2">#</th>
                  <th class="px-4 py-2">Data</th>
                  <th class="px-4 py-2 text-right">Peso (kg)</th>
                  <th class="px-4 py-2 text-right">GMD (g/dia)</th>
                  <th class="px-4 py-2 text-right">Ganho desde anterior (kg)</th>
                  <th class="px-4 py-2">Responsável</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100">
                <tr v-for="(p, idx) in [...animal.pesagens].sort((a,b) => new Date(b.data).getTime() - new Date(a.data).getTime())"
                  :key="idx" class="hover:bg-gray-50">
                  <td class="px-4 py-2.5 text-gray-400 text-xs">{{ animal.pesagens.length - idx }}</td>
                  <td class="px-4 py-2.5">{{ fmtDate(p.data) }}</td>
                  <td class="px-4 py-2.5 text-right font-medium">{{ fmtNum(p.pesoKg) }}</td>
                  <td class="px-4 py-2.5 text-right" :class="p.gmdDesdeAnterior != null && p.gmdDesdeAnterior < 0 ? 'text-red-600' : ''">
                    {{ fmtGmd(p.gmdDesdeAnterior) }}
                  </td>
                  <td class="px-4 py-2.5 text-right text-gray-500">
                    {{ (() => {
                      const sorted = [...animal.pesagens].sort((a,b) => new Date(a.data).getTime() - new Date(b.data).getTime())
                      const realIdx = sorted.findIndex(s => s.data === p.data && s.pesoKg === p.pesoKg)
                      if (realIdx === 0) return '—'
                      return fmtNum(p.pesoKg - sorted[realIdx - 1].pesoKg)
                    })() }}
                  </td>
                  <td class="px-4 py-2.5 text-gray-500">{{ p.responsavel || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>

      <!-- ── Section 3: Manejo History ──────────────────────────────────── -->
      <div class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-4">Histórico de Manejos</h2>

        <div v-if="manejosLoading" class="text-sm text-gray-400 py-4 text-center">Carregando...</div>
        <div v-else-if="manejosNonPesagem.length === 0" class="text-sm text-gray-400 text-center py-8">
          Nenhum manejo registrado para este animal
        </div>
        <div v-else class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                <th class="px-4 py-2">Data</th>
                <th class="px-4 py-2">Tipo</th>
                <th class="px-4 py-2">Insumos</th>
                <th class="px-4 py-2 text-right">Custo</th>
                <th class="px-4 py-2">Responsável</th>
                <th class="px-4 py-2">Observação</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="m in manejosNonPesagem" :key="m._id" class="hover:bg-gray-50">
                <td class="px-4 py-2.5 whitespace-nowrap">{{ fmtDate(m.data) }}</td>
                <td class="px-4 py-2.5">
                  <span class="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">
                    {{ TIPO_LABELS[m.tipoManejo] ?? m.tipoManejo }}
                  </span>
                </td>
                <td class="px-4 py-2.5 text-gray-500 text-xs">
                  <span v-if="m.insumosUsados.length === 0">—</span>
                  <span v-else>{{ m.insumosUsados.map(i => `${i.nomeItem} (${i.quantidade} ${i.unidade})`).join(', ') }}</span>
                </td>
                <td class="px-4 py-2.5 text-right">
                  {{ fmtBRL(custoAnimal(m)) }}
                  <span v-if="m.animaisAlvo && m.animaisAlvo.length > 1" class="text-xs text-gray-400 block">
                    (total {{ fmtBRL(m.custoTotal) }} ÷ {{ m.animaisAlvo.length }} animais)
                  </span>
                </td>
                <td class="px-4 py-2.5 text-gray-500">{{ m.responsavel || '—' }}</td>
                <td class="px-4 py-2.5 text-gray-500 max-w-xs truncate">{{ m.observacao || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- ── Section 4: Custo Acumulado ────────────────────────────────────── -->
      <div class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-4">Custo Acumulado</h2>

        <div v-if="custosTimeline.length === 0" class="text-sm text-gray-400 text-center py-8">
          Nenhum custo registrado para este animal
        </div>
        <div v-else class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                <th class="px-4 py-2 w-8">#</th>
                <th class="px-4 py-2">Data</th>
                <th class="px-4 py-2">Descrição</th>
                <th class="px-4 py-2 text-right">Valor</th>
                <th class="px-4 py-2 text-right">Acumulado</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="(l, idx) in custosTimeline" :key="idx" class="hover:bg-gray-50"
                :class="idx === 0 ? 'bg-green-50/50' : ''">
                <td class="px-4 py-2.5 text-gray-400 text-xs">{{ idx + 1 }}</td>
                <td class="px-4 py-2.5 whitespace-nowrap">{{ fmtDate(l.data) }}</td>
                <td class="px-4 py-2.5">
                  <span v-if="idx === 0" class="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700 font-medium">{{ l.descricao }}</span>
                  <span v-else class="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">{{ l.descricao }}</span>
                </td>
                <td class="px-4 py-2.5 text-right font-medium">{{ fmtBRL(l.valor) }}</td>
                <td class="px-4 py-2.5 text-right text-gray-500">{{ fmtBRL(l.acumulado) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="border-t-2 border-gray-200 bg-gray-50 font-semibold">
                <td colspan="3" class="px-4 py-3 text-gray-700">Custo Total Atual</td>
                <td class="px-4 py-3 text-right text-gray-900">{{ fmtBRL(custoTotalAcumulado) }}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

    </template>

    <!-- ── Edit Modal ──────────────────────────────────────────────────────── -->
    <div v-if="showEditModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 overflow-y-auto max-h-[90vh]">
        <h2 class="text-lg font-semibold mb-4">Editar Animal</h2>
        <div class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Nome</label>
              <input v-model="editForm.nome" placeholder="Nome (opcional)" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Raça</label>
              <input v-model="editForm.raca" placeholder="Raça" class="input-field w-full" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Categoria</label>
              <select v-model="editForm.categoria" class="input-field w-full">
                <option value="bezerro">Bezerro</option>
                <option value="bezerra">Bezerra</option>
                <option value="garrote">Garrote</option>
                <option value="novilho">Novilho</option>
                <option value="novilha">Novilha</option>
                <option value="touro">Touro</option>
                <option value="vaca">Vaca</option>
                <option value="boi">Boi</option>
              </select>
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Status</label>
              <select v-model="editForm.status" class="input-field w-full">
                <option value="ativo">Ativo</option>
                <option value="morto">Morto</option>
                <option value="vendido">Vendido</option>
                <option value="abatido">Abatido</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Brinco Eletrônico</label>
              <input v-model="editForm.brincoEletronico" placeholder="EID (opcional)" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">SISBOV</label>
              <input v-model="editForm.sisbov" placeholder="SISBOV (opcional)" class="input-field w-full" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Data de Nascimento</label>
              <input v-model="editForm.dataNascimento" type="date" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Peso de Entrada (kg)</label>
              <input v-model.number="editForm.pesoEntradaKg" type="number" min="0" step="0.1" placeholder="0" class="input-field w-full" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Valor de Aquisição (R$)</label>
              <input v-model.number="editForm.valorAquisicao" type="number" min="0" step="0.01" placeholder="0,00" class="input-field w-full" />
            </div>
          </div>
          <!-- Saída fields — show when status changes away from ativo -->
          <template v-if="editForm.status !== 'ativo'">
            <div class="border-t pt-3 mt-1">
              <p class="text-xs text-gray-500 mb-2">Dados de Saída</p>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="text-xs text-gray-500 mb-1 block">Data de Saída</label>
                  <input v-model="editForm.dataSaida" type="date" class="input-field w-full" />
                </div>
                <div>
                  <label class="text-xs text-gray-500 mb-1 block">Peso de Saída (kg)</label>
                  <input v-model.number="editForm.pesoSaidaKg" type="number" min="0" step="0.1" placeholder="0" class="input-field w-full" />
                </div>
              </div>
              <div v-if="editForm.status === 'vendido'" class="mt-3">
                <label class="text-xs text-gray-500 mb-1 block">Valor de Venda (R$)</label>
                <input v-model.number="editForm.valorVenda" type="number" min="0" step="0.01" placeholder="0,00" class="input-field w-full" />
              </div>
            </div>
          </template>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showEditModal = false" class="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Cancelar</button>
          <button @click="submitEdit" :disabled="editSubmitting" class="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 disabled:opacity-50">
            {{ editSubmitting ? 'Salvando...' : 'Salvar' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ── Delete Confirm ──────────────────────────────────────────────────── -->
    <div v-if="showDeleteConfirm" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-2">Confirmar Exclusão</h2>
        <p class="text-sm text-gray-600 mb-5">
          Excluir permanentemente o animal <strong>Brinco #{{ animal?.brinco }}</strong>?
          Esta ação não pode ser desfeita.
        </p>
        <div class="flex gap-3">
          <button @click="showDeleteConfirm = false" class="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Cancelar</button>
          <button @click="confirmDelete" :disabled="deleteSubmitting"
            class="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700 disabled:opacity-50">
            {{ deleteSubmitting ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ── Pesagem Modal ───────────────────────────────────────────────────── -->
    <div v-if="showPesagemModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-4">Registrar Pesagem</h2>
        <div class="space-y-3">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Data</label>
            <input v-model="pesagemForm.data" type="date" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Peso (kg)</label>
            <input v-model.number="pesagemForm.pesoKg" type="number" min="0" step="0.1" placeholder="0" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Responsável (opcional)</label>
            <input v-model="pesagemForm.responsavel" placeholder="Nome" class="input-field w-full" />
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showPesagemModal = false" class="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Cancelar</button>
          <button @click="submitPesagem" :disabled="pesagemSubmitting"
            class="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 disabled:opacity-50">
            {{ pesagemSubmitting ? 'Salvando...' : 'Salvar' }}
          </button>
        </div>
      </div>
    </div>

  </div>
</template>
