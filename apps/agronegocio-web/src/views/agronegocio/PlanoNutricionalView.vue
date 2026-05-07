<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'
import { Chart, registerables } from 'chart.js'

Chart.register(...registerables)

// ─── Types ───────────────────────────────────────────────────────────────────

interface Fazenda { _id: string; nome: string }
interface Lote    { _id: string; nome: string; fase: string; quantidadeAtual: number }
interface Formulacao { _id: string; nome: string; tipoRacao: string }

interface FasePlano {
  nome: string
  ordem: number
  dataInicio: string
  dataFim: string
  formulacaoId: string
  formulacaoNome: string
  numeroCabecasProjetado: number
  pesoMedioInicialKg?: number
}

interface SimulacaoInsumo {
  nomeItem: string
  tipoFonte: 'estoque' | 'silagem'
  totalKgNecessario: number
  disponivelAtual: number
  deficit: number
  acaoSugerida: 'ok' | 'criar_op' | 'comprar' | 'insuficiente_silagem'
}

interface Plano {
  _id: string
  nome: string
  descricao?: string
  status: 'rascunho' | 'simulado' | 'aprovado' | 'ativo' | 'concluido' | 'cancelado'
  lote?: { _id: string; nome: string; quantidadeAtual: number }
  fases: FasePlano[]
  simulacao?: {
    geradaEm: string
    custoTotalEstimado: number
    duracaoTotalDias: number
    viavelEstoque: boolean
    viavelSilagem: boolean
    insumos: SimulacaoInsumo[]
  }
  dataAtivacao?: string
  dataConclusao?: string
  createdAt: string
}

// ─── State ───────────────────────────────────────────────────────────────────

const route  = useRoute()
const router = useRouter()

const tab = ref<'lista' | 'editor' | 'simulacao'>('lista')

// Lista
const planos      = ref<Plano[]>([])
const planosTotal = ref(0)
const planosPage  = ref(1)
const planosLimit = ref(20)
const planosLoading = ref(false)
const statusFilter  = ref('')
const fazendaFilter = ref('')
const loteFilter    = ref('')

// Editor
const fazendas   = ref<Fazenda[]>([])
const lotes      = ref<Lote[]>([])
const formulacoes = ref<Formulacao[]>([])
const editingId  = ref<string | null>(null)
const saving     = ref(false)
const planoForm  = ref({
  fazenda: '', lote: '', nome: '', descricao: '',
  fases: [] as Array<{
    nome: string; ordem: number
    dataInicio: string; dataFim: string
    formulacaoId: string; numeroCabecasProjetado: number; pesoMedioInicialKg: number | null
  }>,
})

// Simulação
const planoDetalhe   = ref<Plano | null>(null)
const chartCanvas    = ref<HTMLCanvasElement | null>(null)
const chartInstance  = ref<Chart | null>(null)
const consumoData    = ref<any[]>([])
const agruparPor     = ref<'semana' | 'mes'>('mes')
const consumoLoading = ref(false)

// ─── Computed ────────────────────────────────────────────────────────────────

const planosTotalPages = computed(() => Math.ceil(planosTotal.value / planosLimit.value))

const STATUS_LABELS: Record<string, string> = {
  rascunho: 'Rascunho', simulado: 'Simulado', aprovado: 'Aprovado',
  ativo: 'Ativo', concluido: 'Concluído', cancelado: 'Cancelado',
}
const STATUS_COLORS: Record<string, string> = {
  rascunho: 'bg-gray-100 text-gray-600',
  simulado: 'bg-blue-100 text-blue-700',
  aprovado: 'bg-yellow-100 text-yellow-700',
  ativo:    'bg-green-100 text-green-700',
  concluido:'bg-teal-100 text-teal-700',
  cancelado:'bg-red-100 text-red-600',
}

function fmtDate(d?: string) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('pt-BR')
}
function fmtBRL(n?: number) {
  return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'
}
function fmtNum(n: number, dec = 1) {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec })
}

