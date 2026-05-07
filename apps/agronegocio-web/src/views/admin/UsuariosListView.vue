<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { apiFetch } from '../../lib/api'

const UF_VALUES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']
const PERFIS = ['proprietario', 'gestor', 'operacional', 'tecnico'] as const
type Perfil = typeof PERFIS[number]

const PERFIL_LABEL: Record<Perfil, string> = {
  proprietario: 'Proprietário',
  gestor: 'Gestor',
  operacional: 'Operacional',
  tecnico: 'Técnico',
}
const PERFIL_COLOR: Record<Perfil, string> = {
  proprietario: 'bg-purple-100 text-purple-700',
  gestor: 'bg-blue-100 text-blue-700',
  operacional: 'bg-emerald-100 text-emerald-700',
  tecnico: 'bg-yellow-100 text-yellow-700',
}

interface BuUser {
  _id: string
  userId: string
  nome: string
  email: string
  perfil: Perfil
  ativo: boolean
  isAdmin: boolean
  createdAt: string
  cpfCnpj?: string
  tipoPessoa?: string
  ddd?: string
  telefone?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  cep?: string
}
interface ListResult { data: BuUser[]; total: number; page: number; limit: number }

const users    = ref<BuUser[]>([])
const total    = ref(0)
const loading  = ref(false)
const error    = ref<string | null>(null)

const filterAtivo  = ref<'' | 'true' | 'false'>('')
const filterPerfil = ref<'' | Perfil>('')
const filterSearch = ref('')
const sortBy       = ref('nome')
const sortOrder    = ref<'asc' | 'desc'>('asc')
const page         = ref(1)
const limit        = ref(20)
const totalPages   = computed(() => Math.ceil(total.value / limit.value))
const visiblePages = computed(() => {
  const pages: number[] = []
  for (let i = Math.max(1, page.value - 2); i <= Math.min(totalPages.value, page.value + 2); i++) pages.push(i)
  return pages
})

function sortIcon(field: string) { return sortBy.value === field ? (sortOrder.value === 'asc' ? '↑' : '↓') : '↕' }
function setSort(field: string) {
  if (sortBy.value === field) sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
  else { sortBy.value = field; sortOrder.value = 'asc' }
  page.value = 1; fetchUsers()
}
function goPage(n: number) { page.value = n; fetchUsers() }
watch(limit, () => { page.value = 1; fetchUsers() })

let searchTimer: ReturnType<typeof setTimeout>
watch(filterSearch, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { page.value = 1; fetchUsers() }, 400)
})
watch([filterAtivo, filterPerfil], () => { page.value = 1; fetchUsers() }, { immediate: true })

async function fetchUsers() {
  loading.value = true; error.value = null
  try {
    const q = new URLSearchParams({ page: String(page.value), limit: String(limit.value), sortBy: sortBy.value, sortOrder: sortOrder.value })
    if (filterAtivo.value !== '') q.set('ativo', filterAtivo.value)
    if (filterPerfil.value !== '') q.set('perfil', filterPerfil.value)
    if (filterSearch.value.trim()) q.set('search', filterSearch.value.trim())
    const res = await apiFetch<ListResult>(`/users?${q}`)
    users.value = res.data
    total.value = res.total
  } catch (err: any) { error.value = err.message }
  finally { loading.value = false }
}

function clearFilters() { filterAtivo.value = ''; filterPerfil.value = ''; filterSearch.value = '' }

// ─── Create / Edit modal ──────────────────────────────────────────────────────
const showModal   = ref(false)
const saving      = ref(false)
const loadingUser = ref(false)
const formError   = ref<string | null>(null)
const editUserId  = ref<string | null>(null)

const emptyForm = () => ({
  nome: '', email: '', senha: '',
  perfil: 'gestor' as Perfil,
  ativo: true,
  cpfCnpj: '', tipoPessoa: '' as '' | 'FISICA' | 'JURIDICA',
  ddd: '', telefone: '',
  endereco: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cep: '',
})
const form = ref(emptyForm())

function openNew() {
  editUserId.value = null
  form.value = emptyForm()
  formError.value = null; showModal.value = true
}

