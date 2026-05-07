<template>
  <div class="p-6 max-w-7xl mx-auto space-y-6">
    <div>
      <h1 class="text-2xl font-bold text-gray-900">Exigências Nutricionais</h1>
      <p class="mt-1 text-sm text-gray-500">Tabelas BR-CORTE 2023 — animais em crescimento e terminação.</p>
    </div>

    <!-- Tab switcher -->
    <div class="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
      <button
        v-for="tab in TABS" :key="tab.id"
        @click="activeTab = tab.id"
        :class="['px-4 py-1.5 rounded-md text-sm font-medium transition-colors',
                 activeTab === tab.id ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700']">
        {{ tab.label }}
      </button>
    </div>

    <!-- Filters row -->
    <div class="flex flex-wrap gap-3 items-end">
      <div class="flex flex-col gap-1">
        <label class="text-xs text-gray-500 font-medium">Sistema de Produção</label>
        <select v-model="filterSistema" class="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-green-500 focus:border-transparent">
          <option value="confinamento">Confinamento</option>
          <option value="pasto">Pasto</option>
        </select>
      </div>

      <div class="flex flex-col gap-1">
        <label class="text-xs text-gray-500 font-medium">Grupo Genético</label>
        <select v-model="filterGrupo" class="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-green-500 focus:border-transparent">
          <option value="zebuino">Zebuíno</option>
          <option value="cruzado_corte">Cruzado de Corte</option>
          <option value="cruzado_leite">Cruzado de Leite</option>
        </select>
      </div>

      <div class="flex flex-col gap-1">
        <label class="text-xs text-gray-500 font-medium">Classe Sexual</label>
        <select v-model="filterSexo" class="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-green-500 focus:border-transparent">
          <option value="macho_nao_castrado">Macho Não Castrado</option>
          <option value="macho_castrado">Macho Castrado</option>
          <option value="femea">Fêmea</option>
        </select>
      </div>

      <!-- Extra filters for consulta tab -->
      <template v-if="activeTab === 'consulta'">
        <div class="flex flex-col gap-1">
          <label class="text-xs text-gray-500 font-medium">Peso Corporal (kg)</label>
          <select v-model="filterPeso" class="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-green-500 focus:border-transparent">
            <option v-for="p in PESOS" :key="p" :value="p">{{ p }} kg</option>
          </select>
        </div>
        <div class="flex flex-col gap-1">
          <label class="text-xs text-gray-500 font-medium">GMD (kg/dia)</label>
          <select v-model="filterGmd" class="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-green-500 focus:border-transparent">
            <option v-for="g in GMDS" :key="g" :value="g">{{ g }} kg/dia</option>
          </select>
        </div>
      </template>

      <!-- Sub-table selector (tabela mode) -->
      <template v-if="activeTab === 'tabela'">
        <div class="flex gap-1 ml-2">
          <button v-for="st in SUB_TABS" :key="st.id" @click="subTab = st.id"
            :class="['px-3 py-2 rounded-lg text-sm font-medium border transition-colors',
                     subTab === st.id ? 'bg-green-600 text-white border-green-600' : 'bg-white text-gray-600 border-gray-300 hover:border-green-400']">
            {{ st.label }}
          </button>
        </div>
      </template>
    </div>

    <!-- Loading / error -->
    <div v-if="loading" class="text-center py-8 text-gray-400">Carregando...</div>
    <div v-else-if="error" class="text-sm text-red-600 bg-red-50 rounded-lg p-3">{{ error }}</div>

    <!-- TAB: TABELA COMPLETA -->
    <template v-else-if="activeTab === 'tabela'">
      <div class="text-xs text-gray-500 mb-2">
        {{ rows.length }} combinações · Tabela BR-CORTE 2023 ·
        Inverno = 22°C / 65% UR · Verão = 29°C / 79% UR
      </div>

      <div class="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
        <table class="min-w-full text-xs">
          <thead>
            <tr class="bg-gray-50 border-b border-gray-200">
              <th class="px-3 py-2 text-left font-semibold text-gray-700 sticky left-0 bg-gray-50">PC (kg)</th>
              <th class="px-3 py-2 text-left font-semibold text-gray-700 sticky left-12 bg-gray-50">GMD (kg/d)</th>
              <th v-for="col in activeCols" :key="col.key" class="px-3 py-2 text-right font-semibold text-gray-700 whitespace-nowrap">
                {{ col.label }}
              </th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(row, idx) in rows" :key="idx">
              <tr :class="['border-b border-gray-100 hover:bg-green-50 transition-colors',
                           idx % 4 === 0 ? 'bg-white' : 'bg-gray-50/40']">
                <td class="px-3 py-1.5 font-medium text-gray-700 sticky left-0" :class="idx % 4 === 0 ? 'bg-white' : 'bg-gray-50/40'">
                  {{ idx % 4 === 0 ? row.pesoCorpKg : '' }}
                </td>
                <td class="px-3 py-1.5 text-gray-600 sticky left-12" :class="idx % 4 === 0 ? 'bg-white' : 'bg-gray-50/40'">
                  {{ row.gmd }}
                </td>
                <td v-for="col in activeCols" :key="col.key" class="px-3 py-1.5 text-right text-gray-700 font-mono">
                  {{ fmtVal(getVal(row, col.key), col.decimals) }}
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </template>

    <!-- TAB: CONSULTA PONTUAL -->
    <template v-else-if="activeTab === 'consulta'">
      <div v-if="!consultaRow" class="text-center py-8 text-gray-400 text-sm">
        Selecione sistema, grupo genético, classe sexual, peso e GMD para consultar.
      </div>
      <div v-else class="space-y-6">
        <!-- Gerais -->
        <div class="bg-white rounded-xl border border-gray-200 p-5">
          <h2 class="text-sm font-semibold text-gray-700 mb-3">Gerais — Energia e Proteína</h2>
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            <div v-for="col in COLS_GERAIS" :key="col.key" class="bg-gray-50 rounded-lg p-3">
              <div class="text-xs text-gray-500 mb-1">{{ col.label }}</div>
              <div class="text-lg font-bold text-gray-800">{{ fmtVal(getVal(consultaRow, col.key), col.decimals) }}</div>
            </div>
          </div>
        </div>

        <!-- Minerais -->
        <div class="bg-white rounded-xl border border-gray-200 p-5">
          <h2 class="text-sm font-semibold text-gray-700 mb-3">Minerais</h2>
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            <div v-for="col in COLS_MINERAIS" :key="col.key" class="bg-gray-50 rounded-lg p-3">
              <div class="text-xs text-gray-500 mb-1">{{ col.label }}</div>
              <div class="text-lg font-bold text-gray-800">{{ fmtVal(getVal(consultaRow, col.key), col.decimals) }}</div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { apiFetch } from '../../lib/api'

