<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'
import { useAuthStore } from '../../stores/auth'

const router = useRouter()
const auth = useAuthStore()

interface Despesa {
  _id: string
  usuarioResponsavel?: { nome: string }
  aprovadoPor?: { nome: string }
  statusAprovacao: 'pendente' | 'aprovado' | 'rejeitado'
  dataTransacao: string
  categoriaNome: string
  fornecedor: string
  valorTotal: number
  descricao: string
  formaPagamento: string
  observacaoRejeicao?: string
  estoqueProcessado: boolean
  itensEstoque?: unknown[]
}

interface Categoria { _id: string; nome: string }
interface ListResult { data: Despesa[]; total: number; totalValor: number; page: number; limit: number }

const despesas = ref<Despesa[]>([])
const total = ref(0)
const totalValor = ref(0)
const loading = ref(false)
const error = ref<string | null>(null)

// ─── Date helpers (UTC) ───────────────────────────────────────────────────────
function _today() { return new Date().toISOString().slice(0, 10) }
function _daysAgo(n: number) { return new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10) }
function _firstDayOfMonth() { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1)).toISOString().slice(0, 10) }
function _firstDayOfYear() { return new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1)).toISOString().slice(0, 10) }
function _monthBack(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const tY = m === 1 ? y - 1 : y
  const tM = m === 1 ? 12 : m - 1
  const maxDay = new Date(Date.UTC(tY, tM, 0)).getUTCDate()
  return new Date(Date.UTC(tY, tM - 1, Math.min(d, maxDay))).toISOString().slice(0, 10)
}
function goMonthBack() {
  filterFrom.value = _monthBack(filterFrom.value)
  const newTo = _monthBack(filterTo.value)
  const [y, m] = newTo.split('-').map(Number)
  filterTo.value = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

const DATE_PRESETS = [
  { label: 'Mês atual', start: _firstDayOfMonth, end: _today },
  { label: 'Ano atual', start: _firstDayOfYear,  end: _today },
  { label: '12 meses',  start: () => _daysAgo(365), end: _today },
  { label: '24 meses',  start: () => _daysAgo(730), end: _today },
]

const filterFrom = ref(_firstDayOfYear())
const filterTo   = ref(_today())
const activePreset = ref('Ano atual')

function applyPreset(p: typeof DATE_PRESETS[0]) {
  activePreset.value = p.label
  filterFrom.value = p.start()
  filterTo.value   = p.end()
}
watch([filterFrom, filterTo], () => {
  const matched = DATE_PRESETS.find(p => p.start() === filterFrom.value && p.end() === filterTo.value)
  activePreset.value = matched?.label ?? ''
})

const filterStatus = ref('')
const filterCategoria = ref('')
const filterFornecedor = ref('')
const categorias = ref<Categoria[]>([])

const sortBy = ref('dataTransacao')
const sortOrder = ref<'asc' | 'desc'>('desc')
const page = ref(1)
const limit = ref(20)
const totalPages = computed(() => Math.ceil(total.value / limit.value))
const visiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, page.value - 2); i <= Math.min(totalPages.value, page.value + 2); i++) pages.push(i)
  return pages
})

const STATUS_LABELS: Record<string, string> = { pendente: 'Pendente', aprovado: 'Aprovado', rejeitado: 'Rejeitado' }
const STATUS_CLASSES: Record<string, string> = {
  pendente: 'bg-yellow-100 text-yellow-700',
  aprovado: 'bg-green-100 text-green-700',
  rejeitado: 'bg-red-100 text-red-700',
}
const FORMA_LABELS: Record<string, string> = {
  pix: 'PIX', cartao_corporativo: 'Cartão Corp.', cartao_pessoal: 'Cartão Pess.', dinheiro: 'Dinheiro', outro: 'Outro',
}

function formatDate(d: string) { return new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) }
function formatCurrency(v: number) { return `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` }