async function openEdit(u: BuUser) {
  editUserId.value = u.userId
  form.value = emptyForm()
  formError.value = null; showModal.value = true
  loadingUser.value = true
  try {
    const full = await apiFetch<BuUser>(`/users/${u.userId}`)
    form.value = {
      nome: full.nome ?? '', email: full.email ?? '', senha: '',
      perfil: full.perfil ?? 'gestor',
      ativo: full.ativo ?? true,
      cpfCnpj: full.cpfCnpj ?? '', tipoPessoa: (full.tipoPessoa as any) ?? '',
      ddd: full.ddd ?? '', telefone: full.telefone ?? '',
      endereco: full.endereco ?? '', numero: full.numero ?? '',
      complemento: full.complemento ?? '', bairro: full.bairro ?? '',
      cidade: full.cidade ?? '', uf: full.uf ?? '', cep: full.cep ?? '',
    }
  } catch (e: any) { formError.value = e.message }
  finally { loadingUser.value = false }
}

async function save() {
  if (!form.value.nome.trim()) { formError.value = 'Nome obrigatório'; return }
  if (!form.value.email.trim()) { formError.value = 'Email obrigatório'; return }
  if (!editUserId.value && !form.value.senha.trim()) { formError.value = 'Senha obrigatória para novo usuário (deixe em branco se o usuário já existe no sistema)'; return }
  saving.value = true; formError.value = null
  try {
    const body: any = {
      nome: form.value.nome, email: form.value.email, perfil: form.value.perfil,
      ativo: form.value.ativo,
      cpfCnpj: form.value.cpfCnpj || undefined, tipoPessoa: form.value.tipoPessoa || undefined,
      ddd: form.value.ddd || undefined, telefone: form.value.telefone || undefined,
      endereco: form.value.endereco || undefined, numero: form.value.numero || undefined,
      complemento: form.value.complemento || undefined, bairro: form.value.bairro || undefined,
      cidade: form.value.cidade || undefined, uf: form.value.uf || undefined, cep: form.value.cep || undefined,
    }
    if (form.value.senha.trim()) body.senha = form.value.senha
    if (editUserId.value) {
      await apiFetch(`/users/${editUserId.value}`, { method: 'PATCH', body: JSON.stringify(body) })
    } else {
      await apiFetch('/users', { method: 'POST', body: JSON.stringify(body) })
    }
    showModal.value = false; await fetchUsers()
  } catch (e: any) { formError.value = e.message }
  finally { saving.value = false }
}

async function toggleAtivo(u: BuUser) {
  try {
    await apiFetch(`/users/${u.userId}`, { method: 'PATCH', body: JSON.stringify({ ativo: !u.ativo }) })
    u.ativo = !u.ativo
  } catch (e: any) { error.value = e.message }
}

// ─── Remove modal ─────────────────────────────────────────────────────────────
const removeTarget = ref<BuUser | null>(null)
const removing = ref(false)

async function confirmRemove() {
  if (!removeTarget.value) return
  removing.value = true
  try {
    await apiFetch(`/users/${removeTarget.value.userId}`, { method: 'DELETE' })
    removeTarget.value = null
    await fetchUsers()
  } catch (e: any) { error.value = e.message }
  finally { removing.value = false }
}

function fmtDate(d: string) { return new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) }
</script>

