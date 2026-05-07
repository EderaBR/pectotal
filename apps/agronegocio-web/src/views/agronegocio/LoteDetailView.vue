<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'
import {
  Chart,
  LineController, LineElement, PointElement,
  LinearScale, CategoryScale,
  Tooltip, Legend,
} from 'chart.js'

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend)

// ── Types ─────────────────────────────────────────────────────────────────────
interface Lote {
  _id: string
  nome: string
  fase: string
  categoria: string
  status: string
  dataEntrada: string
  quantidadeEntrada: number
  quantidadeAtual: number
  pesoEntradaTotalKg: number
  pesoAtualTotalKg?: number
  custoTotalAcumulado: number
  observacao?: string
  fazenda?: { _id: string; nome: string }
  area?: { _id: string; nome: string; tipo: string }
}

interface PesagemAgregada {
  data: string
  pesoMedioKg: number
  gmdMedio: number | null
  totalAnimais: number
}

// ── State ─────────────────────────────────────────────────────────────────────
const route   = useRoute()
const router  = useRouter()
const loteId  = computed(() => route.params.id as string)

const lote     = ref<Lote | null>(null)
const pesagens = ref<PesagemAgregada[]>([])
const loading  = ref(true)
const error    = ref('')

const chartCanvas = ref<HTMLCanvasElement | null>(null)
let chartInstance: Chart | null = null

// ── Labels ────────────────────────────────────────────────────────────────────
const FASE_LABELS: Record<string, string> = {
  cria: 'Cria', recria: 'Recria', engorda: 'Engorda',
  terminacao: 'Terminação', reproducao: 'Reprodução',
}
const CATEGORIA_LABELS: Record<string, string> = {
  bezerro: 'Bezerro', bezerra: 'Bezerra', garrote: 'Garrote',
  novilho: 'Novilho', novilha: 'Novilha', touro: 'Touro',
  vaca: 'Vaca', boi: 'Boi',
}

// ── Computed ──────────────────────────────────────────────────────────────────
const ultimaPesagem = computed(() =>
  pesagens.value.length > 0 ? pesagens.value[pesagens.value.length - 1] : null
)

const pesoMedioAtual = computed(() => ultimaPesagem.value?.pesoMedioKg ?? null)
const gmdMedioAtual  = computed(() => ultimaPesagem.value?.gmdMedio ?? null)

// ── Fetch ─────────────────────────────────────────────────────────────────────
async function fetchAll() {
  loading.value = true
  error.value = ''
  try {
    const [loteData, pesData] = await Promise.all([
      apiFetch<Lote>(`/lotes/${loteId.value}`),
      apiFetch<PesagemAgregada[]>(`/lotes/${loteId.value}/pesagens-agregadas`),
    ])
    lote.value     = loteData
    pesagens.value = pesData
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

// ── Chart ─────────────────────────────────────────────────────────────────────
function buildChart() {
  if (!chartCanvas.value || pesagens.value.length === 0) return
  if (chartInstance) { chartInstance.destroy(); chartInstance = null }

  const labels = pesagens.value.map(p =>
    new Date(p.data + 'T12:00:00').toLocaleDateString('pt-BR', { timeZone: 'UTC' })
  )
  const pesos = pesagens.value.map(p => p.pesoMedioKg)
  const gmds  = pesagens.value.map(p =>
    p.gmdMedio != null ? +(p.gmdMedio * 1000).toFixed(0) : null
  )

  chartInstance = new Chart(chartCanvas.value, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Peso Médio (kg)',
          data: pesos,
          borderColor: '#16a34a',
          backgroundColor: 'rgba(22,163,74,0.1)',
          yAxisID: 'yPeso',
          tension: 0.3,
          pointRadius: 5,
          fill: true,
        },
        {
          label: 'GMD Médio (g/dia)',
          data: gmds,
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37,99,235,0.05)',
          yAxisID: 'yGmd',
          tension: 0.3,
          pointRadius: 5,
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
              if (ctx.datasetIndex === 0) return ` Peso médio: ${ctx.parsed.y} kg`
              return ctx.parsed.y != null ? ` GMD médio: ${ctx.parsed.y} g/dia` : ' GMD: —'
            },
          },
        },
      },
      scales: {
        yPeso: {
          type: 'linear',
          position: 'left',
          title: { display: true, text: 'Peso Médio (kg)' },
          grid: { color: 'rgba(0,0,0,0.05)' },
        },
        yGmd: {
          type: 'linear',
          position: 'right',
          title: { display: true, text: 'GMD Médio (g/dia)' },
          grid: { drawOnChartArea: false },
        },
      },
    },
  })
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmtDate(d?: string) {
  if (!d) return '—'
  return new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}
function fmtNum(n?: number | null, dec = 1) {
  return n != null ? n.toLocaleString('pt-BR', { maximumFractionDigits: dec }) : '—'
}
function fmtBRL(n?: number | null) {
  return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'
}
function fmtGmd(g: number | null) {
  if (g == null) return '—'
  return `${(g * 1000).toFixed(0)} g/dia`
}

// ── Lifecycle ─────────────────────────────────────────────────────────────────
onMounted(async () => {
  await fetchAll()
  await nextTick()
  buildChart()
})

onBeforeUnmount(() => {
  if (chartInstance) { chartInstance.destroy(); chartInstance = null }
})
</script>

