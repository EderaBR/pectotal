<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'

const route = useRoute()
const router = useRouter()

const isEdit = computed(() => !!route.params.id && route.params.id !== 'nova')
const fazendaId = ref((route.query.fazendaId as string) || '')

interface Fazenda { _id: string; nome: string }
interface Animal {
  _id: string; brinco: number; nome?: string; raca: string; categoria: string
  pesoEntradaKg: number; status: string
  pesagens: Array<{ pesoKg: number }>
}

const fazenda = ref<Fazenda | null>(null)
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
  searchText.value = ''
  animaisPage.value = 1
  loadAnimais()
}

watch([filterCategoria], () => { animaisPage.value = 1; loadAnimais() })

let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(searchText, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { animaisPage.value = 1; loadAnimais() }, 400)
})

// ── Form state ────────────────────────────────────────────────────────────────
const form = ref({
  data: new Date().toISOString().slice(0, 10),
  comprador: '',
  vendaEm: 'cabeca' as 'cabeca' | 'kg' | 'arroba',
  pesoTotalKg: 0,
  arrobasTotais: 0,
  valorPorUnidade: 0,
  frete: 0,
  fretePagoPeloComprador: false,
  aplicarMarkup: false,
  notaFiscal: '',
  observacao: '',
})

// Selected animals: animalId → destino string
const selectedAnimais = ref<Record<string, string>>({})

// Snapshot dos animais vendidos, usado só no modo detalhe (isEdit) — vem
// congelado do backend, não precisa (nem deve) ser buscado em /animais-agro
// porque nesse ponto o animal já está com status 'vendido', fora da lista de ativos.
interface AnimalSnapshot {
  animalId: string; brinco: number | string; nome?: string; raca?: string
  categoria?: string; pesoKg?: number; destino?: string
}
const vendaAnimaisSnapshot = ref<AnimalSnapshot[]>([])
const vendaValorTotalPersistido = ref<number | null>(null)

const selectedIds = computed(() => Object.keys(selectedAnimais.value))

function pesoAtual(a: Animal) {
  return a.pesagens.length ? a.pesagens[a.pesagens.length - 1].pesoKg : a.pesoEntradaKg
}

function toggleAnimal(a: Animal) {
  if (selectedAnimais.value[a._id] !== undefined) {
    const copy = { ...selectedAnimais.value }
    delete copy[a._id]
    selectedAnimais.value = copy
  } else {
    animaisCache.value[a._id] = a
    selectedAnimais.value = { ...selectedAnimais.value, [a._id]: '' }
  }
}

function selectAll() {
  const copy = { ...selectedAnimais.value }
  filteredAnimais.value.forEach(a => {
    animaisCache.value[a._id] = a
    if (copy[a._id] === undefined) copy[a._id] = ''
  })
  selectedAnimais.value = copy
}

function clearAll() {
  selectedAnimais.value = {}
}

// No modo detalhe (isEdit) não há seleção — os animais vêm do snapshot já
// persistido (vendaAnimaisSnapshot). Esse computed unifica a contagem usada
// nos painéis de Resumo e Totais para os dois modos.
const qtdAnimaisVenda = computed(() => isEdit.value ? vendaAnimaisSnapshot.value.length : selectedIds.value.length)

// ── Computed valor total ──────────────────────────────────────────────────────
const valorTotal = computed(() => {
  // Em modo detalhe, usa o valor já salvo da venda em vez de recalcular a
  // partir de uma seleção que não existe nessa tela (evita divergência de
  // arredondamento e reflete exatamente o que está no banco).
  if (isEdit.value) return vendaValorTotalPersistido.value ?? 0
  const qtd = selectedIds.value.length
  if (qtd === 0) return 0
  const v = form.value.valorPorUnidade
  if (form.value.vendaEm === 'cabeca') return v * qtd
  if (form.value.vendaEm === 'kg') return v * (form.value.pesoTotalKg || 0)
  return v * (form.value.arrobasTotais || 0)
})