interface Minerais {
  caGDia: number; pGDia: number; caP: number; mgGDia: number; naGDia: number
  kGDia: number; sGDia: number; cuMgDia: number; coMgDia: number; crMgDia: number
  feMgDia: number; mnMgDia: number; moMgDia: number; seMgDia: number; znMgDia: number
}

interface ExigRow {
  pesoCorpKg: number; gmd: number
  cmsKgDia: number; aguaVeraoL: number; aguaInvernoL: number
  emMcalDia: number; ndtKgDia: number; ndtPercent: number
  pdrGDia: number; pndrGDia: number; pbGDia: number
  pbPercent: number; pdrPercentPb: number; pndrPercentPb: number
  minerais: Minerais
}

const TABS = [
  { id: 'tabela',   label: 'Tabela Completa' },
  { id: 'consulta', label: 'Consulta Pontual' },
]

const SUB_TABS = [
  { id: 'gerais',   label: 'Gerais' },
  { id: 'minerais', label: 'Minerais' },
]

const PESOS = [210, 270, 330, 390, 450, 510, 570, 630]
const GMDS  = [0.3, 0.8, 1.3, 1.8]

interface ColDef { key: string; label: string; decimals: number }

const COLS_GERAIS: ColDef[] = [
  { key: 'cmsKgDia',       label: 'CMS (kg/dia)',    decimals: 1 },
  { key: 'aguaInvernoL',   label: 'Água Inv. (L)',   decimals: 1 },
  { key: 'aguaVeraoL',     label: 'Água Ver. (L)',   decimals: 1 },
  { key: 'emMcalDia',      label: 'EM (Mcal/dia)',   decimals: 1 },
  { key: 'ndtKgDia',       label: 'NDT (kg/dia)',    decimals: 1 },
  { key: 'ndtPercent',     label: 'NDT (%)',         decimals: 1 },
  { key: 'pdrGDia',        label: 'PDR (g/dia)',     decimals: 0 },
  { key: 'pndrGDia',       label: 'PNDR (g/dia)',    decimals: 0 },
  { key: 'pbGDia',         label: 'PB (g/dia)',      decimals: 0 },
  { key: 'pbPercent',      label: 'PB (%)',          decimals: 1 },
  { key: 'pdrPercentPb',   label: 'PDR (% PB)',      decimals: 1 },
  { key: 'pndrPercentPb',  label: 'PNDR (% PB)',     decimals: 1 },
]

