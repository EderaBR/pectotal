<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'

const route = useRoute()
const router = useRouter()

const isEdit = computed(() => !!route.params.id && route.params.id !== 'nova')
const fazendaId = ref((route.query.fazendaId as string) || '')

interface Fazenda { _id: string; nome: string }
interface Fornecedor { _id: string; nome: string }
interface Animal {
  _id: string; brinco: number; nome?: string; raca: string; categoria: string
  pesoEntradaKg: number; status: string
  pesagens: Array<{ pesoKg: number }>
}
interface SnapshotAnimal {
  animalId: string; brinco: number | string; nome?: string; raca?: string
  categoria?: string; valorUnitario: number; custoTotal: number
}

const fazenda = ref<Fazenda | null>(null)
const animaisSnapshot = ref<SnapshotAnimal[]>([])
const fornecedores = ref<Fornecedor[]>([])
const showNovoFornecedor = ref(false)
const novoFornecedorNome = ref('')
const savingFornecedor = ref(false)
const animais = ref<Animal[]>([])
const animaisTotal = ref(0)
const animaisPage = ref(1)
const animaisLimit = ref(20)
const animaisSortBy = ref('brinco')
const animaisSortOrder = ref<'asc'|'desc'>('asc')
const animaisLoading = ref(false)
// Cache of animal data for selected animals (persists across pages)
const animaisCache = ref<Record<string, Animal>>({})
const loading = ref(false)
const submitting = ref(false)
const error = ref('')

const CAT_LABELS: Record<string, string> = {
  bezerro: 'Bezerro', bezerra: 'Bezerra', garrote: 'Garrote', novilho: 'Novilho',
  novilha: 'Novilha', touro: 'Touro', vaca: 'Vaca', boi: 'Boi',
}

// ── Animal table pagination helpers ──────────────────────────────────────────
const animaisTotalPages = computed(() => Math.ceil(animaisTotal.value / animaisLimit.value))
const animaisVisiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, animaisPage.value - 2); i <= Math.min(animaisTotalPages.value, animaisPage.value + 2); i++) pages.push(i)
  return pages
})
function goAnimaisPage(n: number) { animaisPage.value = n; loadAnimais() }
function setAnimaisSort(f: string) {
  if (animaisSortBy.value === f) animaisSortOrder.value = animaisSortOrder.value === 'asc' ? 'desc' : 'asc'
  else { animaisSortBy.value = f; animaisSortOrder.value = 'asc' }
  animaisPage.value = 1; loadAnimais()
}
function animaisSortIcon(f: string) { return animaisSortBy.value === f ? (animaisSortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
watch(animaisLimit, () => { animaisPage.value = 1; loadAnimais() })

// ── Filters ───────────────────────────────────────────────────────────────────
const filterCategoria = ref('')
const filterStatus = ref('')   // '' = all statuses
const searchText = ref('')

// Client-side brinco/nome text filter on current page (API has no text search)
const filteredAnimais = computed(() =>
  searchText.value
    ? animais.value.filter(a => {
        const s = searchText.value.toLowerCase()
        return String(a.brinco).includes(s) || (a.nome ?? '').toLowerCase().includes(s)
      })
    : animais.value
)

function clearAnimaisFilters() {
  filterCategoria.value = ''
  filterStatus.value = ''
  searchText.value = ''
  animaisPage.value = 1
  loadAnimais()
}

watch([filterCategoria, filterStatus], () => { animaisPage.value = 1; loadAnimais() })

let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(searchText, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { animaisPage.value = 1; loadAnimais() }, 400)
})

// ── Form state ────────────────────────────────────────────────────────────────
const form = ref({
  data: new Date().toISOString().slice(0, 10),
  fornecedor: '',
  frete: 0,
  comissao: 0,
  extras: 0,
  notaFiscal: '',
  observacao: '',
})

// Selected animals: animalId → valorUnitario
const selectedAnimais = ref<Record<string, number>>({})
const totalGasto = ref(0)

const selectedIds = computed(() => Object.keys(selectedAnimais.value))
const valorPorAnimal = computed(() => selectedIds.value.length > 0 ? +(totalGasto.value / selectedIds.value.length).toFixed(2) : 0)