<template>
  <div class="p-6 max-w-5xl mx-auto space-y-6">

    <div v-if="loading" class="text-gray-400 text-sm">Carregando...</div>
    <div v-else-if="error" class="text-red-600 text-sm">{{ error }}</div>

    <template v-else-if="lote">

      <!-- ── Header ───────────────────────────────────────────────────────── -->
      <div class="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div class="flex items-center gap-3">
            <button @click="router.back()" class="text-gray-400 hover:text-gray-600 text-xl leading-none">←</button>
            <h1 class="text-2xl font-bold text-gray-900">{{ lote.nome }}</h1>
            <span :class="['px-2.5 py-0.5 rounded-full text-xs font-medium',
              lote.status === 'ativo'      ? 'bg-green-100 text-green-700' :
              lote.status === 'finalizado' ? 'bg-blue-100 text-blue-700' :
              'bg-gray-100 text-gray-600']">
              {{ lote.status }}
            </span>
          </div>
          <p class="mt-1 text-sm text-gray-500 ml-9">
            {{ FASE_LABELS[lote.fase] ?? lote.fase }} ·
            {{ CATEGORIA_LABELS[lote.categoria] ?? lote.categoria }}
            <span v-if="lote.fazenda"> · {{ lote.fazenda.nome }}</span>
            <span v-if="lote.area"> · {{ lote.area.nome }}</span>
          </p>
        </div>
        <router-link
          v-if="lote.fazenda"
          :to="`/agronegocio/fazendas/${lote.fazenda._id}/lotes`"
          class="px-3 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">
          Ver Fazenda
        </router-link>
      </div>

      <!-- ── Section 1: Lote Info ──────────────────────────────────────────── -->
      <div class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-4">Informações do Lote</h2>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-sm">
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Peso Médio Atual</p>
            <p class="font-semibold text-gray-900">{{ fmtNum(pesoMedioAtual) }} kg</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">GMD Médio Recente</p>
            <p class="font-semibold text-gray-900">{{ fmtGmd(gmdMedioAtual) }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Qtd. Atual</p>
            <p class="text-gray-700">{{ lote.quantidadeAtual }} animais</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Qtd. Entrada</p>
            <p class="text-gray-700">{{ lote.quantidadeEntrada }} animais</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Peso Entrada Total</p>
            <p class="text-gray-700">{{ fmtNum(lote.pesoEntradaTotalKg) }} kg</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Peso Atual Total</p>
            <p class="text-gray-700">{{ lote.pesoAtualTotalKg ? fmtNum(lote.pesoAtualTotalKg) + ' kg' : '—' }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Data de Entrada</p>
            <p class="text-gray-700">{{ fmtDate(lote.dataEntrada) }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Custo Acumulado</p>
            <p class="text-gray-700">{{ fmtBRL(lote.custoTotalAcumulado) }}</p>
          </div>
          <div v-if="lote.observacao" class="col-span-2 md:col-span-4">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Observação</p>
            <p class="text-gray-700">{{ lote.observacao }}</p>
          </div>
        </div>
      </div>

      <!-- ── Section 2: Pesagem Agregada ──────────────────────────────────── -->
      <div class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-1">Evolução de Peso e GMD — Média do Lote</h2>
        <p class="text-xs text-gray-400 mb-4">
          Média calculada sobre os animais que possuem pesagem em cada data.
          Datas com diferentes contagens indicam que nem todos os animais foram pesados juntos.
        </p>

        <div v-if="pesagens.length === 0" class="text-sm text-gray-400 text-center py-8">
          Nenhuma pesagem registrada para os animais deste lote
        </div>
        <template v-else>
          <!-- Chart -->
          <div class="mb-6" style="height: 280px; position: relative;">
            <canvas ref="chartCanvas" />
          </div>

          <!-- Data table -->
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead>
                <tr class="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                  <th class="px-4 py-2">#</th>
                  <th class="px-4 py-2">Data</th>
                  <th class="px-4 py-2 text-right">Peso Médio (kg)</th>
                  <th class="px-4 py-2 text-right">GMD Médio (g/dia)</th>
                  <th class="px-4 py-2 text-right">Ganho Médio desde anterior (kg)</th>
                  <th class="px-4 py-2 text-right">Animais pesados</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100">
                <tr
                  v-for="(p, idx) in [...pesagens].reverse()"
                  :key="p.data"
                  class="hover:bg-gray-50">
                  <td class="px-4 py-2.5 text-gray-400 text-xs">{{ pesagens.length - idx }}</td>
                  <td class="px-4 py-2.5">{{ fmtDate(p.data) }}</td>
                  <td class="px-4 py-2.5 text-right font-medium">{{ fmtNum(p.pesoMedioKg, 2) }}</td>
                  <td class="px-4 py-2.5 text-right"
                    :class="p.gmdMedio != null && p.gmdMedio < 0 ? 'text-red-600' : ''">
                    {{ fmtGmd(p.gmdMedio) }}
                  </td>
                  <td class="px-4 py-2.5 text-right text-gray-500">
                    {{ (() => {
                      const realIdx = pesagens.length - 1 - idx
                      if (realIdx === 0) return '—'
                      return fmtNum(p.pesoMedioKg - pesagens[realIdx - 1].pesoMedioKg, 2)
                    })() }}
                  </td>
                  <td class="px-4 py-2.5 text-right">
                    <span class="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">
                      {{ p.totalAnimais }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>

    </template>
  </div>
</template>