const COLS_MINERAIS: ColDef[] = [
  { key: 'minerais.caGDia',  label: 'Ca (g/dia)',   decimals: 2 },
  { key: 'minerais.pGDia',   label: 'P (g/dia)',    decimals: 2 },
  { key: 'minerais.caP',     label: 'Ca/P',         decimals: 2 },
  { key: 'minerais.mgGDia',  label: 'Mg (g/dia)',   decimals: 2 },
  { key: 'minerais.naGDia',  label: 'Na (g/dia)',   decimals: 2 },
  { key: 'minerais.kGDia',   label: 'K (g/dia)',    decimals: 2 },
  { key: 'minerais.sGDia',   label: 'S (g/dia)',    decimals: 2 },
  { key: 'minerais.cuMgDia', label: 'Cu (mg/dia)',  decimals: 2 },
  { key: 'minerais.coMgDia', label: 'Co (mg/dia)',  decimals: 2 },
  { key: 'minerais.crMgDia', label: 'Cr (mg/dia)',  decimals: 2 },
  { key: 'minerais.feMgDia', label: 'Fe (mg/dia)',  decimals: 0 },
  { key: 'minerais.mnMgDia', label: 'Mn (mg/dia)',  decimals: 2 },
  { key: 'minerais.moMgDia', label: 'Mo (mg/dia)',  decimals: 2 },
  { key: 'minerais.seMgDia', label: 'Se (mg/dia)',  decimals: 2 },
  { key: 'minerais.znMgDia', label: 'Zn (mg/dia)',  decimals: 2 },
]

// State
const activeTab   = ref<'tabela' | 'consulta'>('tabela')
const subTab      = ref<'gerais' | 'minerais'>('gerais')
const filterSistema = ref('confinamento')
const filterGrupo   = ref('zebuino')
const filterSexo    = ref('macho_nao_castrado')
const filterPeso    = ref(450)
const filterGmd     = ref(1.3)

const loading  = ref(false)
const error    = ref<string | null>(null)
const rows     = ref<ExigRow[]>([])
const consultaRow = ref<ExigRow | null>(null)

const activeCols = computed<ColDef[]>(() =>
  subTab.value === 'gerais' ? COLS_GERAIS : COLS_MINERAIS
)

function getVal(row: ExigRow, key: string): number {
  if (key.startsWith('minerais.')) {
    const sub = key.slice(9) as keyof Minerais
    return row.minerais?.[sub] ?? 0
  }
  return (row as Record<string, unknown>)[key] as number ?? 0
}

function fmtVal(n: number, decimals: number) {
  if (n === undefined || n === null) return '—'
  return n.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

async function fetchTabela() {
  loading.value = true; error.value = null
  try {
    const params = new URLSearchParams({
      sistemaProducao: filterSistema.value,
      grupoGenetico: filterGrupo.value,
      classeSexual: filterSexo.value,
    })
    rows.value = await apiFetch<ExigRow[]>(`/exigencias-nutricionais?${params}`)
  } catch (e: unknown) {
    error.value = (e as Error).message
  } finally { loading.value = false }
}

async function fetchConsulta() {
  loading.value = true; error.value = null; consultaRow.value = null
  try {
    const params = new URLSearchParams({
      sistemaProducao: filterSistema.value,
      grupoGenetico: filterGrupo.value,
      classeSexual: filterSexo.value,
      pesoCorpKg: String(filterPeso.value),
      gmd: String(filterGmd.value),
    })
    consultaRow.value = await apiFetch<ExigRow | null>(`/exigencias-nutricionais/consulta?${params}`)
  } catch (e: unknown) {
    error.value = (e as Error).message
  } finally { loading.value = false }
}

async function fetchData() {
  if (activeTab.value === 'tabela') await fetchTabela()
  else await fetchConsulta()
}

watch([filterSistema, filterGrupo, filterSexo], fetchTabela, { immediate: true })
watch([filterPeso, filterGmd], () => { if (activeTab.value === 'consulta') fetchConsulta() })
watch(activeTab, fetchData)
</script>