function pesoAtual(a: Animal) {
  return a.pesagens.length ? a.pesagens[a.pesagens.length - 1].pesoKg : (a.pesoEntradaKg ?? 0)
}

function toggleAnimal(a: Animal) {
  if (selectedAnimais.value[a._id] !== undefined) {
    const copy = { ...selectedAnimais.value }
    delete copy[a._id]
    selectedAnimais.value = copy
  } else {
    animaisCache.value[a._id] = a
    selectedAnimais.value = { ...selectedAnimais.value, [a._id]: 0 }
  }
}

function selectAll() {
  const copy = { ...selectedAnimais.value }
  filteredAnimais.value.forEach(a => {
    animaisCache.value[a._id] = a
    copy[a._id] = 0
  })
  selectedAnimais.value = copy
}

function clearAll() {
  selectedAnimais.value = {}
}

// Sync valorPorAnimal to all selected animals whenever total or count changes.
// Watch LENGTH (primitive) not the array ref to avoid reactive loops.
watch([totalGasto, () => selectedIds.value.length], ([v, n]) => {
  if (!n) return
  const per = +(+v / +n).toFixed(2)
  const copy: Record<string, number> = {}
  for (const id of Object.keys(selectedAnimais.value)) copy[id] = per
  selectedAnimais.value = copy
})

// ── Summary (uses cache so it works across pages) ─────────────────────────────
interface SummaryRow { raca: string; categoria: string; qtd: number; custoTotal: number }
const resumo = computed((): SummaryRow[] => {
  const map: Record<string, SummaryRow> = {}
  for (const id of selectedIds.value) {
    const a = animaisCache.value[id]
    if (!a) continue
    const key = `${a.raca}|${a.categoria}`
    if (!map[key]) map[key] = { raca: a.raca, categoria: a.categoria, qtd: 0, custoTotal: 0 }
    map[key].qtd++
    map[key].custoTotal += selectedAnimais.value[id]
  }
  return Object.values(map)
})

const totalAdicionais = computed(() => (form.value.frete || 0) + (form.value.comissao || 0) + (form.value.extras || 0))
const rateioUnitario = computed(() => selectedIds.value.length > 0 ? totalAdicionais.value / selectedIds.value.length : 0)
const valorAnimais = computed(() => resumo.value.reduce((s, r) => s + r.custoTotal, 0))
const valorTotalFinal = computed(() => valorAnimais.value + totalAdicionais.value)

// ── Data loading ──────────────────────────────────────────────────────────────
async function loadFazenda() {
  if (!fazendaId.value) return
  try {
    fazenda.value = await apiFetch<Fazenda>(`/fazendas/${fazendaId.value}`)
  } catch (_) { error.value = 'Fazenda não encontrada' }
}

async function loadAnimais() {
  if (!fazendaId.value) return
  animaisLoading.value = true
  try {
    const q = new URLSearchParams({
      fazendaId: fazendaId.value,
      page: String(animaisPage.value), limit: String(animaisLimit.value),
      sortBy: animaisSortBy.value, sortOrder: animaisSortOrder.value,
    })
    if (filterStatus.value) q.set('status', filterStatus.value)
    if (filterCategoria.value) q.set('categoria', filterCategoria.value)
    const res = await apiFetch<{ data: Animal[]; total: number }>(`/animais-agro?${q}`)
    animais.value = res.data
    animaisTotal.value = res.total
    // Populate cache with all loaded animals
    res.data.forEach(a => { animaisCache.value[a._id] = a })
  } catch (_) { animais.value = [] }
  finally { animaisLoading.value = false }
}

async function loadFornecedores() {
  if (!fazendaId.value) return
  try {
    fornecedores.value = await apiFetch<Fornecedor[]>(`/fornecedores?fazendaId=${fazendaId.value}`)
  } catch (_) { fornecedores.value = [] }
}

async function criarFornecedor() {
  const nome = novoFornecedorNome.value.trim()
  if (!nome) return
  savingFornecedor.value = true
  try {
    const novo = await apiFetch<Fornecedor>('/fornecedores', {
      method: 'POST',
      body: JSON.stringify({ fazenda: fazendaId.value, nome }),
    })
    fornecedores.value = [...fornecedores.value, novo].sort((a, b) => a.nome.localeCompare(b.nome))
    form.value.fornecedor = novo._id
    novoFornecedorNome.value = ''
    showNovoFornecedor.value = false
  } catch (e: any) { alert(e.message) }
  finally { savingFornecedor.value = false }
}

