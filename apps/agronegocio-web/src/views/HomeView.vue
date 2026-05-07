<template>
  <div class="p-6 max-w-5xl mx-auto space-y-6">
    <div>
      <h1 class="text-2xl font-bold text-gray-900">Dashboard — Agronegócio</h1>
      <p class="mt-1 text-sm text-gray-500">Visão geral das operações agropecuárias.</p>
    </div>

    <div v-if="loading" class="text-center py-12 text-gray-400">Carregando...</div>
    <div v-else-if="error" class="text-sm text-red-600 bg-red-50 rounded-lg p-3">{{ error }}</div>

    <template v-else>
      <!-- KPI Cards -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div class="bg-white rounded-xl border border-gray-200 p-5">
          <div class="text-xs text-gray-500 mb-1">Grupos</div>
          <div class="text-3xl font-bold text-gray-800">{{ kpi.grupos }}</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-200 p-5">
          <div class="text-xs text-gray-500 mb-1">Fazendas</div>
          <div class="text-3xl font-bold text-gray-800">{{ kpi.fazendas }}</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-200 p-5">
          <div class="text-xs text-gray-500 mb-1">Animais</div>
          <div class="text-3xl font-bold text-gray-800">{{ kpi.animaisTotal }}</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-200 p-5">
          <div class="text-xs text-gray-500 mb-1">Despesas do Mês</div>
          <div class="text-2xl font-bold text-gray-800">{{ fmtR(kpi.despesasMes) }}</div>
        </div>
      </div>

      <!-- Bottom row -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">

        <!-- Animais por Status pie chart -->
        <div class="bg-white rounded-xl border border-gray-200 p-5">
          <h2 class="text-sm font-semibold text-gray-700 mb-4">Animais por Status</h2>
          <div class="flex items-center gap-6">
            <div class="w-36 h-36 flex-shrink-0">
              <canvas ref="pieCanvas" />
            </div>
            <div class="space-y-2 text-sm">
              <div class="flex items-center gap-2">
                <span class="w-3 h-3 rounded-full bg-green-500 inline-block"></span>
                <span class="text-gray-600">Ativos</span>
                <span class="ml-auto font-semibold text-gray-800">{{ kpi.animaisAtivo }}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="w-3 h-3 rounded-full bg-blue-400 inline-block"></span>
                <span class="text-gray-600">Vendidos</span>
                <span class="ml-auto font-semibold text-gray-800">{{ kpi.animaisVendido }}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="w-3 h-3 rounded-full bg-red-400 inline-block"></span>
                <span class="text-gray-600">Mortos</span>
                <span class="ml-auto font-semibold text-gray-800">{{ kpi.animaisMorto }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Acesso Rápido -->
        <div class="bg-white rounded-xl border border-gray-200 p-5">
          <h2 class="text-sm font-semibold text-gray-700 mb-4">Acesso Rápido</h2>
          <div class="space-y-2">
            <RouterLink to="/agronegocio/grupos"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-green-50 text-sm text-gray-700 hover:text-green-700 transition-colors">
              <span class="text-xl">🌾</span>
              <span>Gerenciar Grupos Agro</span>
            </RouterLink>
            <RouterLink to="/agronegocio/fazendas"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-green-50 text-sm text-gray-700 hover:text-green-700 transition-colors">
              <span class="text-xl">🚜</span>
              <span>Gerenciar Fazendas</span>
            </RouterLink>
            <RouterLink to="/despesas"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-green-50 text-sm text-gray-700 hover:text-green-700 transition-colors">
              <span class="text-xl">💳</span>
              <span>Controle de Despesas</span>
            </RouterLink>
          </div>
        </div>

      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, nextTick } from 'vue'
import { Chart, ArcElement, Tooltip, Legend, PieController } from 'chart.js'
import { apiFetch } from '../lib/api'
import { useAuthStore } from '../stores/auth'

Chart.register(PieController, ArcElement, Tooltip, Legend)

const auth = useAuthStore()
const loading = ref(false)
const error = ref<string | null>(null)
const pieCanvas = ref<HTMLCanvasElement | null>(null)
let pieChart: Chart | null = null

const kpi = ref({
  grupos: 0, fazendas: 0, despesasMes: 0,
  animaisTotal: 0, animaisAtivo: 0, animaisVendido: 0, animaisMorto: 0,
})

async function loadKpi() {
  loading.value = true
  error.value = null
  try {
    const [grupos, fazendas, ativo, vendido, morto] = await Promise.all([
      apiFetch<{ total: number }>('/grupos-agro?limit=1').catch(() => ({ total: 0 })),
      apiFetch<{ total: number }>('/fazendas?limit=1').catch(() => ({ total: 0 })),
      apiFetch<{ total: number }>('/animais-agro?limit=1&status=ativo').catch(() => ({ total: 0 })),
      apiFetch<{ total: number }>('/animais-agro?limit=1&status=vendido').catch(() => ({ total: 0 })),
      apiFetch<{ total: number }>('/animais-agro?limit=1&status=morto').catch(() => ({ total: 0 })),
    ])
    kpi.value.grupos = grupos.total
    kpi.value.fazendas = fazendas.total
    kpi.value.animaisAtivo = ativo.total
    kpi.value.animaisVendido = vendido.total
    kpi.value.animaisMorto = morto.total
    kpi.value.animaisTotal = ativo.total + vendido.total + morto.total

    await nextTick()
    drawPie()
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

function drawPie() {
  if (!pieCanvas.value) return
  if (pieChart) { pieChart.destroy(); pieChart = null }

  const { animaisAtivo, animaisVendido, animaisMorto } = kpi.value
  const total = animaisAtivo + animaisVendido + animaisMorto
  if (total === 0) return

  pieChart = new Chart(pieCanvas.value, {
    type: 'pie',
    data: {
      labels: ['Ativos', 'Vendidos', 'Mortos'],
      datasets: [{
        data: [animaisAtivo, animaisVendido, animaisMorto],
        backgroundColor: ['#22c55e', '#60a5fa', '#f87171'],
        borderWidth: 1,
        borderColor: '#fff',
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.label}: ${ctx.parsed} (${((ctx.parsed / total) * 100).toFixed(1)}%)`,
          },
        },
      },
    },
  })
}

function fmtR(n: number) {
  return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

onMounted(loadKpi)
</script>
