<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { apiFetch } from '../../lib/api'

const activeTab = ref<'formulacoes' | 'ordens' | 'planejamento'>('formulacoes')
const loading = ref(false)

// ── Fazendas ──────────────────────────────────────────────────────────────────
interface Fazenda { _id: string; nome: string }
const fazendas = ref<Fazenda[]>([])
const selectedFazendaId = ref('')

async function fetchFazendas() {
  const res = await apiFetch<{ data: Fazenda[] }>('/fazendas?limit=100')
  fazendas.value = res.data
  if (res.data.length > 0 && !selectedFazendaId.value) {
    selectedFazendaId.value = res.data[0]._id
  }
}

// ── Estoque itens (for formulação) ────────────────────────────────────────────
interface EstoqueItem { _id: string; nome: string; unidade: string; custoMedioUnitario: number; custoEstimado?: number; quantidadeAtual: number }
const estoqueItens = ref<EstoqueItem[]>([])

function isSemCusto(estoqueItemId: string): boolean {
  const item = estoqueItens.value.find(x => x._id === estoqueItemId)
  if (!item) return false
  return item.custoMedioUnitario === 0 && (item.custoEstimado == null || item.custoEstimado === 0)
}

async function fetchEstoqueItens() {
  if (!selectedFazendaId.value) return
  const res = await apiFetch<{ data: EstoqueItem[] }>(`/estoque-agro?fazendaId=${selectedFazendaId.value}&limit=500`)
  estoqueItens.value = res.data
}

// ── Formulações ───────────────────────────────────────────────────────────────
interface Formulacao {
  _id: string; nome: string; tipoRacao: string
  ingredientes: Array<{ nomeItem: string; percentual: number; quantidadePor100kg: number }>
  custoEstimadoPorTon?: number; nivelFornecimentoPV?: number; ativo: boolean
  ingredientes: Array<{ estoqueItemId: string; nomeItem: string; percentual: number; quantidadePor100kg: number }>
}
const formulacoes = ref<Formulacao[]>([])
const showFormulacaoModal = ref(false)
const editingFormulacaoId = ref<string | null>(null)
const formulacaoForm = ref({
  nome: '', tipoRacao: 'concentrado',
  nivelFornecimentoPV: 0,
  ingredientes: [] as Array<{ estoqueItemId: string; percentual: number; quantidadePor100kg: number }>,
})

const TIPO_RACAO_LABELS: Record<string, string> = {
  volumoso: 'Volumoso', concentrado: 'Concentrado', nucleo: 'Núcleo', mistura_total: 'Mistura Total', proteinado: 'Proteinado', insumo_processado: 'Insumo Processado'
}

async function fetchFormulacoes() {
  if (!selectedFazendaId.value) return
  formulacoes.value = await apiFetch<Formulacao[]>(`/fabrica/formulacoes?fazendaId=${selectedFazendaId.value}`)
}

function addIngrediente() {
  formulacaoForm.value.ingredientes.push({ estoqueItemId: '', percentual: 0, quantidadePor100kg: 0 })
}

function removeIngrediente(i: number) {
  formulacaoForm.value.ingredientes.splice(i, 1)
}

const totalPercentual = computed(() =>
  formulacaoForm.value.ingredientes.reduce((s, i) => s + (i.percentual || 0), 0)
)

function duplicarFormulacao(f: Formulacao) {
  editingFormulacaoId.value = null
  formulacaoForm.value = {
    nome: `Cópia de ${f.nome}`,
    tipoRacao: f.tipoRacao,
    nivelFornecimentoPV: f.nivelFornecimentoPV ?? 0,
    ingredientes: f.ingredientes.map(i => ({
      estoqueItemId: i.estoqueItemId,
      percentual: i.percentual,
      quantidadePor100kg: i.quantidadePor100kg,
    })),
  }
  showFormulacaoModal.value = true
}

function abrirEditarFormulacao(f: Formulacao) {
  editingFormulacaoId.value = f._id
  formulacaoForm.value = {
    nome: f.nome,
    tipoRacao: f.tipoRacao,
    nivelFornecimentoPV: f.nivelFornecimentoPV ?? 0,
    ingredientes: f.ingredientes.map(i => ({
      estoqueItemId: i.estoqueItemId,
      percentual: i.percentual,
      quantidadePor100kg: i.quantidadePor100kg,
    })),
  }
  showFormulacaoModal.value = true
}

