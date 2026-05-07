<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { apiFetch } from '../../lib/api'

interface GrupoAgro {
  _id: string
  nome: string
  proprietario: { _id: string; nome: string } | null
  ativo: boolean
  createdAt: string
}

interface User {
  _id: string
  nome: string
}

const items = ref<GrupoAgro[]>([])
const loading = ref(false)
const error = ref('')

const filterNome  = ref('')
const filterAtivo = ref('')

const sortBy    = ref('createdAt')
const sortOrder = ref<'asc' | 'desc'>('desc')
const page  = ref(1)
const limit = ref(20)
const total = ref(0)
const totalPages   = computed(() => Math.ceil(total.value / limit.value))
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
watch(filterAtivo, () => { page.value = 1; fetchItems() })

let nomeTimer: ReturnType<typeof setTimeout> | null = null
watch(filterNome, () => {
  if (nomeTimer) clearTimeout(nomeTimer)
  nomeTimer = setTimeout(() => { page.value = 1; fetchItems() }, 400)
})

function clearFilters() { filterNome.value = ''; filterAtivo.value = ''; page.value = 1; fetchItems() }

async function fetchItems() {
  loading.value = true; error.value = ''
  try {
    const params = new URLSearchParams({ page: String(page.value), limit: String(limit.value), sortBy: sortBy.value, sortOrder: sortOrder.value })
    if (filterNome.value.trim()) params.set('nome', filterNome.value.trim())
    if (filterAtivo.value !== '') params.set('ativo', filterAtivo.value)
    const r = await apiFetch<{ data: GrupoAgro[]; total: number }>(`/grupos-agro?${params}`)
    items.value = r.data; total.value = r.total
  } catch (e: any) { error.value = e.message ?? 'Erro ao carregar grupos.' }
  finally { loading.value = false }
}

const proprietarios = ref<User[]>([])
async function fetchProprietarios() {
  try {
    const r = await apiFetch<{ data: User[] }>('/users?perfil=proprietario&limit=100')
    proprietarios.value = r.data
  } catch { /* ignore */ }
}

const showModal = ref(false)
const editingId = ref<string | null>(null)
const formNome = ref('')
const formProprietarioId = ref('')
const formError = ref('')
const formLoading = ref(false)

function openCreate() {
  editingId.value = null; formNome.value = ''; formProprietarioId.value = ''; formError.value = ''
  showModal.value = true
}

function openEdit(item: GrupoAgro) {
  editingId.value = item._id; formNome.value = item.nome
  formProprietarioId.value = item.proprietario?._id ?? ''; formError.value = ''
  showModal.value = true
}

function closeModal() { showModal.value = false }

async function saveForm() {
  formError.value = ''
  if (!formNome.value.trim()) { formError.value = 'Nome é obrigatório.'; return }
  if (!editingId.value && !formProprietarioId.value) { formError.value = 'Proprietário é obrigatório.'; return }
  formLoading.value = true
  try {
    if (editingId.value) {
      await apiFetch(`/grupos-agro/${editingId.value}`, { method: 'PATCH', body: JSON.stringify({ nome: formNome.value.trim() }) })
    } else {
      await apiFetch('/grupos-agro', { method: 'POST', body: JSON.stringify({ nome: formNome.value.trim(), proprietario: formProprietarioId.value }) })
    }
    closeModal(); fetchItems()
  } catch (e: any) { formError.value = e.message ?? 'Erro ao salvar.' }
  finally { formLoading.value = false }
}

const showDeleteModal = ref(false)
const deletingItem = ref<GrupoAgro | null>(null)
const deleteError = ref('')
const deleteLoading = ref(false)

function confirmDelete(item: GrupoAgro) { deletingItem.value = item; deleteError.value = ''; showDeleteModal.value = true }