// ── Summary (uses cache so it works across pages) ─────────────────────────────
interface SummaryRow { raca: string; qtd: number; destinoLabel: string }
const resumo = computed((): SummaryRow[] => {
  const map: Record<string, SummaryRow> = {}
  if (isEdit.value) {
    for (const a of vendaAnimaisSnapshot.value) {
      const destino = a.destino || '—'
      const key = `${a.raca ?? '—'}|${destino}`
      if (!map[key]) map[key] = { raca: a.raca ?? '—', qtd: 0, destinoLabel: destino }
      map[key].qtd++
    }
    return Object.values(map)
  }
  for (const id of selectedIds.value) {
    const a = animaisCache.value[id]
    if (!a) continue
    const destino = selectedAnimais.value[id] || '—'
    const key = `${a.raca}|${destino}`
    if (!map[key]) map[key] = { raca: a.raca, qtd: 0, destinoLabel: destino }
    map[key].qtd++
  }
  return Object.values(map)
})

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
      fazendaId: fazendaId.value, status: 'ativo',
      page: String(animaisPage.value), limit: String(animaisLimit.value),
      sortBy: animaisSortBy.value, sortOrder: animaisSortOrder.value,
    })
    if (filterCategoria.value) q.set('categoria', filterCategoria.value)
    const res = await apiFetch<{ data: Animal[]; total: number }>(`/animais-agro?${q}`)
    animais.value = res.data
    animaisTotal.value = res.total
    res.data.forEach(a => { animaisCache.value[a._id] = a })
  } catch (_) { animais.value = [] }
  finally { animaisLoading.value = false }
}

async function loadVenda() {
  if (!isEdit.value) return
  loading.value = true
  try {
    const venda = await apiFetch<any>(`/vendas-animais/${route.params.id}`)
    fazendaId.value = venda.fazenda?._id ?? venda.fazenda
    form.value.data = venda.data?.slice(0, 10) ?? ''
    form.value.comprador = venda.comprador ?? ''
    form.value.vendaEm = venda.vendaEm
    form.value.pesoTotalKg = venda.pesoTotalKg ?? 0
    form.value.arrobasTotais = venda.arrobasTotais ?? 0
    form.value.valorPorUnidade = venda.valorPorUnidade ?? 0
    form.value.frete = venda.frete ?? 0
    form.value.fretePagoPeloComprador = venda.fretePagoPeloComprador ?? false
    form.value.aplicarMarkup = venda.aplicarMarkup ?? false
    form.value.notaFiscal = venda.notaFiscal ?? ''
    form.value.observacao = venda.observacao ?? ''
    vendaAnimaisSnapshot.value = venda.animaisSnapshot ?? []
    vendaValorTotalPersistido.value = venda.valorTotal ?? null
  } catch (_) { error.value = 'Erro ao carregar venda' }
  finally { loading.value = false }
}

onMounted(async () => {
  await loadVenda()
  await loadFazenda()
  // No modo detalhe os animais vêm do snapshot da venda (vendaAnimaisSnapshot);
  // a lista de ativos só é necessária para selecionar animais em uma venda nova.
  if (!isEdit.value) await loadAnimais()
})

// ── Submit ────────────────────────────────────────────────────────────────────
async function submit() {
  if (selectedIds.value.length === 0) { alert('Selecione pelo menos 1 animal'); return }
  submitting.value = true
  try {
    const animaisPayload = selectedIds.value.map(id => ({
      animalId: id,
      destino: selectedAnimais.value[id] || undefined,
    }))
    const body = {
      fazenda: fazendaId.value,
      data: form.value.data,
      comprador: form.value.comprador || undefined,
      vendaEm: form.value.vendaEm,
      pesoTotalKg: form.value.vendaEm !== 'cabeca' ? form.value.pesoTotalKg || undefined : undefined,
      arrobasTotais: form.value.vendaEm === 'arroba' ? form.value.arrobasTotais || undefined : undefined,
      valorPorUnidade: form.value.valorPorUnidade,
      valorTotal: valorTotal.value,
      frete: form.value.frete || 0,
      fretePagoPeloComprador: form.value.fretePagoPeloComprador,
      aplicarMarkup: form.value.aplicarMarkup,
      animais: animaisPayload,
      notaFiscal: form.value.notaFiscal || undefined,
      observacao: form.value.observacao || undefined,
    }
    await apiFetch('/vendas-animais', { method: 'POST', body: JSON.stringify(body) })
    router.push(`/agronegocio/fazendas/${fazendaId.value}/vendas`)
  } catch (e: any) { alert(e.message) }
  finally { submitting.value = false }
}