<template>
  <div class="p-6 max-w-5xl mx-auto space-y-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">Usuários — Agronegócio</h1>
        <p class="mt-1 text-sm text-gray-500">Membros com acesso a esta unidade de negócio.</p>
      </div>
      <button @click="openNew"
        class="px-4 py-2 bg-emerald-600 text-white text-sm rounded-lg hover:bg-emerald-700 flex items-center gap-2">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
        Novo Usuário
      </button>
    </div>

    <!-- Filters -->
    <div class="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap gap-3">
      <input v-model="filterSearch" type="text" placeholder="Buscar por nome ou email..."
        class="flex-1 min-w-48 text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
      <select v-model="filterPerfil" class="text-sm border border-gray-200 rounded-lg px-3 py-1.5">
        <option value="">Todos os perfis</option>
        <option v-for="p in PERFIS" :key="p" :value="p">{{ PERFIL_LABEL[p] }}</option>
      </select>
      <select v-model="filterAtivo" class="text-sm border border-gray-200 rounded-lg px-3 py-1.5">
        <option value="">Todos</option>
        <option value="true">Ativos</option>
        <option value="false">Inativos</option>
      </select>
      <button @click="clearFilters" class="text-sm text-gray-500 hover:text-gray-700">Limpar</button>
    </div>

    <div v-if="error" class="text-sm text-red-600 bg-red-50 rounded-lg p-3">{{ error }}</div>

    <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
          <tr>
            <th class="px-4 py-3 text-left font-medium">
              <button @click="setSort('nome')" class="flex items-center gap-1">Nome {{ sortIcon('nome') }}</button>
            </th>
            <th class="px-4 py-3 text-left font-medium">Email</th>
            <th class="px-4 py-3 text-left font-medium">
              <button @click="setSort('perfil')" class="flex items-center gap-1">Perfil {{ sortIcon('perfil') }}</button>
            </th>
            <th class="px-4 py-3 text-left font-medium">
              <button @click="setSort('createdAt')" class="flex items-center gap-1">Adicionado {{ sortIcon('createdAt') }}</button>
            </th>
            <th class="px-4 py-3 text-left font-medium">Status</th>
            <th class="px-4 py-3 text-right font-medium">Ações</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-if="loading"><td colspan="6" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
          <tr v-else-if="!users.length"><td colspan="6" class="px-4 py-8 text-center text-gray-400">Nenhum usuário encontrado.</td></tr>
          <tr v-for="u in users" :key="u._id" class="hover:bg-gray-50">
            <td class="px-4 py-3 font-medium text-gray-800">
              {{ u.nome }}
              <span v-if="u.isAdmin" class="ml-1 text-xs px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">Admin</span>
            </td>
            <td class="px-4 py-3 text-gray-600">{{ u.email }}</td>
            <td class="px-4 py-3">
              <span :class="PERFIL_COLOR[u.perfil] ?? 'bg-gray-100 text-gray-600'"
                class="text-xs px-2 py-0.5 rounded-full font-medium">
                {{ PERFIL_LABEL[u.perfil] ?? u.perfil }}
              </span>
            </td>
            <td class="px-4 py-3 text-gray-500 text-xs">{{ fmtDate(u.createdAt) }}</td>
            <td class="px-4 py-3">
              <span :class="u.ativo ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'"
                class="text-xs px-2 py-0.5 rounded-full font-medium">
                {{ u.ativo ? 'Ativo' : 'Inativo' }}
              </span>
            </td>
            <td class="px-4 py-3 text-right">
              <div class="flex items-center justify-end gap-2">
                <button @click="openEdit(u)" class="text-xs px-2 py-1 bg-gray-100 text-gray-600 hover:bg-gray-200 rounded">Editar</button>
                <button @click="toggleAtivo(u)" :class="u.ativo ? 'text-red-600 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'"
                  class="text-xs px-2 py-1 rounded">{{ u.ativo ? 'Desativar' : 'Ativar' }}</button>
                <button @click="removeTarget = u" class="text-xs px-2 py-1 text-red-500 hover:bg-red-50 rounded">Remover</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      <div class="px-4 py-3 border-t border-gray-100 flex items-center justify-between gap-4 flex-wrap">
        <div class="flex items-center gap-3 text-sm text-gray-600">
          <span>{{ total }} usuário{{ total !== 1 ? 's' : '' }}</span>
          <select v-model="limit" class="text-sm border border-gray-200 rounded px-2 py-1">
            <option :value="10">10</option><option :value="20">20</option><option :value="50">50</option>
          </select>
        </div>
        <div class="flex items-center gap-1">
          <button @click="goPage(1)" :disabled="page <= 1" class="px-2 py-1 text-sm rounded disabled:opacity-40 hover:bg-gray-100">«</button>
          <button @click="goPage(page - 1)" :disabled="page <= 1" class="px-2 py-1 text-sm rounded disabled:opacity-40 hover:bg-gray-100">‹</button>
          <button v-for="p in visiblePages" :key="p" @click="goPage(p)"
            :class="p === page ? 'bg-emerald-600 text-white' : 'hover:bg-gray-100 text-gray-600'"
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
      <div class="absolute inset-0 bg-black/50" @click="showModal = false"></div>
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <h3 class="text-lg font-semibold text-gray-800">{{ editUserId ? 'Editar Usuário' : 'Novo Usuário' }}</h3>

        <div v-if="loadingUser" class="py-8 text-center text-sm text-gray-400">Carregando dados...</div>

        <template v-else>
          <!-- Acesso -->
          <div>
            <p class="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Acesso</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="sm:col-span-2">
                <label class="block text-xs font-medium text-gray-500 mb-1">Nome *</label>
                <input v-model="form.nome" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">Email *</label>
                <input v-model="form.email" type="email" :disabled="!!editUserId"
                  class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5 disabled:bg-gray-50 disabled:text-gray-400" />
              </div>
              <div v-if="!editUserId">
                <label class="block text-xs font-medium text-gray-500 mb-1">
                  Senha <span class="text-gray-400">(deixe em branco se o usuário já existe no sistema)</span>
                </label>
                <input v-model="form.senha" type="password" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">Perfil *</label>
                <select v-model="form.perfil" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5">
                  <option v-for="p in PERFIS" :key="p" :value="p">{{ PERFIL_LABEL[p] }}</option>
                </select>
              </div>
              <div class="flex items-center gap-2 pt-4">
                <label class="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" v-model="form.ativo" class="rounded" />Ativo
                </label>
              </div>
            </div>
          </div>

          <!-- Identidade -->
          <div>
            <p class="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Identidade</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">CPF / CNPJ</label>
                <input v-model="form.cpfCnpj" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" placeholder="Somente números" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">Tipo de Pessoa</label>
                <select v-model="form.tipoPessoa" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5">
                  <option value="">—</option>
                  <option value="FISICA">Física</option>
                  <option value="JURIDICA">Jurídica</option>
                </select>
              </div>
            </div>
          </div>

          <!-- Contato -->
          <div>
            <p class="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Contato</p>
            <div class="grid grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">DDD</label>
                <input v-model="form.ddd" maxlength="2" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" placeholder="11" />
              </div>
              <div class="col-span-2">
                <label class="block text-xs font-medium text-gray-500 mb-1">Telefone</label>
                <input v-model="form.telefone" maxlength="9" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" placeholder="999999999" />
              </div>
            </div>
          </div>

          <!-- Endereço -->
          <div>
            <p class="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Endereço</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="sm:col-span-2">
                <label class="block text-xs font-medium text-gray-500 mb-1">Logradouro</label>
                <input v-model="form.endereco" maxlength="100" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">Número</label>
                <input v-model="form.numero" maxlength="10" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">Complemento</label>
                <input v-model="form.complemento" maxlength="30" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">Bairro</label>
                <input v-model="form.bairro" maxlength="60" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">CEP</label>
                <input v-model="form.cep" maxlength="8" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" placeholder="Somente números" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">Cidade</label>
                <input v-model="form.cidade" maxlength="60" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-500 mb-1">UF</label>
                <select v-model="form.uf" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-1.5">
                  <option value="">—</option>
                  <option v-for="uf in UF_VALUES" :key="uf" :value="uf">{{ uf }}</option>
                </select>
              </div>
            </div>
          </div>
        </template>

        <div v-if="formError" class="text-xs text-red-600 bg-red-50 rounded p-2">{{ formError }}</div>

        <div class="flex gap-3 justify-end pt-2 border-t border-gray-100">
          <button @click="showModal = false" class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="save" :disabled="saving || loadingUser" class="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">
            {{ saving ? 'Salvando...' : 'Salvar' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- Remove confirmation modal -->
  <Teleport to="body">
    <div v-if="removeTarget" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50" @click="removeTarget = null"></div>
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <h3 class="text-lg font-semibold text-gray-800">Remover do Agronegócio</h3>
        <p class="text-sm text-gray-600">
          Tem certeza que deseja remover <strong>{{ removeTarget.nome }}</strong> desta unidade de negócio?
          O usuário não perderá o acesso a outras BUs.
        </p>
        <div class="flex gap-3 justify-end pt-2 border-t border-gray-100">
          <button @click="removeTarget = null" class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="confirmRemove" :disabled="removing" class="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
            {{ removing ? 'Removendo...' : 'Remover' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