function fecharFormulacaoModal() {
  showFormulacaoModal.value = false
  editingFormulacaoId.value = null
  formulacaoForm.value = { nome: '', tipoRacao: 'concentrado', nivelFornecimentoPV: 0, ingredientes: [] }
}

async function submitFormulacao() {
  try {
    const ingredientes = formulacaoForm.value.ingredientes.map(i => ({
      ...i,
      quantidadePor100kg: i.percentual,
    }))
    if (editingFormulacaoId.value) {
      await apiFetch(`/fabrica/formulacoes/${editingFormulacaoId.value}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...formulacaoForm.value, ingredientes }),
      })
    } else {
      await apiFetch('/fabrica/formulacoes', {
        method: 'POST',
        body: JSON.stringify({ ...formulacaoForm.value, fazenda: selectedFazendaId.value, ingredientes }),
      })
    }
    fecharFormulacaoModal()
    await fetchFormulacoes()
  } catch (e: any) { alert(e.message) }
}

async function toggleFormulacaoAtivo(f: Formulacao) {
  try {
    await apiFetch(`/fabrica/formulacoes/${f._id}`, {
      method: 'PATCH',
      body: JSON.stringify({ ativo: !f.ativo }),
    })
    await fetchFormulacoes()
  } catch (e: any) { alert(e.message) }
}

// ── Ordens de Produção ────────────────────────────────────────────────────────
interface OrdemProducao {
  _id: string; numero: string; formulacaoNome: string; statusAtual: string
  quantidadePlanejadaKg: number; quantidadeProduzidaKg?: number
  custoTotalMateriaPrima?: number; custoPorKg?: number
  dataPrevisaoProducao?: string; dataConclusao?: string
}
const ordens = ref<OrdemProducao[]>([])
const ordensTotal = ref(0)
const ordensPage = ref(1)
const ordensLimit = ref(20)
const ordensLoading = ref(false)
const ordensStatusFilter = ref('')
const ordensSortBy = ref('dataPrevisaoProducao')
const ordensSortOrder = ref<'asc'|'desc'>('desc')
const showOrdemModal = ref(false)

const ordensTotalPages   = computed(() => Math.ceil(ordensTotal.value / ordensLimit.value))
const ordensVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, ordensPage.value - 2); i <= Math.min(ordensTotalPages.value, ordensPage.value + 2); i++) pages.push(i)
  return pages
})
function goOrdensPage(n: number) { ordensPage.value = n; fetchOrdens() }
function setOrdensSort(f: string) {
  if (ordensSortBy.value === f) ordensSortOrder.value = ordensSortOrder.value === 'asc' ? 'desc' : 'asc'
  else { ordensSortBy.value = f; ordensSortOrder.value = 'asc' }
  ordensPage.value = 1; fetchOrdens()
}
function ordensSortIcon(f: string) { return ordensSortBy.value === f ? (ordensSortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function clearOrdensFilters() { ordensStatusFilter.value = ''; ordensPage.value = 1; fetchOrdens() }
watch(ordensLimit, () => { ordensPage.value = 1; fetchOrdens() })
const ordemForm = ref({ formulacaoId: '', quantidadePlanejadaKg: 0, dataPrevisaoProducao: '', observacoes: '' })
const showConcluirModal = ref(false)
const concluirOrdemId = ref('')
const quantidadeProduzidaKg = ref(0)

const STATUS_OP_LABELS: Record<string, string> = {
  rascunho: 'Rascunho', confirmada: 'Confirmada', em_producao: 'Em Produção',
  concluida: 'Concluída', cancelada: 'Cancelada'
}
const STATUS_OP_COLORS: Record<string, string> = {
  rascunho: 'bg-gray-100 text-gray-600',
  confirmada: 'bg-blue-100 text-blue-700',
  em_producao: 'bg-yellow-100 text-yellow-700',
  concluida: 'bg-green-100 text-green-700',
  cancelada: 'bg-red-100 text-red-600',
}

async function fetchOrdens() {
  if (!selectedFazendaId.value) return
  ordensLoading.value = true
  const q = new URLSearchParams({ fazendaId: selectedFazendaId.value, page: String(ordensPage.value), limit: String(ordensLimit.value), sortBy: ordensSortBy.value, sortOrder: ordensSortOrder.value })
  if (ordensStatusFilter.value) q.set('statusAtual', ordensStatusFilter.value)
  const res = await apiFetch<{ data: OrdemProducao[]; total: number }>(`/fabrica/ordens?${q}`)
  ordens.value = res.data; ordensTotal.value = res.total
  ordensLoading.value = false
}

watch(ordensStatusFilter, () => { ordensPage.value = 1; fetchOrdens() })

async function submitOrdem() {
  try {
    await apiFetch('/fabrica/ordens', {
      method: 'POST',
      body: JSON.stringify({ ...ordemForm.value, fazenda: selectedFazendaId.value }),
    })
    showOrdemModal.value = false
    ordemForm.value = { formulacaoId: '', quantidadePlanejadaKg: 0, dataPrevisaoProducao: '', observacoes: '' }
    await fetchOrdens()
  } catch (e: any) { alert(e.message) }
}

async function confirmarOP(opId: string) {
  try {
    await apiFetch(`/fabrica/ordens/${opId}/confirmar`, { method: 'POST' })
    await fetchOrdens()
  } catch (e: any) { alert(e.message) }
}

async function iniciarOP(opId: string) {
  try {
    await apiFetch(`/fabrica/ordens/${opId}/iniciar`, { method: 'POST' })
    await fetchOrdens()
  } catch (e: any) { alert(e.message) }
}

async function concluirOP() {
  try {
    await apiFetch(`/fabrica/ordens/${concluirOrdemId.value}/concluir`, {
      method: 'POST',
      body: JSON.stringify({ quantidadeProduzidaKg: quantidadeProduzidaKg.value }),
    })
    showConcluirModal.value = false
    await fetchOrdens()
  } catch (e: any) { alert(e.message) }
}

async function cancelarOP(opId: string) {
  if (!confirm('Cancelar esta ordem de produção?')) return
  try {
    await apiFetch(`/fabrica/ordens/${opId}/cancelar`, { method: 'POST' })
    await fetchOrdens()
  } catch (e: any) { alert(e.message) }
}

// ── Planejamento (necessidade de estoque) ─────────────────────────────────────
const planFormulacaoId = ref('')
const planQuantidadeKg = ref(0)
const planResult = ref<Array<{ nomeItem: string; necessario: number; disponivel: number; suficiente: boolean; faltante: number }> | null>(null)

async function calcularNecessidade() {
  if (!planFormulacaoId.value || planQuantidadeKg.value <= 0) return
  planResult.value = await apiFetch<any[]>(
    `/fabrica/formulacoes/${planFormulacaoId.value}/necessidade?quantidadeKg=${planQuantidadeKg.value}`
  )
}

// ── Init ──────────────────────────────────────────────────────────────────────
watch(selectedFazendaId, () => {
  fetchFormulacoes(); fetchOrdens(); fetchEstoqueItens()
})

watch(activeTab, (tab) => {
  if (tab === 'formulacoes') { fetchFormulacoes(); fetchEstoqueItens() }
  if (tab === 'ordens') fetchOrdens()
  if (tab === 'planejamento') fetchFormulacoes()
})

onMounted(async () => {
  await fetchFazendas()
  if (selectedFazendaId.value) {
    fetchFormulacoes(); fetchOrdens(); fetchEstoqueItens()
  }
})

function fmtDate(d?: string) { return d ? new Date(d).toLocaleDateString('pt-BR') : '—' }
function fmtNum(n?: number, dec = 1) { return n != null ? n.toLocaleString('pt-BR', { maximumFractionDigits: dec }) : '—' }
function fmtBRL(n?: number) { return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }
function getItemName(id: string) { return estoqueItens.value.find(x => x._id === id)?.nome ?? id }
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-900">Fábrica de Ração</h1>
      <select v-model="selectedFazendaId" class="text-sm border rounded px-3 py-2">
        <option v-for="f in fazendas" :key="f._id" :value="f._id">{{ f.nome }}</option>
      </select>
    </div>

    <!-- Tabs -->
    <div class="flex gap-1 mb-6 border-b border-gray-200">
      <button v-for="tab in [{ key: 'formulacoes', label: 'Formulações' }, { key: 'ordens', label: 'Ordens de Produção' }, { key: 'planejamento', label: 'Planejamento' }]"
        :key="tab.key" @click="activeTab = tab.key as any"
        :class="['px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
          activeTab === tab.key ? 'border-green-600 text-green-700' : 'border-transparent text-gray-500 hover:text-gray-700']">
        {{ tab.label }}
      </button>
    </div>

    <!-- ─── FORMULAÇÕES ────────────────────────────────────────────────────── -->
    <div v-if="activeTab === 'formulacoes'">
      <div class="flex justify-end mb-4">
        <button @click="showFormulacaoModal = true" class="btn-primary">+ Nova Formulação</button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div v-for="f in formulacoes" :key="f._id"
          :class="['bg-white rounded-xl border p-5', f.ativo ? 'border-gray-200' : 'border-gray-100 opacity-60']">
          <div class="flex items-start justify-between mb-2">
            <div>
              <h3 class="font-semibold text-gray-900">{{ f.nome }}</h3>
              <p class="text-sm text-gray-500">{{ TIPO_RACAO_LABELS[f.tipoRacao] ?? f.tipoRacao }}</p>
            </div>
            <div class="flex gap-2">
              <button @click="abrirEditarFormulacao(f)" class="text-xs text-blue-500 hover:text-blue-700">Editar</button>
              <button @click="duplicarFormulacao(f)" class="text-xs text-gray-400 hover:text-gray-600">Duplicar</button>
              <button @click="toggleFormulacaoAtivo(f)" class="text-xs text-gray-400 hover:text-gray-600">
                {{ f.ativo ? 'Desativar' : 'Ativar' }}
              </button>
            </div>
          </div>
          <div class="mt-3 space-y-1">
            <div v-for="ing in f.ingredientes" :key="ing.nomeItem" class="flex justify-between text-sm text-gray-600">
              <span :class="isSemCusto(ing.estoqueItemId) ? 'underline decoration-dotted decoration-orange-400 cursor-help' : ''"
                :title="isSemCusto(ing.estoqueItemId) ? 'Sem custo calculado ou estimado' : undefined">{{ ing.nomeItem }}</span>
              <span class="text-gray-400">{{ fmtNum(ing.percentual) }}% · {{ fmtNum(ing.quantidadePor100kg) }} kg/100kg</span>
            </div>
          </div>
          <div class="mt-3 flex gap-4 text-sm">
            <div v-if="f.ingredientes?.length" class="text-gray-600">
              <span class="text-xs text-gray-400 block">Custo/100kg</span>
              {{ f.custoEstimadoPorTon ? fmtBRL(f.custoEstimadoPorTon / 10) : '—' }}
            </div>
            <div v-if="f.nivelFornecimentoPV" class="text-gray-600">
              <span class="text-xs text-gray-400 block">Nível PV</span>
              {{ f.nivelFornecimentoPV }}%
            </div>
          </div>
        </div>
        <div v-if="formulacoes.length === 0" class="col-span-2 text-center py-12 text-gray-400">Nenhuma formulação cadastrada</div>
      </div>
    </div>

    <!-- ─── ORDENS ─────────────────────────────────────────────────────────── -->
    <div v-if="activeTab === 'ordens'">
      <div class="flex items-center justify-between mb-4">
        <select v-model="ordensStatusFilter" class="text-sm border rounded px-3 py-1.5">
          <option value="">Todos os status</option>
          <option v-for="(label, key) in STATUS_OP_LABELS" :key="key" :value="key">{{ label }}</option>
        </select>
        <button @click="showOrdemModal = true" class="btn-primary">+ Nova Ordem</button>
      </div>
      <div class="flex justify-end mb-1">
        <button @click="clearOrdensFilters" class="text-xs text-gray-400 hover:text-gray-600">Limpar filtros</button>
      </div>

      <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 border-b text-xs text-gray-500">
            <tr>
              <th class="px-4 py-3 text-left font-medium">
                <button @click="setOrdensSort('numero')" class="flex items-center gap-1">Número {{ ordensSortIcon('numero') }}</button>
              </th>
              <th class="px-4 py-3 text-left font-medium">
                <button @click="setOrdensSort('formulacaoNome')" class="flex items-center gap-1">Formulação {{ ordensSortIcon('formulacaoNome') }}</button>
              </th>
              <th class="px-4 py-3 text-right font-medium">
                <button @click="setOrdensSort('quantidadePlanejadaKg')" class="flex items-center gap-1 ml-auto">Planejado {{ ordensSortIcon('quantidadePlanejadaKg') }}</button>
              </th>
              <th class="px-4 py-3 text-right font-medium">Produzido</th>
              <th class="px-4 py-3 text-right font-medium">
                <button @click="setOrdensSort('custoTotalMateriaPrima')" class="flex items-center gap-1 ml-auto">Custo Total {{ ordensSortIcon('custoTotalMateriaPrima') }}</button>
              </th>
              <th class="px-4 py-3 text-center font-medium">Status</th>
              <th class="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-if="ordensLoading"><td colspan="7" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
            <tr v-for="op in ordens" :key="op._id" v-else class="hover:bg-gray-50">
              <td class="px-4 py-3 font-mono font-medium text-sm">{{ op.numero }}</td>
              <td class="px-4 py-3">{{ op.formulacaoNome }}</td>
              <td class="px-4 py-3 text-right">{{ fmtNum(op.quantidadePlanejadaKg) }} kg</td>
              <td class="px-4 py-3 text-right">{{ op.quantidadeProduzidaKg ? fmtNum(op.quantidadeProduzidaKg) + ' kg' : '—' }}</td>
              <td class="px-4 py-3 text-right">{{ fmtBRL(op.custoTotalMateriaPrima) }}</td>
              <td class="px-4 py-3 text-center">
                <span :class="['px-2 py-0.5 rounded-full text-xs font-medium', STATUS_OP_COLORS[op.statusAtual] ?? 'bg-gray-100']">
                  {{ STATUS_OP_LABELS[op.statusAtual] ?? op.statusAtual }}
                </span>
              </td>
              <td class="px-4 py-3 text-right">
                <div class="flex gap-2 justify-end">
                  <button v-if="op.statusAtual === 'rascunho'" @click="confirmarOP(op._id)"
                    class="text-xs text-blue-600 hover:underline">Confirmar</button>
                  <button v-if="op.statusAtual === 'confirmada'" @click="iniciarOP(op._id)"
                    class="text-xs text-yellow-600 hover:underline">Iniciar</button>
                  <button v-if="op.statusAtual === 'confirmada' || op.statusAtual === 'em_producao'"
                    @click="() => { concluirOrdemId = op._id; quantidadeProduzidaKg = op.quantidadePlanejadaKg; showConcluirModal = true }"
                    class="text-xs text-green-600 hover:underline">Concluir</button>
                  <button v-if="['rascunho', 'confirmada'].includes(op.statusAtual)" @click="cancelarOP(op._id)"
                    class="text-xs text-red-500 hover:underline">Cancelar</button>
                </div>
              </td>
            </tr>
            <tr v-if="ordens.length === 0">
              <td colspan="7" class="px-4 py-8 text-center text-gray-400">Nenhuma ordem de produção</td>
            </tr>
          </tbody>
        </table>
        <div class="px-4 py-3 border-t flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
          <div class="flex items-center gap-3">
            <span>{{ ordensTotal }} ordem(ns)</span>
            <select v-model.number="ordensLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
              <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
            </select>
          </div>
          <div class="flex items-center gap-1">
            <button @click="goOrdensPage(1)" :disabled="ordensPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
            <button @click="goOrdensPage(ordensPage - 1)" :disabled="ordensPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
            <button v-for="p in ordensVisiblePages" :key="p" @click="goOrdensPage(p)"
              :class="p === ordensPage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
              class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
            <button @click="goOrdensPage(ordensPage + 1)" :disabled="ordensPage >= ordensTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
            <button @click="goOrdensPage(ordensTotalPages)" :disabled="ordensPage >= ordensTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
          </div>
        </div>
      </div>
    </div>

    <!-- ─── PLANEJAMENTO ───────────────────────────────────────────────────── -->
    <div v-if="activeTab === 'planejamento'">
      <div class="bg-white rounded-xl border border-gray-200 p-6 max-w-lg">
        <h2 class="text-lg font-semibold text-gray-900 mb-4">Verificar Disponibilidade de Insumos</h2>
        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">Formulação</label>
            <select v-model="planFormulacaoId" class="input-field w-full">
              <option value="">Selecionar formulação...</option>
              <option v-for="f in formulacoes.filter(x => x.ativo)" :key="f._id" :value="f._id">{{ f.nome }}</option>
            </select>
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">Quantidade desejada (kg)</label>
            <input v-model.number="planQuantidadeKg" type="number" min="1" class="input-field w-full" />
          </div>
          <button @click="calcularNecessidade" class="btn-primary w-full">Verificar Estoque</button>
        </div>
        <div v-if="planResult" class="mt-6">
          <h3 class="font-semibold text-gray-900 mb-3">Insumos necessários</h3>
          <div class="space-y-2">
            <div v-for="item in planResult" :key="item.nomeItem"
              :class="['flex items-center justify-between p-3 rounded-lg border',
                item.suficiente ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50']">
              <div>
                <p class="font-medium text-sm text-gray-900">{{ item.nomeItem }}</p>
                <p class="text-xs text-gray-500">Necessário: {{ fmtNum(item.necessario, 3) }} · Disponível: {{ fmtNum(item.disponivel, 3) }}</p>
              </div>
              <div class="text-right">
                <span v-if="item.suficiente" class="text-xs text-green-600 font-medium">OK</span>
                <span v-else class="text-xs text-red-600 font-medium">Falta {{ fmtNum(item.faltante, 3) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ── Modal Nova Formulação ─────────────────────────────────────────── -->
    <div v-if="showFormulacaoModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <h2 class="text-lg font-semibold mb-4">{{ editingFormulacaoId ? 'Editar Formulação' : 'Nova Formulação' }}</h2>
        <div class="space-y-3">
          <input v-model="formulacaoForm.nome" placeholder="Nome da formulação" class="input-field w-full" />
          <select v-model="formulacaoForm.tipoRacao" class="input-field w-full">
            <option v-for="(label, key) in TIPO_RACAO_LABELS" :key="key" :value="key">{{ label }}</option>
          </select>
          <div>
            <label class="text-xs text-gray-500">Nível de fornecimento (% PV)</label>
            <input v-model.number="formulacaoForm.nivelFornecimentoPV" type="number" step="0.1" class="input-field w-full" />
          </div>

          <div class="border border-gray-200 rounded-lg p-3">
            <div class="flex justify-between items-center mb-2">
              <span class="text-sm font-medium">Ingredientes</span>
              <span :class="['text-xs font-medium', Math.abs(totalPercentual - 100) < 0.1 ? 'text-green-600' : 'text-orange-500']">
                Total: {{ totalPercentual.toFixed(1) }}%
              </span>
            </div>
            <div v-for="(ing, i) in formulacaoForm.ingredientes" :key="i" class="flex gap-2 mb-2 items-center">
              <select v-model="ing.estoqueItemId" class="input-field flex-1 text-xs">
                <option value="">Selecionar item...</option>
                <option v-for="it in estoqueItens" :key="it._id" :value="it._id">{{ it.nome }}</option>
              </select>
              <input v-model.number="ing.percentual" type="number" placeholder="%" step="0.1" class="input-field w-16 text-xs" />
              <input :value="(ing.percentual || 0).toFixed(2)" readonly tabindex="-1"
                title="kg por 100kg (= %)" class="input-field w-20 text-xs bg-gray-50 cursor-default text-gray-400" />
              <button @click="removeIngrediente(i)" class="text-red-400 hover:text-red-600 text-sm">×</button>
            </div>
            <button @click="addIngrediente" class="text-xs text-green-600 hover:underline">+ Adicionar ingrediente</button>
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="fecharFormulacaoModal" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitFormulacao" class="btn-primary flex-1">Salvar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Nova Ordem ──────────────────────────────────────────────── -->
    <div v-if="showOrdemModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-4">Nova Ordem de Produção</h2>
        <div class="space-y-3">
          <select v-model="ordemForm.formulacaoId" class="input-field w-full">
            <option value="">Selecionar formulação...</option>
            <option v-for="f in formulacoes.filter(x => x.ativo)" :key="f._id" :value="f._id">{{ f.nome }}</option>
          </select>
          <div>
            <label class="text-xs text-gray-500">Quantidade (kg)</label>
            <input v-model.number="ordemForm.quantidadePlanejadaKg" type="number" min="1" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500">Previsão de produção</label>
            <input v-model="ordemForm.dataPrevisaoProducao" type="date" class="input-field w-full" />
          </div>
          <textarea v-model="ordemForm.observacoes" placeholder="Observações" rows="2" class="input-field w-full" />
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showOrdemModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitOrdem" class="btn-primary flex-1">Salvar</button>
        </div>
      </div>
    </div>

    <!-- ── Modal Concluir Ordem ──────────────────────────────────────────── -->
    <div v-if="showConcluirModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-4">Concluir Ordem de Produção</h2>
        <div>
          <label class="text-sm font-medium text-gray-700 block mb-2">Quantidade produzida (kg)</label>
          <input v-model.number="quantidadeProduzidaKg" type="number" min="0" step="0.1" class="input-field w-full" />
          <p class="text-xs text-gray-400 mt-1">Pode diferir da quantidade planejada.</p>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showConcluirModal = false" class="btn-secondary flex-1">Cancelar</button>
          <button @click="concluirOP" class="btn-primary flex-1">Confirmar</button>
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