async function doDelete() {
  if (!deletingItem.value) return
  deleteLoading.value = true; deleteError.value = ''
  try {
    await apiFetch(`/grupos-agro/${deletingItem.value._id}`, { method: 'DELETE' })
    showDeleteModal.value = false; fetchItems()
  } catch (e: any) { deleteError.value = e.message ?? 'Erro ao excluir.' }
  finally { deleteLoading.value = false }
}

function formatDate(d: string) { return new Date(d).toLocaleDateString('pt-BR') }

onMounted(() => { fetchItems(); fetchProprietarios() })
</script>

<template>
  <div class="p-6 max-w-5xl mx-auto space-y-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">Grupos Agro</h1>
        <p class="mt-1 text-sm text-gray-500">Gerencie os grupos do agronegócio.</p>
      </div>
      <button @click="openCreate"
        class="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg transition-colors">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        Novo Grupo
      </button>
    </div>

    <div class="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap gap-3">
      <input v-model="filterNome" type="text" placeholder="Buscar por nome..."
        class="flex-1 min-w-40 text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-green-500" />
      <select v-model="filterAtivo" class="text-sm border border-gray-200 rounded-lg px-3 py-1.5">
        <option value="">Todos</option>
        <option value="true">Ativos</option>
        <option value="false">Inativos</option>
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
            <th class="px-4 py-3 text-left font-medium">Proprietário</th>
            <th class="px-4 py-3 text-left font-medium">Status</th>
            <th class="px-4 py-3 text-left font-medium">
              <button @click="setSort('createdAt')" class="flex items-center gap-1">Criado {{ sortIcon('createdAt') }}</button>
            </th>
            <th class="px-4 py-3 text-right font-medium">Ações</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-if="loading"><td colspan="5" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
          <tr v-else-if="items.length === 0"><td colspan="5" class="px-4 py-8 text-center text-gray-400">Nenhum grupo encontrado.</td></tr>
          <tr v-for="item in items" :key="item._id" class="hover:bg-gray-50">
            <td class="px-4 py-3 font-medium text-gray-800">{{ item.nome }}</td>
            <td class="px-4 py-3 text-gray-600">{{ item.proprietario?.nome ?? '—' }}</td>
            <td class="px-4 py-3">
              <span :class="item.ativo ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'"
                class="text-xs px-2 py-0.5 rounded-full font-medium">{{ item.ativo ? 'Ativo' : 'Inativo' }}</span>
            </td>
            <td class="px-4 py-3 text-gray-500 text-xs">{{ formatDate(item.createdAt) }}</td>
            <td class="px-4 py-3 text-right">
              <div class="flex items-center justify-end gap-2">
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
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <h3 class="text-lg font-semibold text-gray-800">{{ editingId ? 'Editar Grupo' : 'Novo Grupo' }}</h3>
        <div class="space-y-3">
          <div v-if="formError" class="text-xs text-red-600 bg-red-50 rounded p-2">{{ formError }}</div>
          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Nome *</label>
            <input v-model="formNome" type="text" placeholder="Nome do grupo"
              class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-green-500" />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Proprietário *</label>
            <select v-model="formProprietarioId" :disabled="!!editingId"
              class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5 disabled:opacity-60">
              <option value="">Selecione o proprietário</option>
              <option v-for="u in proprietarios" :key="u._id" :value="u._id">{{ u.nome }}</option>
            </select>
          </div>
        </div>
        <div class="flex gap-3 justify-end">
          <button @click="closeModal" class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="saveForm" :disabled="formLoading"
            class="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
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
        <p class="text-sm text-gray-600">Deseja excluir o grupo <strong>{{ deletingItem?.nome }}</strong>? Esta ação não pode ser desfeita.</p>
        <div v-if="deleteError" class="mt-3 text-xs text-red-600 bg-red-50 rounded p-2">{{ deleteError }}</div>
        <div class="flex gap-3 justify-end mt-4">
          <button @click="showDeleteModal = false" class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="doDelete" :disabled="deleteLoading"
            class="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
            {{ deleteLoading ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
