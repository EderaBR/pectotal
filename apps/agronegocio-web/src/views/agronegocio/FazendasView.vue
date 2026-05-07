<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'
import { useFazendaDefaultStore } from '../../stores/fazendaDefault'

const defaultStore = useFazendaDefaultStore()

interface GrupoAgro { _id: string; nome: string }

const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']

interface EpocasClimaticas {
  aguas: number[]; seca: number[]; transicaoAguaSeca: number[]; transicaoSecaAgua: number[]
}
interface Fazenda {
  _id: string
  nome: string
  grupoAgro: { _id: string; nome: string } | null
  areaTotal?: number
  estado?: string
  cidade?: string
  epocasClimaticas?: EpocasClimaticas
  ativo: boolean
  createdAt: string
}

const router = useRouter()

const grupos = ref<GrupoAgro[]>([])
const filterGrupo = ref('')
const filterNome  = ref('')
const filterAtivo = ref('')

async function fetchGrupos() {
  try {
    const r = await apiFetch<{ data: GrupoAgro[] }>('/grupos-agro?ativo=true&limit=100')
    grupos.value = r.data
  } catch { /* ignore */ }
}

const items = ref<Fazenda[]>([])
const loading = ref(false)
const error = ref('')

const sortBy = ref('createdAt')
const sortOrder = ref<'asc' | 'desc'>('desc')
const page = ref(1)
const limit = ref(20)
const total = ref(0)
const totalPages = computed(() => Math.ceil(total.value / limit.value))
const visiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, page.value - 2); i <= Math.min(totalPages.value, page.value + 2); i++) pages.push(i)
  return pages
})