// ─── Lista ───────────────────────────────────────────────────────────────────

async function fetchPlanos() {
  planosLoading.value = true
  try {
    const q = new URLSearchParams({ page: String(planosPage.value), limit: String(planosLimit.value) })
    if (statusFilter.value)  q.set('status', statusFilter.value)
    if (fazendaFilter.value) q.set('fazendaId', fazendaFilter.value)
    if (loteFilter.value)    q.set('loteId', loteFilter.value)
    const res = await apiFetch<{ data: Plano[]; total: number }>(`/planos-nutricionais?${q}`)
    planos.value = res.data; planosTotal.value = res.total
  } finally { planosLoading.value = false }
}

watch([statusFilter, fazendaFilter, loteFilter], () => { planosPage.value = 1; fetchPlanos() }, { immediate: true })
watch(planosLimit, () => { planosPage.value = 1; fetchPlanos() })

async function abrirPlano(plano: Plano) {
  planoDetalhe.value = plano
  tab.value = 'simulacao'
  await fetchConsumo()
}

async function abrirEditor(plano?: Plano) {
  await fetchFazendas()
  if (plano) {
    editingId.value = plano._id
    planoForm.value = {
      fazenda: (plano.lote as any)?.fazenda ?? '',
      lote:    plano.lote?._id ?? '',
      nome:    plano.nome,
      descricao: plano.descricao ?? '',
      fases: plano.fases.map(f => ({
        nome: f.nome, ordem: f.ordem,
        dataInicio: f.dataInicio.slice(0, 10),
        dataFim:    f.dataFim.slice(0, 10),
        formulacaoId: f.formulacaoId,
        numeroCabecasProjetado: f.numeroCabecasProjetado,
        pesoMedioInicialKg: f.pesoMedioInicialKg ?? null,
      })),
    }
    if (planoForm.value.fazenda) await fetchLotes(planoForm.value.fazenda)
    if (planoForm.value.lote) await fetchFormulacoes()
  } else {
    editingId.value = null
    planoForm.value = { fazenda: '', lote: '', nome: '', descricao: '', fases: [] }
  }
  tab.value = 'editor'
}

// ─── Fazendas / Lotes / Formulações ──────────────────────────────────────────

const pesoMedioLoteCache = ref<number | null>(null)

async function fetchFazendas() {
  if (fazendas.value.length > 0) return
  fazendas.value = (await apiFetch<any>('/fazendas?limit=200')).data ?? []
}

async function fetchLotes(fazendaId: string) {
  if (!fazendaId) { lotes.value = []; return }
  const res = await apiFetch<any>(`/lotes?fazendaId=${fazendaId}&limit=200`)
  lotes.value = res.data ?? []
}

async function fetchFormulacoes() {
  if (!planoForm.value.fazenda) return
  const res = await apiFetch<any>(`/fabrica/formulacoes?fazendaId=${planoForm.value.fazenda}&limit=200`)
  formulacoes.value = res.data ?? []
}

async function fetchPesoMedioLote(loteId: string): Promise<number | null> {
  try {
    const res = await apiFetch<any>(`/animais-agro?loteId=${loteId}&limit=100`)
    const animals: any[] = res.data ?? []
    if (animals.length === 0) return null
    const pesos: number[] = []
    for (const animal of animals) {
      if (animal.pesagens && animal.pesagens.length > 0) {
        const sorted = [...animal.pesagens].sort((a: any, b: any) =>
          new Date(a.data).getTime() - new Date(b.data).getTime()
        )
        pesos.push(sorted[0].pesoKg)
      } else if (animal.pesoEntradaKg) {
        pesos.push(animal.pesoEntradaKg)
      }
    }
    if (pesos.length === 0) return null
    return Math.round(pesos.reduce((a, b) => a + b, 0) / pesos.length)
  } catch {
    return null
  }
}

watch(() => planoForm.value.fazenda, async (fId) => {
  planoForm.value.lote = ''
  lotes.value = []
  formulacoes.value = []
  pesoMedioLoteCache.value = null
  if (fId) { await fetchLotes(fId); await fetchFormulacoes() }
})