function cancel() {
  if (fazendaId.value) router.push(`/agronegocio/fazendas/${fazendaId.value}/vendas`)
  else router.back()
}
</script>

<template>
  <div class="max-w-3xl mx-auto">
    <div class="flex items-center gap-3 mb-6">
      <button @click="cancel" class="text-gray-400 hover:text-gray-600">← Voltar</button>
      <div>
        <h1 class="text-xl font-bold text-gray-900">{{ isEdit ? 'Detalhes da Venda' : 'Nova Venda' }}</h1>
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
            <label class="text-xs text-gray-500 mb-1 block">Data da Venda *</label>
            <input v-model="form.data" type="date" required class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Comprador</label>
            <input v-model="form.comprador" placeholder="Nome do comprador" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div class="col-span-2">
            <label class="text-xs text-gray-500 mb-1 block">Observação</label>
            <textarea v-model="form.observacao" rows="2" placeholder="Opcional" class="input-field w-full" :disabled="isEdit" />
          </div>
        </div>
      </div>

      <!-- Modalidade e Valores -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-4">Modalidade e Preço</h2>
        <div class="flex gap-6 mb-4">
          <label v-for="opt in [{ v: 'cabeca', l: 'Por Cabeça' }, { v: 'kg', l: 'Por Kg' }, { v: 'arroba', l: 'Por Arroba' }]"
            :key="opt.v" class="flex items-center gap-2 cursor-pointer">
            <input type="radio" v-model="form.vendaEm" :value="opt.v" :disabled="isEdit" />
            <span class="text-sm">{{ opt.l }}</span>
          </label>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div v-if="form.vendaEm !== 'cabeca'">
            <label class="text-xs text-gray-500 mb-1 block">Peso Total (kg)</label>
            <input v-model.number="form.pesoTotalKg" type="number" min="0" step="0.1" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div v-if="form.vendaEm === 'arroba'">
            <label class="text-xs text-gray-500 mb-1 block">Arrobas Totais</label>
            <input v-model.number="form.arrobasTotais" type="number" min="0" step="0.01" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">
              Valor por {{ form.vendaEm === 'cabeca' ? 'cabeça' : form.vendaEm }} (R$)
            </label>
            <input v-model.number="form.valorPorUnidade" type="number" min="0" step="0.01" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Valor Total calculado</label>
            <div class="input-field w-full bg-gray-50 text-green-700 font-semibold">
              {{ valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}
            </div>
          </div>
        </div>
      </div>

      <!-- Frete e Opções -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-4">Frete e Opções</h2>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Frete (R$)</label>
            <input v-model.number="form.frete" type="number" min="0" step="0.01" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Nota Fiscal</label>
            <input v-model="form.notaFiscal" placeholder="Opcional" class="input-field w-full" :disabled="isEdit" />
          </div>
          <div class="flex items-center gap-3">
            <input type="checkbox" id="fretePago" v-model="form.fretePagoPeloComprador" :disabled="isEdit" />
            <label for="fretePago" class="text-sm text-gray-700">Frete pago pelo comprador</label>
          </div>
          <div class="flex items-center gap-3">
            <input type="checkbox" id="markup" v-model="form.aplicarMarkup" :disabled="isEdit" />
            <label for="markup" class="text-sm text-gray-700">Aplicar markup</label>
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
                <th class="px-3 py-2 text-left font-medium">Destino</th>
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
                <td class="px-3 py-2">{{ a.raca }}</td>
                <td class="px-3 py-2">{{ CAT_LABELS[a.categoria] ?? a.categoria }}</td>
                <td class="px-3 py-2 text-right">{{ pesoAtual(a).toFixed(1) }} kg</td>
                <td class="px-3 py-2" @click.stop>
                  <input v-if="selectedAnimais[a._id] !== undefined"
                    v-model="selectedAnimais[a._id]"
                    placeholder="Destino (opcional)"
                    class="input-field w-full text-sm py-1" />
                  <span v-else class="text-gray-300">—</span>
                </td>
              </tr>
              <tr v-if="!isEdit && filteredAnimais.length === 0">
                <td colspan="6" class="px-3 py-6 text-center text-gray-400">Nenhum animal ativo encontrado</td>
              </tr>
              <tr v-for="a in vendaAnimaisSnapshot" :key="a.animalId" v-if="isEdit">
                <td class="px-3 py-2 font-mono font-medium">{{ a.brinco }}</td>
                <td class="px-3 py-2">{{ a.raca ?? '—' }}</td>
                <td class="px-3 py-2">{{ a.categoria ? (CAT_LABELS[a.categoria] ?? a.categoria) : '—' }}</td>
                <td class="px-3 py-2 text-right">{{ a.pesoKg != null ? `${a.pesoKg.toFixed(1)} kg` : '—' }}</td>
                <td class="px-3 py-2">{{ a.destino || '—' }}</td>
              </tr>
              <tr v-if="isEdit && vendaAnimaisSnapshot.length === 0">
                <td colspan="5" class="px-3 py-6 text-center text-gray-400">Nenhum animal registrado nesta venda</td>
              </tr>
            </tbody>
          </table>

          <!-- Pagination footer -->
          <div v-if="!isEdit" class="px-3 py-2 border-t border-gray-100 flex items-center justify-between gap-4 flex-wrap text-sm text-gray-600">
            <div class="flex items-center gap-3">
              <span>{{ animaisTotal }} animal(is)</span>
              <select v-model.number="animaisLimit" class="text-sm border border-gray-200 rounded px-2 py-1">
                <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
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
        <h2 class="font-semibold text-gray-800 mb-3">Resumo</h2>
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-xs text-gray-500 border-b">
            <tr>
              <th class="px-3 py-2 text-left font-medium">Raça</th>
              <th class="px-3 py-2 text-right font-medium">Qtd</th>
              <th class="px-3 py-2 text-left font-medium">Destino</th>
              <th class="px-3 py-2 text-right font-medium">Custo Frete (parte)</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="row in resumo" :key="`${row.raca}-${row.destinoLabel}`" class="hover:bg-gray-50">
              <td class="px-3 py-2">{{ row.raca }}</td>
              <td class="px-3 py-2 text-right">{{ row.qtd }}</td>
              <td class="px-3 py-2">{{ row.destinoLabel }}</td>
              <td class="px-3 py-2 text-right text-gray-500">
                {{ qtdAnimaisVenda > 0 ? ((form.frete / qtdAnimaisVenda) * row.qtd).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Totais -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <div class="flex justify-end">
          <div class="space-y-1 text-sm min-w-48">
            <div class="flex justify-between gap-8">
              <span class="text-gray-500">Animais ({{ qtdAnimaisVenda }} cab.):</span>
              <span class="font-medium text-green-700">{{ valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <div class="flex justify-between gap-8">
              <span class="text-gray-500">Frete {{ form.fretePagoPeloComprador ? '(comprador)' : '' }}:</span>
              <span>{{ (form.frete || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Actions -->
      <div v-if="!isEdit" class="flex gap-3 justify-end">
        <button type="button" @click="cancel" class="btn-secondary px-6">Cancelar</button>
        <button type="submit" :disabled="submitting || selectedIds.length === 0" class="btn-primary px-6">
          {{ submitting ? 'Salvando...' : 'Salvar Venda' }}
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