function setSort(field: string) {
  if (sortBy.value === field) sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
  else { sortBy.value = field; sortOrder.value = 'asc' }
  page.value = 1; fetchItems()
}
function sortIcon(field: string) { return sortBy.value === field ? (sortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function goPage(n: number) { page.value = n; fetchItems() }
watch(limit, () => { page.value = 1; fetchItems() })
watch([filterGrupo, filterAtivo], () => { page.value = 1; fetchItems() })

let nomeTimer: ReturnType<typeof setTimeout> | null = null
watch(filterNome, () => {
  if (nomeTimer) clearTimeout(nomeTimer)
  nomeTimer = setTimeout(() => { page.value = 1; fetchItems() }, 400)
})

function clearFilters() { filterNome.value = ''; filterGrupo.value = ''; filterAtivo.value = ''; page.value = 1; fetchItems() }

async function fetchItems() {
  loading.value = true; error.value = ''
  try {
    const params = new URLSearchParams({ page: String(page.value), limit: String(limit.value), sortBy: sortBy.value, sortOrder: sortOrder.value })
    if (filterGrupo.value) params.set('grupoAgro', filterGrupo.value)
    if (filterNome.value.trim()) params.set('nome', filterNome.value.trim())
    if (filterAtivo.value !== '') params.set('ativo', filterAtivo.value)
    const r = await apiFetch<{ data: Fazenda[]; total: number }>(`/fazendas?${params}`)
    items.value = r.data; total.value = r.total
  } catch (e: any) { error.value = e.message ?? 'Erro ao carregar fazendas.' }
  finally { loading.value = false }
}

const showModal = ref(false)
const editingId = ref<string | null>(null)
const formNome = ref('')
const formGrupoId = ref('')
const formAreaTotal = ref<number | ''>('')
const formEstado = ref('')
const formCidade = ref('')
const formError = ref('')
const formLoading = ref(false)

const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']
const EPOCAS_CONFIG = [
  { key: 'aguas',             label: 'Águas',            color: 'bg-blue-600 text-white border-blue-600' },
  { key: 'seca',              label: 'Seca',             color: 'bg-red-800 text-white border-red-800' },
  { key: 'transicaoAguaSeca', label: 'Trans. Água→Seca', color: 'bg-orange-400 text-white border-orange-400' },
  { key: 'transicaoSecaAgua', label: 'Trans. Seca→Água', color: 'bg-green-500 text-white border-green-500' },
] as const

const formEpocas = ref<EpocasClimaticas>({ aguas: [], seca: [], transicaoAguaSeca: [], transicaoSecaAgua: [] })

function epocaDoMes(mes: number): string | null {
  for (const e of EPOCAS_CONFIG) {
    if (formEpocas.value[e.key].includes(mes)) return e.key
  }
  return null
}

function toggleMes(epoca: keyof EpocasClimaticas, mes: number) {
  const arr = formEpocas.value[epoca]
  const idx = arr.indexOf(mes)
  if (idx >= 0) arr.splice(idx, 1)
  else arr.push(mes)
}

function openCreate() {
  editingId.value = null; formNome.value = ''; formGrupoId.value = ''
  formAreaTotal.value = ''; formEstado.value = ''; formCidade.value = ''; formError.value = ''
  formEpocas.value = { aguas: [], seca: [], transicaoAguaSeca: [], transicaoSecaAgua: [] }
  showModal.value = true
}

function openEdit(item: Fazenda) {
  editingId.value = item._id; formNome.value = item.nome
  formGrupoId.value = item.grupoAgro?._id ?? ''; formAreaTotal.value = item.areaTotal ?? ''
  formEstado.value = item.estado ?? ''; formCidade.value = item.cidade ?? ''; formError.value = ''
  formEpocas.value = {
    aguas:             [...(item.epocasClimaticas?.aguas ?? [])],
    seca:              [...(item.epocasClimaticas?.seca ?? [])],
    transicaoAguaSeca: [...(item.epocasClimaticas?.transicaoAguaSeca ?? [])],
    transicaoSecaAgua: [...(item.epocasClimaticas?.transicaoSecaAgua ?? [])],
  }
  showModal.value = true
}

function closeModal() { showModal.value = false }

async function saveForm() {
  formError.value = ''
  if (!formNome.value.trim()) { formError.value = 'Nome é obrigatório.'; return }
  if (!editingId.value && !formGrupoId.value) { formError.value = 'Grupo é obrigatório.'; return }
  formLoading.value = true
  try {
    const body: Record<string, any> = { nome: formNome.value.trim() }
    if (formAreaTotal.value !== '') body.areaTotal = Number(formAreaTotal.value)
    if (formEstado.value) body.estado = formEstado.value
    if (formCidade.value.trim()) body.cidade = formCidade.value.trim()
    body.epocasClimaticas = formEpocas.value
    if (editingId.value) {
      await apiFetch(`/fazendas/${editingId.value}`, { method: 'PATCH', body: JSON.stringify(body) })
    } else {
      body.grupoAgro = formGrupoId.value
      await apiFetch('/fazendas', { method: 'POST', body: JSON.stringify(body) })
    }
    closeModal(); fetchItems()
  } catch (e: any) { formError.value = e.message ?? 'Erro ao salvar.' }
  finally { formLoading.value = false }
}

const showDeleteModal = ref(false)
const deletingItem = ref<Fazenda | null>(null)
const deleteError = ref('')
const deleteLoading = ref(false)

function confirmDelete(item: Fazenda) { deletingItem.value = item; deleteError.value = ''; showDeleteModal.value = true }

async function doDelete() {
  if (!deletingItem.value) return
  deleteLoading.value = true; deleteError.value = ''
  try {
    await apiFetch(`/fazendas/${deletingItem.value._id}`, { method: 'DELETE' })
    showDeleteModal.value = false; fetchItems()
  } catch (e: any) { deleteError.value = e.message ?? 'Erro ao excluir.' }
  finally { deleteLoading.value = false }
}

function formatDate(d: string) { return new Date(d).toLocaleDateString('pt-BR') }
function formatArea(v?: number) { return v != null ? `${v.toLocaleString('pt-BR')} ha` : '—' }

onMounted(() => { fetchGrupos(); fetchItems() })
</script>

<template>
  <div class="p-6 max-w-6xl mx-auto space-y-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">Fazendas</h1>
        <p class="mt-1 text-sm text-gray-500">Gerencie as fazendas do agronegócio.</p>
      </div>
      <button @click="openCreate"
        class="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        Nova Fazenda
      </button>
    </div>

    <div class="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap gap-3">
      <input v-model="filterNome" type="text" placeholder="Buscar por nome..."
        class="flex-1 min-w-40 text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-green-500" />
      <select v-model="filterGrupo" class="text-sm border border-gray-200 rounded-lg px-3 py-1.5">
        <option value="">Todos os grupos</option>
        <option v-for="g in grupos" :key="g._id" :value="g._id">{{ g.nome }}</option>
      </select>
      <select v-model="filterAtivo" class="text-sm border border-gray-200 rounded-lg px-3 py-1.5">
        <option value="">Todos</option>
        <option value="true">Ativas</option>
        <option value="false">Inativas</option>
      </select>
      <button @click="clearFilters" class="text-sm text-gray-500 hover:text-gray-700 px-2">Limpar</button>
    </div>

    <div v-if="error" class="text-sm text-red-600 bg-red-50 rounded-lg p-3">{{ error }}</div>

    <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
          <tr>
            <th class="px-4 py-3 text-left font-medium">
              <button @click="setSort('nome')" class="flex items-center gap-1">Nome {{ sortIcon('nome') }}</button>
            </th>
            <th class="px-4 py-3 text-left font-medium">Grupo</th>
            <th class="px-4 py-3 text-left font-medium">Estado</th>
            <th class="px-4 py-3 text-left font-medium">Cidade</th>
            <th class="px-4 py-3 text-left font-medium">Área Total</th>
            <th class="px-4 py-3 text-left font-medium">Status</th>
            <th class="px-4 py-3 text-left font-medium">
              <button @click="setSort('createdAt')" class="flex items-center gap-1">Criado {{ sortIcon('createdAt') }}</button>
            </th>
            <th class="px-4 py-3 text-center font-medium" title="Fazenda padrão">★</th>
            <th class="px-4 py-3 text-right font-medium">Ações</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-if="loading"><td colspan="9" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
          <tr v-else-if="items.length === 0"><td colspan="9" class="px-4 py-8 text-center text-gray-400">Nenhuma fazenda encontrada.</td></tr>
          <tr v-for="item in items" :key="item._id" class="hover:bg-gray-50 cursor-pointer"
            @click="router.push(`/agronegocio/fazendas/${item._id}`)">
            <td class="px-4 py-3 font-medium text-gray-800">{{ item.nome }}</td>
            <td class="px-4 py-3 text-gray-600">{{ item.grupoAgro?.nome ?? '—' }}</td>
            <td class="px-4 py-3 text-gray-600">{{ item.estado || '—' }}</td>
            <td class="px-4 py-3 text-gray-600">{{ item.cidade || '—' }}</td>
            <td class="px-4 py-3 text-gray-600">{{ formatArea(item.areaTotal) }}</td>
            <td class="px-4 py-3">
              <span :class="item.ativo ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'"
                class="text-xs px-2 py-0.5 rounded-full font-medium">{{ item.ativo ? 'Ativo' : 'Inativo' }}</span>
            </td>
            <td class="px-4 py-3 text-gray-500 text-xs">{{ formatDate(item.createdAt) }}</td>
            <td class="px-4 py-3 text-center" @click.stop>
              <button
                @click="defaultStore.defaultFazendaId === item._id ? defaultStore.clearDefault() : defaultStore.setDefault(item._id, item.nome)"
                :title="defaultStore.defaultFazendaId === item._id ? 'Remover como padrão' : 'Definir como fazenda padrão'"
                :class="defaultStore.defaultFazendaId === item._id ? 'text-yellow-400 hover:text-gray-400' : 'text-gray-300 hover:text-yellow-400'"
                class="text-base transition-colors">★</button>
            </td>
            <td class="px-4 py-3" @click.stop>
              <div class="flex items-center justify-end gap-2">
                <button @click="router.push(`/agronegocio/fazendas/${item._id}`)" class="text-xs text-green-600 hover:underline">Ver</button>
                <button @click="openEdit(item)" class="text-xs px-2 py-1 bg-gray-100 text-gray-600 hover:bg-gray-200 rounded">Editar</button>
                <button @click="confirmDelete(item)" class="text-xs px-2 py-1 text-red-600 hover:bg-red-50 rounded">Excluir</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      <div class="px-4 py-3 border-t border-gray-100 flex items-center justify-between gap-4 flex-wrap">
        <div class="flex items-center gap-3 text-sm text-gray-600">
          <span>{{ total }} registro(s)</span>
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

  <!-- Create/Edit Modal -->
  <Teleport to="body">
    <div v-if="showModal" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50" @click="closeModal" />
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <h3 class="text-lg font-semibold text-gray-800">{{ editingId ? 'Editar Fazenda' : 'Nova Fazenda' }}</h3>
        <div class="space-y-3">
          <div v-if="formError" class="text-xs text-red-600 bg-red-50 rounded p-2">{{ formError }}</div>
          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Nome *</label>
            <input v-model="formNome" type="text" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-green-500" />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Grupo *</label>
            <select v-model="formGrupoId" :disabled="!!editingId" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5 disabled:opacity-60">
              <option value="">Selecione o grupo</option>
              <option v-for="g in grupos" :key="g._id" :value="g._id">{{ g.nome }}</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Área Total (ha)</label>
            <input v-model.number="formAreaTotal" type="number" step="0.01" min="0" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-green-500" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-gray-500 mb-1">Estado</label>
              <select v-model="formEstado" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5">
                <option value="">Selecione</option>
                <option v-for="uf in UFS" :key="uf" :value="uf">{{ uf }}</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-500 mb-1">Cidade</label>
              <input v-model="formCidade" type="text" placeholder="Ex: Cuiabá" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-green-500" />
            </div>
          </div>
        </div>

        <!-- Épocas Climáticas -->
        <div class="pt-2">
          <p class="text-xs font-medium text-gray-600 mb-2">Épocas Climáticas <span class="text-gray-400 font-normal">(clique nos meses para classificar)</span></p>
          <div class="space-y-2">
            <div v-for="ep in EPOCAS_CONFIG" :key="ep.key" class="flex items-center gap-2">
              <span class="text-xs text-gray-500 w-32 shrink-0">{{ ep.label }}</span>
              <div class="flex gap-1 flex-wrap">
                <button
                  v-for="(mLabel, idx) in MESES"
                  :key="idx + 1"
                  type="button"
                  @click="toggleMes(ep.key, idx + 1)"
                  :class="[
                    'px-1.5 py-0.5 rounded text-xs border transition-colors',
                    formEpocas[ep.key].includes(idx + 1)
                      ? ep.color
                      : epocaDoMes(idx + 1) !== null
                        ? 'bg-white text-gray-300 border-gray-100'
                        : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400',
                  ]"
                >{{ mLabel }}</button>
              </div>
            </div>
          </div>
        </div>

        <div class="flex gap-3 justify-end">
          <button @click="closeModal" class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="saveForm" :disabled="formLoading" class="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
            {{ formLoading ? 'Salvando...' : 'Salvar' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- Delete Confirm Modal -->
  <Teleport to="body">
    <div v-if="showDeleteModal" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50" @click="showDeleteModal = false" />
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <h3 class="text-lg font-semibold text-gray-800 mb-2">Confirmar Exclusão</h3>
        <p class="text-sm text-gray-600">Deseja excluir a fazenda <strong>{{ deletingItem?.nome }}</strong>? Esta ação não pode ser desfeita.</p>
        <div v-if="deleteError" class="mt-3 text-xs text-red-600 bg-red-50 rounded p-2">{{ deleteError }}</div>
        <div class="flex gap-3 justify-end mt-4">
          <button @click="showDeleteModal = false" class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="doDelete" :disabled="deleteLoading" class="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
            {{ deleteLoading ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