watch(() => planoForm.value.lote, async (loteId) => {
  pesoMedioLoteCache.value = null
  if (loteId) {
    const lote = lotes.value.find(l => l._id === loteId)
    planoForm.value.fases.forEach(f => {
      if (!f.numeroCabecasProjetado && lote) f.numeroCabecasProjetado = lote.quantidadeAtual
    })
    const peso = await fetchPesoMedioLote(loteId)
    pesoMedioLoteCache.value = peso
    if (peso !== null) {
      planoForm.value.fases.forEach(f => {
        if (!f.pesoMedioInicialKg) f.pesoMedioInicialKg = peso
      })
    }
  }
})

// ─── Fase builder ────────────────────────────────────────────────────────────

function addFase() {
  const last = planoForm.value.fases[planoForm.value.fases.length - 1]
  const newOrder = planoForm.value.fases.length + 1
  const lote = lotes.value.find(l => l._id === planoForm.value.lote)
  planoForm.value.fases.push({
    nome: `Fase ${newOrder}`,
    ordem: newOrder,
    dataInicio: last?.dataFim ?? new Date().toISOString().slice(0, 10),
    dataFim: '',
    formulacaoId: '',
    numeroCabecasProjetado: lote?.quantidadeAtual ?? 0,
    pesoMedioInicialKg: pesoMedioLoteCache.value,
  })
}

function removeFase(idx: number) {
  planoForm.value.fases.splice(idx, 1)
  planoForm.value.fases.forEach((f, i) => { f.ordem = i + 1 })
}

// ─── Save / Actions ──────────────────────────────────────────────────────────

async function savePlano() {
  saving.value = true
  try {
    const body = {
      fazenda:   planoForm.value.fazenda,
      lote:      planoForm.value.lote,
      nome:      planoForm.value.nome,
      descricao: planoForm.value.descricao || undefined,
      fases:     planoForm.value.fases.map(f => ({
        ...f,
        pesoMedioInicialKg: f.pesoMedioInicialKg ?? undefined,
      })),
    }
    if (editingId.value) {
      await apiFetch(`/planos-nutricionais/${editingId.value}`, { method: 'PATCH', body: JSON.stringify(body) })
    } else {
      await apiFetch('/planos-nutricionais', { method: 'POST', body: JSON.stringify(body) })
    }
    tab.value = 'lista'
    await fetchPlanos()
  } catch (e: any) { alert(e.message) }
  finally { saving.value = false }
}

async function simular(plano: Plano) {
  try {
    const updated = await apiFetch<Plano>(`/planos-nutricionais/${plano._id}/simular`, { method: 'POST' })
    planoDetalhe.value = updated
    tab.value = 'simulacao'
  } catch (e: any) { alert(e.message) }
}

async function aprovar(plano: Plano) {
  if (!confirm(`Aprovar o plano "${plano.nome}"?`)) return
  try {
    await apiFetch(`/planos-nutricionais/${plano._id}/aprovar`, { method: 'POST' })
    await fetchPlanos()
    if (planoDetalhe.value?._id === plano._id) {
      planoDetalhe.value = await apiFetch<Plano>(`/planos-nutricionais/${plano._id}`)
    }
  } catch (e: any) { alert(e.message) }
}

async function ativar(plano: Plano) {
  if (!confirm(`Ativar o plano "${plano.nome}"? Isso reservará insumos e bloqueará silagem.`)) return
  try {
    await apiFetch(`/planos-nutricionais/${plano._id}/ativar`, { method: 'POST' })
    await fetchPlanos()
    planoDetalhe.value = await apiFetch<Plano>(`/planos-nutricionais/${plano._id}`)
  } catch (e: any) { alert(e.message) }
}