async function loadCompra() {
  if (!isEdit.value) return
  loading.value = true
  try {
    const compra = await apiFetch<any>(`/compras-animais/${route.params.id}`)
    fazendaId.value = compra.fazenda?._id ?? compra.fazenda
    form.value.data = compra.data?.slice(0, 10) ?? ''
    form.value.fornecedor = compra.fornecedor?._id ?? ''
    form.value.frete = compra.frete ?? 0
    form.value.comissao = compra.comissao ?? 0
    form.value.extras = compra.extras ?? 0
    form.value.notaFiscal = compra.notaFiscal ?? ''
    form.value.observacao = compra.observacao ?? ''
    // Populate snapshot for view mode
    animaisSnapshot.value = compra.animaisSnapshot ?? []
    // Populate selectedAnimais + cache so totals compute correctly
    const sel: Record<string, number> = {}
    for (const s of animaisSnapshot.value) {
      const id = String(s.animalId)
      sel[id] = s.valorUnitario
      animaisCache.value[id] = {
        _id: id, brinco: Number(s.brinco), nome: s.nome,
        raca: s.raca ?? '', categoria: s.categoria ?? '',
        pesoEntradaKg: 0, status: '', pesagens: [],
      }
    }
    selectedAnimais.value = sel
    totalGasto.value = Object.values(sel).reduce((a, b) => a + b, 0)
  } catch (_) { error.value = 'Erro ao carregar compra' }
  finally { loading.value = false }
}

onMounted(async () => {
  await loadCompra()
  await loadFazenda()
  await Promise.all([loadAnimais(), loadFornecedores()])
})

// ── Submit ────────────────────────────────────────────────────────────────────
async function submit() {
  if (selectedIds.value.length === 0) { alert('Selecione pelo menos 1 animal'); return }
  submitting.value = true
  try {
    const animaisPayload = selectedIds.value.map(id => ({
      animalId: id,
      valorUnitario: selectedAnimais.value[id],
    }))
    const body = {
      fazenda: fazendaId.value,
      data: form.value.data,
      fornecedor: form.value.fornecedor || undefined,
      frete: form.value.frete || 0,
      comissao: form.value.comissao || 0,
      extras: form.value.extras || 0,
      campoPor: 'cabeca' as const,
      animais: animaisPayload,
      notaFiscal: form.value.notaFiscal || undefined,
      observacao: form.value.observacao || undefined,
    }
    await apiFetch('/compras-animais', { method: 'POST', body: JSON.stringify(body) })
    router.push(`/agronegocio/fazendas/${fazendaId.value}/compras`)
  } catch (e: any) { alert(e.message) }
  finally { submitting.value = false }
}

function cancel() {
  if (fazendaId.value) router.push(`/agronegocio/fazendas/${fazendaId.value}/compras`)
  else router.back()
}
</script>