async function fetchDespesas() {
  loading.value = true; error.value = null
  try {
    const params = new URLSearchParams({ page: String(page.value), limit: String(limit.value), sortBy: sortBy.value, sortOrder: sortOrder.value })
    if (filterStatus.value) params.set('statusAprovacao', filterStatus.value)
    if (filterCategoria.value) params.set('categoriaId', filterCategoria.value)
    if (filterFornecedor.value.trim()) params.set('descricao', filterFornecedor.value.trim())
    if (filterFrom.value) params.set('from', filterFrom.value)
    if (filterTo.value) params.set('to', filterTo.value)
    const res = await apiFetch<ListResult>(`/despesas?${params}`)
    despesas.value = res.data; total.value = res.total; totalValor.value = res.totalValor
  } catch (e: any) { error.value = e.message }
  finally { loading.value = false }
}

function clearFilters() {
  filterStatus.value = ''; filterCategoria.value = ''; filterFornecedor.value = ''
  applyPreset(DATE_PRESETS.find(p => p.label === 'Ano atual')!)
  page.value = 1; fetchDespesas()
}
watch([filterStatus, filterCategoria, filterFrom, filterTo], () => { page.value = 1; fetchDespesas() })
let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(filterFornecedor, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { page.value = 1; fetchDespesas() }, 400)
})
function setSort(field: string) {
  if (sortBy.value === field) sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
  else { sortBy.value = field; sortOrder.value = 'desc' }
  page.value = 1; fetchDespesas()
}
function sortIcon(f: string) { return sortBy.value === f ? (sortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function goPage(n: number) { page.value = n; fetchDespesas() }
watch(limit, () => { page.value = 1; fetchDespesas() })

// Approve/Reject
const showAprovarModal = ref(false)
const showRejeitarModal = ref(false)
const selectedId = ref<string | null>(null)
const motivoRejeicao = ref('')
const actionLoading = ref(false)
const actionError = ref<string | null>(null)

function openAprovar(id: string) { selectedId.value = id; actionError.value = null; showAprovarModal.value = true }
function openRejeitar(id: string) { selectedId.value = id; motivoRejeicao.value = ''; actionError.value = null; showRejeitarModal.value = true }

async function confirmarAprovar() {
  if (!selectedId.value) return
  actionLoading.value = true; actionError.value = null
  try {
    await apiFetch(`/despesas/${selectedId.value}/aprovar`, { method: 'POST' })
    showAprovarModal.value = false; fetchDespesas()
  } catch (e: any) { actionError.value = e.message }
  finally { actionLoading.value = false }
}

async function confirmarRejeitar() {
  if (!selectedId.value) return
  if (!motivoRejeicao.value.trim()) { actionError.value = 'Informe o motivo da rejeição.'; return }
  actionLoading.value = true; actionError.value = null
  try {
    await apiFetch(`/despesas/${selectedId.value}/rejeitar`, { method: 'POST', body: JSON.stringify({ observacao: motivoRejeicao.value }) })
    showRejeitarModal.value = false; fetchDespesas()
  } catch (e: any) { actionError.value = e.message }
  finally { actionLoading.value = false }
}

async function deleteDespesa(id: string) {
  if (!confirm('Excluir esta despesa?')) return
  try {
    await apiFetch(`/despesas/${id}`, { method: 'DELETE' })
    fetchDespesas()
  } catch (e: any) { error.value = e.message }
}

async function estornarEstoque(id: string) {
  if (!confirm('Estornar o vínculo com o estoque? As quantidades e custos médios dos itens serão revertidos para o estado anterior a este lançamento.')) return
  try {
    await apiFetch(`/despesas/${id}/estornar-estoque`, { method: 'POST' })
    fetchDespesas()
  } catch (e: any) { alert(e.message) }
}

const canApprove = computed(() => auth.user?.isAdmin || auth.user?.perfil === 'proprietario' || auth.user?.perfil === 'gestor')

// Bulk delete
const selectedIds = ref<Set<string>>(new Set())
const bulkDeleteLoading = ref(false)
const allSelected = computed(() =>
  despesas.value.length > 0 && despesas.value.every(d => selectedIds.value.has(d._id))
)
function toggleAll() {
  if (allSelected.value) despesas.value.forEach(d => selectedIds.value.delete(d._id))
  else despesas.value.forEach(d => selectedIds.value.add(d._id))
}
function toggleRow(id: string) {
  if (selectedIds.value.has(id)) selectedIds.value.delete(id)
  else selectedIds.value.add(id)
}
async function bulkDelete() {
  if (!selectedIds.value.size) return
  if (!confirm(`Excluir ${selectedIds.value.size} despesa(s) selecionada(s)?`)) return
  bulkDeleteLoading.value = true
  try {
    await Promise.all([...selectedIds.value].map(id => apiFetch(`/despesas/${id}`, { method: 'DELETE' })))
    selectedIds.value.clear()
    fetchDespesas()
  } catch (e: any) { error.value = e.message }
  finally { bulkDeleteLoading.value = false }
}

onMounted(async () => {
  fetchDespesas()
  try {
    const r = await apiFetch<any>('/despesas/categorias')
    categorias.value = Array.isArray(r) ? r : (r.data ?? r.items ?? [])
  } catch { /* ignore */ }
})
</script>

<template>
  <div class="p-6 max-w-6xl mx-auto space-y-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">Despesas — Agronegócio</h1>
        <p class="mt-1 text-sm text-gray-500">Gestão de despesas operacionais.</p>
      </div>
      <RouterLink to="/despesas/nova"
        class="px-4 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 flex items-center gap-2">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
        Nova Despesa
      </RouterLink>
    </div>

    <!-- Filters -->
    <div class="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
      <!-- Row 1: date presets + date inputs + total -->
      <div class="flex flex-wrap items-center gap-2">
        <button @click="goMonthBack"
          class="px-2.5 py-1 text-xs font-medium rounded border bg-white text-gray-600 border-gray-300 hover:bg-gray-50 transition-colors" title="Mês anterior">←</button>
        <button v-for="p in DATE_PRESETS" :key="p.label" @click="applyPreset(p)"
          :class="activePreset === p.label ? 'bg-green-600 text-white border-green-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'"
          class="px-2.5 py-1 text-xs font-medium rounded border transition-colors">{{ p.label }}</button>
        <div class="flex items-center gap-1.5 ml-2">
          <input v-model="filterFrom" type="date"
            class="px-2 py-1 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-green-500" />
          <span class="text-gray-400 text-xs">até</span>
          <input v-model="filterTo" type="date"
            class="px-2 py-1 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-green-500" />
        </div>
        <div class="ml-auto text-sm font-semibold text-gray-700">
          {{ formatCurrency(totalValor) }}
        </div>
      </div>
      <!-- Row 2: dropdowns + text search + clear -->
      <div class="flex flex-wrap items-center gap-2">
        <select v-model="filterStatus"
          class="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500">
          <option value="">Todos os status</option>
          <option value="pendente">Pendente</option>
          <option value="aprovado">Aprovado</option>
          <option value="rejeitado">Rejeitado</option>
        </select>
        <select v-model="filterCategoria"
          class="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500">
          <option value="">Todas as categorias</option>
          <option v-for="c in categorias" :key="c._id" :value="c._id">{{ c.nome }}</option>
        </select>
        <input v-model="filterFornecedor" type="text" placeholder="Descrição..."
          class="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 w-48" />
        <button @click="clearFilters"
          class="px-3 py-1.5 border border-gray-300 text-gray-600 hover:bg-gray-50 text-xs font-medium rounded-lg">Limpar</button>
      </div>
    </div>

    <div v-if="error" class="text-sm text-red-600 bg-red-50 rounded-lg p-3">{{ error }}</div>

    <!-- Bulk action bar -->
    <div v-if="selectedIds.size > 0" class="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 flex items-center justify-between">
      <span class="text-sm text-blue-700 font-medium">{{ selectedIds.size }} despesa(s) selecionada(s)</span>
      <div class="flex gap-2">
        <button @click="selectedIds.clear()" class="text-xs px-3 py-1.5 border border-gray-300 rounded-lg text-gray-600 hover:bg-white">Cancelar</button>
        <button v-if="selectedIds.size === 1" @click="router.push(`/despesas/${[...selectedIds][0]}/editar`)"
          class="text-xs px-3 py-1.5 bg-gray-700 text-white rounded-lg hover:bg-gray-800">
          Editar
        </button>
        <button v-if="canApprove" @click="bulkDelete" :disabled="bulkDeleteLoading"
          class="text-xs px-3 py-1.5 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
          {{ bulkDeleteLoading ? 'Excluindo...' : 'Excluir selecionadas' }}
        </button>
      </div>
    </div>

    <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
          <tr>
            <th class="px-4 py-3 w-8">
              <input type="checkbox" :checked="allSelected" @change="toggleAll" class="rounded border-gray-300" />
            </th>
            <th class="px-4 py-3 text-left font-medium">
              <button @click="setSort('dataTransacao')" class="flex items-center gap-1">Data {{ sortIcon('dataTransacao') }}</button>
            </th>
            <th class="px-4 py-3 text-left font-medium">Categoria</th>
            <th class="px-4 py-3 text-left font-medium">Fornecedor</th>
            <th class="px-4 py-3 text-left font-medium">Descrição</th>
            <th class="px-4 py-3 text-left font-medium">Forma</th>
            <th class="px-4 py-3 text-right font-medium">
              <button @click="setSort('valorTotal')" class="flex items-center gap-1 ml-auto">Valor {{ sortIcon('valorTotal') }}</button>
            </th>
            <th class="px-4 py-3 text-left font-medium">Status</th>
            <th class="px-4 py-3 text-left font-medium">Estoque</th>
            <th class="px-4 py-3 text-right font-medium">Ações</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-if="loading"><td colspan="10" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
          <tr v-else-if="!despesas.length"><td colspan="10" class="px-4 py-8 text-center text-gray-400">Nenhuma despesa encontrada.</td></tr>
          <tr v-for="d in despesas" :key="d._id" class="hover:bg-gray-50" :class="{ 'bg-red-50': selectedIds.has(d._id) }">
            <td class="px-4 py-3 w-8">
              <input type="checkbox" :checked="selectedIds.has(d._id)" @change="toggleRow(d._id)" class="rounded border-gray-300" />
            </td>
            <td class="px-4 py-3 text-gray-600 text-xs">{{ formatDate(d.dataTransacao) }}</td>
            <td class="px-4 py-3 text-gray-700">{{ d.categoriaNome }}</td>
            <td class="px-4 py-3 text-gray-600">{{ d.fornecedor || '—' }}</td>
            <td class="px-4 py-3 text-gray-600 max-w-xs truncate">{{ d.descricao }}</td>
            <td class="px-4 py-3 text-gray-500 text-xs">{{ FORMA_LABELS[d.formaPagamento] ?? d.formaPagamento }}</td>
            <td class="px-4 py-3 text-right font-medium text-gray-800">{{ formatCurrency(d.valorTotal) }}</td>
            <td class="px-4 py-3">
              <span :class="STATUS_CLASSES[d.statusAprovacao]" class="text-xs px-2 py-0.5 rounded-full font-medium">
                {{ STATUS_LABELS[d.statusAprovacao] }}
              </span>
            </td>
            <td class="px-4 py-3">
              <span v-if="d.estoqueProcessado" class="inline-flex items-center gap-1.5">
                <span class="text-xs text-green-700 bg-green-50 px-2 py-0.5 rounded-full font-medium">✓ Vinculado</span>
                <button v-if="canApprove" @click="estornarEstoque(d._id)"
                  class="text-xs text-orange-600 hover:text-orange-700 hover:underline" title="Estornar vínculo com estoque">
                  Estornar
                </button>
              </span>
              <span v-else class="text-xs text-gray-400">—</span>
            </td>
            <td class="px-4 py-3 text-right">
              <div class="flex items-center justify-end gap-1">
                <button @click="router.push(`/despesas/${d._id}`)"
                  class="text-xs px-2 py-1 bg-green-50 text-green-700 hover:bg-green-100 rounded font-medium">Estoque</button>
                <button @click="router.push(`/despesas/${d._id}/editar`)"
                  class="text-xs px-2 py-1 bg-gray-100 text-gray-600 hover:bg-gray-200 rounded">Editar</button>
                <template v-if="canApprove && d.statusAprovacao === 'pendente'">
                  <button @click="openAprovar(d._id)" class="text-xs px-2 py-1 text-green-600 hover:bg-green-50 rounded">Aprovar</button>
                  <button @click="openRejeitar(d._id)" class="text-xs px-2 py-1 text-red-600 hover:bg-red-50 rounded">Rejeitar</button>
                </template>
                <button v-if="canApprove" @click="deleteDespesa(d._id)" class="text-xs px-2 py-1 text-red-600 hover:bg-red-50 rounded">Excluir</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      <div class="px-4 py-3 border-t border-gray-100 flex items-center justify-between gap-4 flex-wrap">
        <div class="flex items-center gap-3 text-sm text-gray-600">
          <span>{{ total }} despesa{{ total !== 1 ? 's' : '' }}</span>
          <select v-model.number="limit" class="text-sm border border-gray-200 rounded px-2 py-1">
            <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
          </select>
        </div>
        <div class="flex items-center gap-1">
          <button @click="goPage(1)" :disabled="page <= 1" class="px-2 py-1 text-sm rounded disabled:opacity-40 hover:bg-gray-100">«</button>
          <button @click="goPage(page - 1)" :disabled="page <= 1" class="px-2 py-1 text-sm rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
          <button v-for="p in visiblePages" :key="p" @click="goPage(p)"
            :class="p === page ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
            class="px-2.5 py-1 text-sm rounded">{{ p }}</button>
          <button @click="goPage(page + 1)" :disabled="page >= totalPages" class="px-2 py-1 text-sm rounded disabled:opacity-40 hover:bg-gray-100">›</button>
          <button @click="goPage(totalPages)" :disabled="page >= totalPages" class="px-2 py-1 text-sm rounded disabled:opacity-40 hover:bg-gray-100">»</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Aprovar Modal -->
  <Teleport to="body">
    <div v-if="showAprovarModal" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50" @click="showAprovarModal = false" />
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <h3 class="text-lg font-semibold text-gray-800">Aprovar Despesa</h3>
        <p class="text-sm text-gray-600">Confirma a aprovação desta despesa?</p>
        <div v-if="actionError" class="text-xs text-red-600 bg-red-50 rounded p-2">{{ actionError }}</div>
        <div class="flex gap-3 justify-end">
          <button @click="showAprovarModal = false" class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="confirmarAprovar" :disabled="actionLoading"
            class="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
            {{ actionLoading ? 'Aprovando...' : 'Confirmar' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- Rejeitar Modal -->
  <Teleport to="body">
    <div v-if="showRejeitarModal" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50" @click="showRejeitarModal = false" />
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <h3 class="text-lg font-semibold text-gray-800">Rejeitar Despesa</h3>
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">Motivo da Rejeição *</label>
          <textarea v-model="motivoRejeicao" rows="3"
            class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5 resize-none"></textarea>
        </div>
        <div v-if="actionError" class="text-xs text-red-600 bg-red-50 rounded p-2">{{ actionError }}</div>
        <div class="flex gap-3 justify-end">
          <button @click="showRejeitarModal = false" class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="confirmarRejeitar" :disabled="actionLoading"
            class="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
            {{ actionLoading ? 'Rejeitando...' : 'Rejeitar' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