async function cancelar(plano: Plano) {
  if (!confirm(`Cancelar o plano "${plano.nome}"? Reservas e bloqueios serão liberados.`)) return
  try {
    await apiFetch(`/planos-nutricionais/${plano._id}/cancelar`, { method: 'POST' })
    await fetchPlanos()
    if (planoDetalhe.value?._id === plano._id) tab.value = 'lista'
  } catch (e: any) { alert(e.message) }
}

// ─── Consumo chart ───────────────────────────────────────────────────────────

async function fetchConsumo() {
  if (!planoDetalhe.value) return
  consumoLoading.value = true
  try {
    const fases = planoDetalhe.value.fases
    if (!fases.length) return
    const dataInicio = fases.reduce((m, f) => f.dataInicio < m ? f.dataInicio : m, fases[0].dataInicio)
    const dataFim    = fases.reduce((m, f) => f.dataFim > m ? f.dataFim : m, fases[0].dataFim)
    const res = await apiFetch<any[]>(
      `/planos-nutricionais/${planoDetalhe.value._id}/consumo?dataInicio=${dataInicio}&dataFim=${dataFim}&agruparPor=${agruparPor.value}`
    )
    consumoData.value = res
    await nextTick()
    renderChart()
  } catch { /* ok */ }
  finally { consumoLoading.value = false }
}

watch(agruparPor, fetchConsumo)

function renderChart() {
  if (!chartCanvas.value || !consumoData.value.length) return
  chartInstance.value?.destroy()

  const periodos = [...new Set(consumoData.value.map((d: any) => d.periodo))].sort()
  const itens    = [...new Set(consumoData.value.map((d: any) => d.nomeItem))]
  const COLORS   = ['#16a34a','#2563eb','#d97706','#dc2626','#7c3aed','#0891b2','#db2777']

  const datasets = itens.map((item, i) => ({
    label: item as string,
    data: periodos.map(p => {
      const rec = consumoData.value.find((d: any) => d.periodo === p && d.nomeItem === item)
      return rec ? +rec.totalKg.toFixed(2) : 0
    }),
    backgroundColor: COLORS[i % COLORS.length] + '99',
    borderColor: COLORS[i % COLORS.length],
    borderWidth: 1,
  }))

  chartInstance.value = new Chart(chartCanvas.value, {
    type: 'bar',
    data: { labels: periodos, datasets },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'top' },
        title: { display: true, text: 'Consumo por Período (kg)' },
      },
      scales: {
        x: { stacked: true },
        y: { stacked: true, title: { display: true, text: 'kg' } },
      },
    },
  })
}

// ─── Init ─────────────────────────────────────────────────────────────────────

onMounted(async () => {
  const idParam = route.params.id as string | undefined
  if (idParam) {
    const plano = await apiFetch<Plano>(`/planos-nutricionais/${idParam}`)
    await abrirPlano(plano)
  }
})
</script>