<template>
  <div class="max-w-3xl mx-auto">
    <div class="flex items-center gap-3 mb-6">
      <button @click="cancel" class="text-gray-400 hover:text-gray-600">← Voltar</button>
      <div>
        <h1 class="text-xl font-bold text-gray-900">{{ isEdit ? 'Detalhes da Compra' : 'Nova Compra' }}</h1>
        <p v-if="fazenda" class="text-sm text-gray-500">{{ fazenda.nome }}</p>
      </div>
    </div>

    <div v-if="loading" class="text-center py-12 text-gray-400">Carregando...</div>
    <div v-else-if="error" class="text-red-500 py-8">{{ error }}</div>

    <form v-else @submit.prevent="submit" class="space-y-6">
      <!-- Dados Gerais -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-4">Dados Gerais</h2>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Data da Compra *</label>
            <input v-model="form.data" type="date" required class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Fornecedor</label>
            <div class="flex gap-2">
              <select v-model="form.fornecedor" class="input-field flex-1" :disabled="isEdit">
                <option value="">— Nenhum —</option>
                <option v-for="f in fornecedores" :key="f._id" :value="f._id">{{ f.nome }}</option>
              </select>
              <button v-if="!isEdit" type="button" @click="showNovoFornecedor = !showNovoFornecedor"
                class="text-xs px-2 py-1 rounded-lg border border-dashed border-green-400 text-green-600 hover:bg-green-50 whitespace-nowrap">
                + Novo
              </button>
            </div>
            <div v-if="showNovoFornecedor && !isEdit" class="mt-2 flex gap-2">
              <input v-model="novoFornecedorNome" placeholder="Nome do fornecedor"
                class="input-field flex-1 text-sm py-1.5"
                @keydown.enter.prevent="criarFornecedor"
                @keydown.escape="showNovoFornecedor = false" />
              <button type="button" @click="criarFornecedor" :disabled="savingFornecedor || !novoFornecedorNome.trim()"
                class="text-xs px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
                {{ savingFornecedor ? '...' : 'Criar' }}
              </button>
              <button type="button" @click="showNovoFornecedor = false"
                class="text-xs px-2 py-1.5 text-gray-400 hover:text-gray-600">✕</button>
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Frete (R$)</label>
            <input v-model.number="form.frete" type="number" min="0" step="0.01" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Comissão (R$)</label>
            <input v-model.number="form.comissao" type="number" min="0" step="0.01" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Extras (R$)</label>
            <input v-model.number="form.extras" type="number" min="0" step="0.01" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Nota Fiscal</label>
            <input v-model="form.notaFiscal" placeholder="Opcional" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">
              Valor Total dos Animais (R$)
              <span v-if="selectedIds.length > 0" class="text-green-600">— {{ selectedIds.length }} animais = {{ valorPorAnimal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}/cab</span>
            </label>
            <input v-model.number="totalGasto" type="number" min="0" step="0.01" class="input-field w-full" :disabled="isEdit" placeholder="0,00" />
          </div>
          <div class="col-span-2">
            <label class="text-xs text-gray-500 mb-1 block">Observação</label>
            <textarea v-model="form.observacao" rows="2" placeholder="Opcional" class="input-field w-full" :disabled="isEdit" />
          </div>
        </div>
      </div>

      <!-- Seleção de Animais -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <div class="flex items-center justify-between mb-3">
          <h2 class="font-semibold text-gray-800">
            Animais
            <span v-if="selectedIds.length > 0" class="ml-1 text-sm font-normal text-green-600">({{ selectedIds.length }} selecionados)</span>
          </h2>
          <div v-if="!isEdit" class="flex gap-2">
            <button type="button" @click="selectAll" class="text-xs text-blue-600 hover:underline">Sel. página</button>
            <span class="text-gray-300">|</span>
            <button type="button" @click="clearAll" class="text-xs text-gray-400 hover:underline">Limpar seleção</button>
          </div>
        </div>

        <!-- Filters -->
        <div v-if="!isEdit" class="flex flex-wrap gap-2 mb-3">
          <input v-model="searchText" placeholder="Buscar por brinco ou nome..."
            class="flex-1 min-w-40 text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
          <select v-model="filterCategoria" class="text-sm border border-gray-200 rounded-lg px-3 py-1.5">
            <option value="">Todas as categorias</option>
            <option v-for="(label, key) in CAT_LABELS" :key="key" :value="key">{{ label }}</option>
          </select>
          <select v-model="filterStatus" class="text-sm border border-gray-200 rounded-lg px-3 py-1.5">
            <option value="">Todos os status</option>
            <option value="ativo">Ativo</option>
            <option value="morto">Morto</option>
            <option value="vendido">Vendido</option>
          </select>
          <button type="button" @click="clearAnimaisFilters" class="text-sm text-gray-500 hover:text-gray-700">Limpar</button>
        </div>

        <div v-if="animaisLoading" class="text-sm text-gray-400 py-6 text-center">Carregando animais...</div>
        <div v-else class="border border-gray-100 rounded-lg overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-xs text-gray-500 border-b">
              <tr>
                <th v-if="!isEdit" class="px-3 py-2 w-8"></th>
                <th class="px-3 py-2 text-left font-medium">
                  <button v-if="!isEdit" type="button" @click="setAnimaisSort('brinco')" class="flex items-center gap-1">Brinco {{ animaisSortIcon('brinco') }}</button>
                  <span v-else>Brinco</span>
                </th>
                <th class="px-3 py-2 text-left font-medium">Nome</th>
                <th class="px-3 py-2 text-left font-medium">
                  <button v-if="!isEdit" type="button" @click="setAnimaisSort('raca')" class="flex items-center gap-1">Raça {{ animaisSortIcon('raca') }}</button>
                  <span v-else>Raça</span>
                </th>
                <th class="px-3 py-2 text-left font-medium">
                  <button v-if="!isEdit" type="button" @click="setAnimaisSort('categoria')" class="flex items-center gap-1">Categoria {{ animaisSortIcon('categoria') }}</button>
                  <span v-else>Categoria</span>
                </th>
                <th class="px-3 py-2 text-right font-medium">
                  <button v-if="!isEdit" type="button" @click="setAnimaisSort('pesoEntradaKg')" class="flex items-center gap-1 ml-auto">Peso Atual {{ animaisSortIcon('pesoEntradaKg') }}</button>
                  <span v-else>Peso Atual</span>
                </th>
                <th class="px-3 py-2 text-left font-medium">Status</th>
                <th class="px-3 py-2 text-right font-medium">
                  Custo Final/Cab
                  <span v-if="rateioUnitario > 0" class="text-green-600 font-normal">(c/ rateio)</span>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="a in filteredAnimais" :key="a._id"
                v-if="!isEdit"
                @click="toggleAnimal(a)"
                :class="selectedAnimais[a._id] !== undefined ? 'bg-green-50' : 'hover:bg-gray-50'"
                class="cursor-pointer">
                <td class="px-3 py-2">
                  <input type="checkbox" :checked="selectedAnimais[a._id] !== undefined" @click.stop class="pointer-events-none" />
                </td>
                <td class="px-3 py-2 font-mono font-medium">{{ a.brinco }}</td>
                <td class="px-3 py-2 text-gray-500">{{ a.nome ?? '—' }}</td>
                <td class="px-3 py-2">{{ a.raca }}</td>
                <td class="px-3 py-2">{{ CAT_LABELS[a.categoria] ?? a.categoria }}</td>
                <td class="px-3 py-2 text-right">{{ pesoAtual(a).toFixed(1) }} kg</td>
                <td class="px-3 py-2">
                  <span :class="{
                    'text-green-600': a.status === 'ativo',
                    'text-red-500': a.status === 'morto',
                    'text-gray-400': a.status === 'vendido',
                  }" class="text-xs font-medium capitalize">{{ a.status }}</span>
                </td>
                <td class="px-3 py-2 text-right font-semibold text-green-700">
                  <template v-if="selectedAnimais[a._id] !== undefined">
                    {{ (valorPorAnimal + rateioUnitario).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}
                  </template>
                  <span v-else class="text-gray-300">—</span>
                </td>
              </tr>
              <tr v-if="!isEdit && filteredAnimais.length === 0">
                <td colspan="8" class="px-3 py-6 text-center text-gray-400">Nenhum animal encontrado</td>
              </tr>
              <template v-if="isEdit">
                <tr v-for="s in animaisSnapshot" :key="String(s.animalId)" class="hover:bg-gray-50">
                  <td class="px-3 py-2 font-mono font-medium">{{ s.brinco }}</td>
                  <td class="px-3 py-2 text-gray-500">{{ s.nome ?? '—' }}</td>
                  <td class="px-3 py-2">{{ s.raca ?? '—' }}</td>
                  <td class="px-3 py-2">{{ CAT_LABELS[s.categoria ?? ''] ?? s.categoria ?? '—' }}</td>
                  <td class="px-3 py-2 text-right text-gray-400">—</td>
                  <td class="px-3 py-2 text-gray-400">—</td>
                  <td class="px-3 py-2 text-right font-semibold text-green-700">
                    {{ (s.valorUnitario + rateioUnitario).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}
                  </td>
                </tr>
                <tr v-if="animaisSnapshot.length === 0">
                  <td colspan="7" class="px-3 py-4 text-center text-gray-400 text-sm">Sem animais registrados</td>
                </tr>
              </template>
            </tbody>
          </table>

          <!-- Pagination footer -->
          <div v-if="!isEdit" class="px-3 py-2 border-t border-gray-100 flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
            <div class="flex items-center gap-3">
              <span>{{ animaisTotal }} animal(is)</span>
              <select v-model.number="animaisLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
                <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option><option :value="100">100</option>
              </select>
            </div>
            <div class="flex items-center gap-1">
              <button type="button" @click="goAnimaisPage(1)" :disabled="animaisPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">«</button>
              <button type="button" @click="goAnimaisPage(animaisPage - 1)" :disabled="animaisPage <= 1" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
              <button type="button" v-for="p in animaisVisiblePages" :key="p" @click="goAnimaisPage(p)"
                :class="p === animaisPage ? 'bg-green-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
                class="px-2.5 py-1 rounded text-sm">{{ p }}</button>
              <button type="button" @click="goAnimaisPage(animaisPage + 1)" :disabled="animaisPage >= animaisTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">›</button>
              <button type="button" @click="goAnimaisPage(animaisTotalPages)" :disabled="animaisPage >= animaisTotalPages" class="px-2 py-1 rounded disabled:opacity-40 hover:bg-gray-100">»</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Resumo -->
      <div v-if="resumo.length > 0" class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-3">Resumo por Raça / Categoria</h2>
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-xs text-gray-500 border-b">
            <tr>
              <th class="px-3 py-2 text-left font-medium">Raça</th>
              <th class="px-3 py-2 text-left font-medium">Categoria</th>
              <th class="px-3 py-2 text-right font-medium">Qtd</th>
              <th class="px-3 py-2 text-right font-medium">Custo Base</th>
              <th class="px-3 py-2 text-right font-medium">Custo Final (c/ Rateio)</th>
              <th class="px-3 py-2 text-right font-medium">Custo Final/Cab</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="row in resumo" :key="`${row.raca}-${row.categoria}`" class="hover:bg-gray-50">
              <td class="px-3 py-2">{{ row.raca }}</td>
              <td class="px-3 py-2">{{ CAT_LABELS[row.categoria] ?? row.categoria }}</td>
              <td class="px-3 py-2 text-right">{{ row.qtd }}</td>
              <td class="px-3 py-2 text-right text-gray-500">{{ row.custoTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</td>
              <td class="px-3 py-2 text-right font-semibold text-green-700">{{ (row.custoTotal + rateioUnitario * row.qtd).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</td>
              <td class="px-3 py-2 text-right font-medium">{{ ((row.custoTotal + rateioUnitario * row.qtd) / row.qtd).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Totais -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <div class="flex justify-end">
          <div class="space-y-1 text-sm min-w-56">
            <div class="flex justify-between gap-8">
              <span class="text-gray-500">Animais (base):</span>
              <span class="font-medium">{{ valorAnimais.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <div class="flex justify-between gap-8">
              <span class="text-gray-500">Frete:</span>
              <span>{{ (form.frete || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <div class="flex justify-between gap-8">
              <span class="text-gray-500">Comissão:</span>
              <span>{{ (form.comissao || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <div class="flex justify-between gap-8">
              <span class="text-gray-500">Extras:</span>
              <span>{{ (form.extras || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <div v-if="rateioUnitario > 0" class="flex justify-between gap-8 text-xs text-gray-400 italic">
              <span>Rateio/animal:</span>
              <span>{{ rateioUnitario.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <div class="flex justify-between gap-8 border-t pt-1 font-semibold text-base">
              <span>Total Final:</span>
              <span class="text-green-700">{{ valorTotalFinal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Actions -->
      <div v-if="!isEdit" class="flex gap-3 justify-end">
        <button type="button" @click="cancel" class="btn-secondary px-6">Cancelar</button>
        <button type="submit" :disabled="submitting || selectedIds.length === 0" class="btn-primary px-6">
          {{ submitting ? 'Salvando...' : 'Salvar Compra' }}
        </button>
      </div>
      <div v-else class="flex justify-end">
        <button type="button" @click="cancel" class="btn-secondary px-6">Voltar</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.btn-primary { @apply px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50; }
.btn-secondary { @apply px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200; }
.input-field { @apply border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500; }
</style>