<template>
  <div class="flex flex-col h-full">

    <!-- ─── Tabs ─── -->
    <div class="bg-white border-b border-gray-200 px-6 flex items-center gap-1 flex-shrink-0">
      <button v-for="t in [
        { key: 'lista',     label: 'Planos' },
        { key: 'editor',    label: editingId ? 'Editar Plano' : 'Novo Plano' },
        { key: 'simulacao', label: 'Simulação / Consumo' },
      ]" :key="t.key"
        @click="tab = t.key as any"
        :class="tab === t.key
          ? 'border-b-2 border-green-600 text-green-700 font-medium'
          : 'text-gray-500 hover:text-gray-700'"
        class="px-4 py-3 text-sm transition-colors">
        {{ t.label }}
      </button>
    </div>

    <!-- ═══════════════════════════════════════════════════════════════════════ -->
    <!-- TAB: LISTA -->
    <!-- ═══════════════════════════════════════════════════════════════════════ -->
    <div v-if="tab === 'lista'" class="flex-1 overflow-auto p-6">

      <!-- Filters + New -->
      <div class="flex flex-wrap gap-3 mb-4 items-center">
        <select v-model="statusFilter" class="input-field w-36">
          <option value="">Todos os status</option>
          <option v-for="(label, key) in STATUS_LABELS" :key="key" :value="key">{{ label }}</option>
        </select>
        <div class="flex-1" />
        <button @click="abrirEditor()" class="btn-primary text-sm">+ Novo Plano</button>
      </div>

      <!-- Table -->
      <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 border-b border-gray-200">
            <tr>
              <th class="px-4 py-3 text-left font-medium">Nome</th>
              <th class="px-4 py-3 text-left font-medium">Lote</th>
              <th class="px-4 py-3 text-left font-medium">Status</th>
              <th class="px-4 py-3 text-left font-medium">Fases</th>
              <th class="px-4 py-3 text-left font-medium">Período</th>
              <th class="px-4 py-3 text-left font-medium">Custo Est.</th>
              <th class="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-if="planosLoading">
              <td colspan="7" class="px-4 py-8 text-center text-gray-400">Carregando...</td>
            </tr>
            <tr v-for="p in planos" :key="p._id" v-else class="hover:bg-gray-50">
              <td class="px-4 py-3 font-medium">{{ p.nome }}</td>
              <td class="px-4 py-3 text-gray-600">{{ p.lote?.nome ?? '—' }}</td>
              <td class="px-4 py-3">
                <span :class="STATUS_COLORS[p.status]" class="px-2 py-0.5 rounded-full text-xs font-medium">
                  {{ STATUS_LABELS[p.status] }}
                </span>
              </td>
              <td class="px-4 py-3 text-center">{{ p.fases.length }}</td>
              <td class="px-4 py-3 text-gray-500 text-xs">
                <template v-if="p.fases.length">
                  {{ fmtDate(p.fases[0].dataInicio) }} →
                  {{ fmtDate(p.fases[p.fases.length - 1].dataFim) }}
                </template>
                <span v-else>—</span>
              </td>
              <td class="px-4 py-3 text-right">{{ fmtBRL(p.simulacao?.custoTotalEstimado) }}</td>
              <td class="px-4 py-3">
                <div class="flex items-center gap-2 justify-end">
                  <button @click="abrirPlano(p)" class="text-xs text-blue-600 hover:underline">Ver</button>
                  <button v-if="p.status === 'rascunho' || p.status === 'simulado'"
                    @click="abrirEditor(p)" class="text-xs text-gray-500 hover:underline">Editar</button>
                  <button v-if="p.status === 'rascunho' || p.status === 'simulado'"
                    @click="simular(p)" class="text-xs text-indigo-600 hover:underline">Simular</button>
                  <button v-if="p.status === 'simulado'"
                    @click="aprovar(p)" class="text-xs text-yellow-600 hover:underline">Aprovar</button>
                  <button v-if="p.status === 'aprovado'"
                    @click="ativar(p)" class="text-xs text-green-600 hover:underline font-medium">Ativar</button>
                  <button v-if="p.status === 'ativo' || p.status === 'aprovado'"
                    @click="cancelar(p)" class="text-xs text-red-500 hover:underline">Cancelar</button>
                </div>
              </td>
            </tr>
            <tr v-if="!planosLoading && planos.length === 0">
              <td colspan="7" class="px-4 py-8 text-center text-gray-400">Nenhum plano nutricional</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Pagination -->
      <div v-if="planosTotal > planosLimit" class="flex items-center justify-between mt-4 text-sm text-gray-600">
        <span>{{ planosTotal }} planos</span>
        <div class="flex items-center gap-1">
          <button @click="planosPage = 1; fetchPlanos()" :disabled="planosPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
          <button @click="planosPage--; fetchPlanos()" :disabled="planosPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
          <button @click="planosPage++; fetchPlanos()" :disabled="planosPage >= planosTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
          <button @click="planosPage = planosTotalPages; fetchPlanos()" :disabled="planosPage >= planosTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
        </div>
      </div>
    </div>

    <!-- ═══════════════════════════════════════════════════════════════════════ -->
    <!-- TAB: EDITOR -->
    <!-- ═══════════════════════════════════════════════════════════════════════ -->
    <div v-else-if="tab === 'editor'" class="flex-1 overflow-auto p-6">
      <div class="max-w-3xl space-y-5">

        <!-- Header -->
        <div class="flex items-center gap-3">
          <h2 class="text-lg font-semibold text-gray-800">
            {{ editingId ? 'Editar Plano' : 'Novo Plano Nutricional' }}
          </h2>
        </div>

        <!-- Basic info -->
        <div class="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wide">Identificação</p>
          <div class="grid grid-cols-2 gap-3">
            <div class="col-span-2">
              <label class="text-xs text-gray-500 mb-1 block">Nome do plano</label>
              <input v-model="planoForm.nome" class="input-field w-full" placeholder="Ex: Confinamento Verão 2026" />
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Fazenda</label>
              <select v-model="planoForm.fazenda" class="input-field w-full">
                <option value="">— Selecione —</option>
                <option v-for="f in fazendas" :key="f._id" :value="f._id">{{ f.nome }}</option>
              </select>
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Lote</label>
              <select v-model="planoForm.lote" class="input-field w-full" :disabled="!planoForm.fazenda">
                <option value="">— Selecione —</option>
                <option v-for="l in lotes" :key="l._id" :value="l._id">
                  {{ l.nome }} ({{ l.quantidadeAtual }} cab.)
                </option>
              </select>
            </div>
            <div class="col-span-2">
              <label class="text-xs text-gray-500 mb-1 block">Descrição (opcional)</label>
              <textarea v-model="planoForm.descricao" class="input-field w-full" rows="2" />
            </div>
          </div>
        </div>

        <!-- Fases -->
        <div class="bg-white rounded-xl border border-gray-200 p-4">
          <div class="flex items-center justify-between mb-3">
            <p class="text-xs font-semibold text-gray-500 uppercase tracking-wide">Fases do Plano</p>
            <button @click="addFase" type="button" class="text-xs text-blue-600 hover:underline"
              :disabled="!planoForm.lote">+ Adicionar Fase</button>
          </div>

          <div v-if="planoForm.fases.length === 0" class="text-sm text-gray-400 py-4 text-center">
            Nenhuma fase — clique em "+ Adicionar Fase"
          </div>

          <div v-for="(fase, idx) in planoForm.fases" :key="idx"
            class="border border-gray-200 rounded-lg p-3 mb-3 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-gray-600">Fase {{ fase.ordem }}</span>
              <button @click="removeFase(idx)" class="text-red-400 hover:text-red-600 text-sm">✕</button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div class="col-span-2">
                <input v-model="fase.nome" class="input-field w-full text-sm" placeholder="Nome da fase (ex: Recria)" />
              </div>
              <div>
                <label class="text-xs text-gray-400 mb-0.5 block">Data início</label>
                <input v-model="fase.dataInicio" type="date" class="input-field w-full text-sm" />
              </div>
              <div>
                <label class="text-xs text-gray-400 mb-0.5 block">Data fim</label>
                <input v-model="fase.dataFim" type="date" class="input-field w-full text-sm" />
              </div>
              <div class="col-span-2">
                <label class="text-xs text-gray-400 mb-0.5 block">Formulação</label>
                <select v-model="fase.formulacaoId" class="input-field w-full text-sm">
                  <option value="">— Selecione —</option>
                  <option v-for="f in formulacoes" :key="f._id" :value="f._id">
                    {{ f.nome }} ({{ f.tipoRacao }})
                  </option>
                </select>
              </div>
              <div>
                <label class="text-xs text-gray-400 mb-0.5 block">Nº cabeças (projetado)</label>
                <input v-model.number="fase.numeroCabecasProjetado" type="number" min="1" class="input-field w-full text-sm" />
              </div>
              <div>
                <label class="text-xs text-gray-400 mb-0.5 block">Peso médio inicial (kg)</label>
                <input v-model.number="fase.pesoMedioInicialKg" type="number" min="0" step="0.1"
                  placeholder="Opcional" class="input-field w-full text-sm" />
              </div>
            </div>
          </div>
        </div>

        <!-- Actions -->
        <div class="flex gap-3">
          <button @click="savePlano" :disabled="saving"
            class="btn-primary text-sm disabled:opacity-50">
            {{ saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Criar Plano' }}
          </button>
          <button @click="tab = 'lista'" class="btn-secondary text-sm">Cancelar</button>
        </div>
      </div>
    </div>

    <!-- ═══════════════════════════════════════════════════════════════════════ -->
    <!-- TAB: SIMULAÇÃO / CONSUMO -->
    <!-- ═══════════════════════════════════════════════════════════════════════ -->
    <div v-else-if="tab === 'simulacao'" class="flex-1 overflow-auto p-6">

      <div v-if="!planoDetalhe" class="text-gray-400 text-sm">Selecione um plano na lista para ver a simulação.</div>

      <div v-else class="space-y-5 max-w-4xl">

        <!-- Header card -->
        <div class="bg-white rounded-xl border border-gray-200 p-4">
          <div class="flex items-start justify-between">
            <div>
              <h2 class="text-lg font-semibold text-gray-800">{{ planoDetalhe.nome }}</h2>
              <p class="text-sm text-gray-500 mt-0.5">Lote: {{ planoDetalhe.lote?.nome }}</p>
            </div>
            <span :class="STATUS_COLORS[planoDetalhe.status]"
              class="px-3 py-1 rounded-full text-xs font-semibold mt-1">
              {{ STATUS_LABELS[planoDetalhe.status] }}
            </span>
          </div>

          <!-- Phase timeline -->
          <div v-if="planoDetalhe.fases.length" class="mt-3 flex gap-2 flex-wrap">
            <div v-for="fase in planoDetalhe.fases" :key="fase.ordem"
              class="bg-green-50 border border-green-200 rounded px-2 py-1 text-xs text-green-700">
              <span class="font-medium">{{ fase.nome }}</span>
              {{ fmtDate(fase.dataInicio) }} → {{ fmtDate(fase.dataFim) }} |
              {{ fase.numeroCabecasProjetado }} cab | {{ fase.formulacaoNome }}
            </div>
          </div>

          <!-- Action buttons -->
          <div class="mt-3 flex gap-2">
            <button v-if="planoDetalhe.status === 'rascunho' || planoDetalhe.status === 'simulado'"
              @click="simular(planoDetalhe)" class="btn-secondary text-xs">Simular</button>
            <button v-if="planoDetalhe.status === 'simulado'"
              @click="aprovar(planoDetalhe)" class="btn-secondary text-xs">Aprovar</button>
            <button v-if="planoDetalhe.status === 'aprovado'"
              @click="ativar(planoDetalhe)" class="btn-primary text-xs">Ativar Plano</button>
            <button v-if="planoDetalhe.status === 'ativo' || planoDetalhe.status === 'aprovado'"
              @click="cancelar(planoDetalhe)" class="text-xs text-red-500 hover:underline ml-2">Cancelar</button>
          </div>
        </div>

        <!-- Simulation results -->
        <div v-if="planoDetalhe.simulacao" class="bg-white rounded-xl border border-gray-200 p-4">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
            Resultado da Simulação
            <span class="ml-2 text-gray-400 normal-case font-normal">
              gerado em {{ fmtDate(planoDetalhe.simulacao.geradaEm) }}
            </span>
          </p>

          <!-- KPI row -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div class="bg-gray-50 rounded-lg p-3 text-center">
              <p class="text-xs text-gray-500 mb-1">Custo Estimado</p>
              <p class="text-base font-semibold text-gray-800">{{ fmtBRL(planoDetalhe.simulacao.custoTotalEstimado) }}</p>
            </div>
            <div class="bg-gray-50 rounded-lg p-3 text-center">
              <p class="text-xs text-gray-500 mb-1">Duração</p>
              <p class="text-base font-semibold text-gray-800">{{ planoDetalhe.simulacao.duracaoTotalDias }} dias</p>
            </div>
            <div :class="planoDetalhe.simulacao.viavelEstoque ? 'bg-green-50' : 'bg-red-50'"
              class="rounded-lg p-3 text-center">
              <p class="text-xs text-gray-500 mb-1">Estoque</p>
              <p class="text-sm font-semibold" :class="planoDetalhe.simulacao.viavelEstoque ? 'text-green-700' : 'text-red-600'">
                {{ planoDetalhe.simulacao.viavelEstoque ? 'Viável' : 'Insuficiente' }}
              </p>
            </div>
            <div :class="planoDetalhe.simulacao.viavelSilagem ? 'bg-green-50' : 'bg-red-50'"
              class="rounded-lg p-3 text-center">
              <p class="text-xs text-gray-500 mb-1">Silagem</p>
              <p class="text-sm font-semibold" :class="planoDetalhe.simulacao.viavelSilagem ? 'text-green-700' : 'text-red-600'">
                {{ planoDetalhe.simulacao.viavelSilagem ? 'Viável' : 'Insuficiente' }}
              </p>
            </div>
          </div>

          <!-- Insumos table -->
          <table class="w-full text-sm">
            <thead class="bg-gray-50 border-b border-gray-200">
              <tr>
                <th class="px-3 py-2 text-left font-medium">Insumo</th>
                <th class="px-3 py-2 text-left font-medium">Fonte</th>
                <th class="px-3 py-2 text-right font-medium">Necessário</th>
                <th class="px-3 py-2 text-right font-medium">Disponível</th>
                <th class="px-3 py-2 text-right font-medium">Déficit</th>
                <th class="px-3 py-2 text-center font-medium">Ação</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="ins in planoDetalhe.simulacao.insumos" :key="ins.nomeItem"
                :class="ins.deficit > 0 ? 'bg-red-50' : ''">
                <td class="px-3 py-2 font-medium">{{ ins.nomeItem }}</td>
                <td class="px-3 py-2 text-gray-500 text-xs">{{ ins.tipoFonte }}</td>
                <td class="px-3 py-2 text-right">{{ fmtNum(ins.totalKgNecessario) }} kg</td>
                <td class="px-3 py-2 text-right">{{ fmtNum(ins.disponivelAtual) }} kg</td>
                <td class="px-3 py-2 text-right" :class="ins.deficit > 0 ? 'text-red-600 font-semibold' : 'text-gray-400'">
                  {{ ins.deficit > 0 ? fmtNum(ins.deficit) + ' kg' : '—' }}
                </td>
                <td class="px-3 py-2 text-center">
                  <span v-if="ins.acaoSugerida === 'ok'"
                    class="px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs">OK</span>
                  <span v-else-if="ins.acaoSugerida === 'criar_op'"
                    class="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs">Criar OP</span>
                  <span v-else-if="ins.acaoSugerida === 'comprar'"
                    class="px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 text-xs">Comprar</span>
                  <span v-else
                    class="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-xs">Silagem insuf.</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Consumption chart (only for active/concluded plans) -->
        <div v-if="planoDetalhe.status === 'ativo' || planoDetalhe.status === 'concluido'"
          class="bg-white rounded-xl border border-gray-200 p-4">
          <div class="flex items-center justify-between mb-3">
            <p class="text-xs font-semibold text-gray-500 uppercase tracking-wide">Consumo Real</p>
            <select v-model="agruparPor" class="input-field text-xs w-28">
              <option value="mes">Por mês</option>
              <option value="semana">Por semana</option>
            </select>
          </div>
          <div v-if="consumoLoading" class="text-center text-gray-400 py-8 text-sm">Carregando...</div>
          <div v-else-if="consumoData.length === 0" class="text-center text-gray-400 py-8 text-sm">
            Sem dados de consumo ainda
          </div>
          <canvas v-else ref="chartCanvas" class="max-h-72" />
        </div>

      </div>
    </div>

  </div>
</template>
