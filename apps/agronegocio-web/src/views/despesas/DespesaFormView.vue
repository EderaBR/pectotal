<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'
import { useAuthStore } from '../../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const editId = route.params.id as string | undefined
const isEdit = !!editId

interface Categoria { _id: string; nome: string }
interface Fazenda { _id: string; nome: string }
interface EstoqueItem { _id: string; nome: string; natureza: string; unidade: string; custoMedioUnitario: number }

const categorias = ref<Categoria[]>([])
const fazendas = ref<Fazenda[]>([])
const estoqueItens = ref<EstoqueItem[]>([])

const form = ref({
  dataTransacao: new Date().toISOString().slice(0, 10),
  categoriaId: '',
  fornecedor: '',
  valorTotal: '',
  descricao: '',
  formaPagamento: 'pix',
  fazendaId: '',
})

interface ItemRow { estoqueItemId: string; quantidade: number; custoUnitario: number }
const itensEstoque = ref<ItemRow[]>([])
const estoqueProcessado = ref(false)

const saving = ref(false)
const error = ref<string | null>(null)

const isProprietario = computed(() => auth.user?.isAdmin || auth.user?.perfil === 'proprietario')
const custoTotalItens = computed(() =>
  itensEstoque.value.reduce((s, r) => s + r.quantidade * r.custoUnitario, 0)
)

function addItemRow() {
  itensEstoque.value.push({ estoqueItemId: '', quantidade: 1, custoUnitario: 0 })
}

function removeItemRow(i: number) {
  itensEstoque.value.splice(i, 1)
}

function itemLabel(id: string) {
  const it = estoqueItens.value.find(e => e._id === id)
  return it ? `${it.nome} (${it.unidade})` : id
}

// When a new item is selected pre-fill cost from weighted average
function onItemSelect(row: ItemRow) {
  const it = estoqueItens.value.find(e => e._id === row.estoqueItemId)
  if (it && it.custoMedioUnitario > 0) row.custoUnitario = it.custoMedioUnitario
}

async function loadEstoqueItens(fazendaId: string) {
  if (!fazendaId) { estoqueItens.value = []; return }
  try {
    const res = await apiFetch<{ data: EstoqueItem[] }>(`/estoque-agro?fazendaId=${fazendaId}&ativo=true&limit=200`)
    estoqueItens.value = res.data ?? []
  } catch { estoqueItens.value = [] }
}

watch(() => form.value.fazendaId, (id) => {
  itensEstoque.value = []
  loadEstoqueItens(id)
})

async function loadSelects() {
  try {
    const [cats, fazRes] = await Promise.all([
      apiFetch<any>('/despesas/categorias'),
      apiFetch<{ data: Fazenda[] }>('/fazendas?limit=200'),
    ])
    categorias.value = Array.isArray(cats) ? cats : (cats.data ?? [])
    fazendas.value = fazRes.data ?? []
  } catch { /* ignore */ }
}

async function loadEdit() {
  if (!editId) return
  try {
    const d = await apiFetch<any>(`/despesas/${editId}`)
    form.value = {
      dataTransacao: d.dataTransacao?.slice(0, 10) ?? '',
      categoriaId:   d.categoriaId?._id ?? d.categoriaId ?? '',
      fornecedor:    d.fornecedor ?? '',
      valorTotal:    String(d.valorTotal ?? ''),
      descricao:     d.descricao ?? '',
      formaPagamento: d.formaPagamento ?? 'pix',
      fazendaId:     d.centroCusto?.tipo === 'fazenda' ? String(d.centroCusto.entidadeId) : '',
    }
    estoqueProcessado.value = d.estoqueProcessado ?? false
    if (form.value.fazendaId) await loadEstoqueItens(form.value.fazendaId)
    if (d.itensEstoque?.length) {
      itensEstoque.value = d.itensEstoque.map((it: any) => ({
        estoqueItemId: String(it.estoqueItemId),
        quantidade: it.quantidade,
        custoUnitario: it.custoUnitario,
      }))
    }
  } catch (e: any) { error.value = e.message }
}

async function save() {
  if (!form.value.categoriaId) { error.value = 'Selecione a categoria.'; return }
  if (!form.value.valorTotal || isNaN(Number(form.value.valorTotal))) { error.value = 'Valor inválido.'; return }
  // Validate itens
  for (const row of itensEstoque.value) {
    if (!row.estoqueItemId) { error.value = 'Selecione o item de estoque em todas as linhas.'; return }
    if (row.quantidade <= 0) { error.value = 'Quantidade deve ser maior que zero.'; return }
  }

  saving.value = true; error.value = null
  try {
    const body: Record<string, any> = {
      dataTransacao:  form.value.dataTransacao,
      categoriaId:    form.value.categoriaId,
      fornecedor:     form.value.fornecedor || undefined,
      valorTotal:     Number(form.value.valorTotal),
      descricao:      form.value.descricao,
      formaPagamento: form.value.formaPagamento,
    }
    if (form.value.fazendaId) {
      body.centroCusto = { tipo: 'fazenda', entidadeId: form.value.fazendaId }
    }
    if (itensEstoque.value.length > 0 && !estoqueProcessado.value) {
      body.itensEstoque = itensEstoque.value.map(r => ({
        estoqueItemId: r.estoqueItemId,
        quantidade:    r.quantidade,
        custoUnitario: r.custoUnitario,
      }))
    }

    if (isEdit) {
      await apiFetch(`/despesas/${editId}`, { method: 'PATCH', body: JSON.stringify(body) })
    } else {
      await apiFetch('/despesas', { method: 'POST', body: JSON.stringify(body) })
    }
    router.push('/despesas')
  } catch (e: any) { error.value = e.message }
  finally { saving.value = false }
}

onMounted(async () => {
  await loadSelects()
  if (isEdit) await loadEdit()
})
</script>

<template>
  <div class="p-6 max-w-2xl mx-auto space-y-6">
    <div class="flex items-center gap-4">
      <button @click="router.push('/despesas')" class="text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18"/>
        </svg>
        Voltar
      </button>
      <div>
        <h1 class="text-2xl font-bold text-gray-900">{{ isEdit ? 'Editar Despesa' : 'Nova Despesa' }}</h1>
        <p class="text-sm text-gray-500 mt-0.5">Agronegócio</p>
      </div>
    </div>

    <div v-if="isProprietario" class="text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg p-3">
      Como proprietário, sua despesa será aprovada automaticamente.
    </div>

    <div v-if="error" class="text-sm text-red-600 bg-red-50 rounded-lg p-3">{{ error }}</div>

    <!-- Dados Gerais -->
    <div class="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
      <h2 class="font-semibold text-gray-800">Dados Gerais</h2>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">Data da Transação *</label>
          <input v-model="form.dataTransacao" type="date" class="input-field w-full" />
        </div>
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">Categoria *</label>
          <select v-model="form.categoriaId" class="input-field w-full">
            <option value="">Selecione...</option>
            <option v-for="c in categorias" :key="c._id" :value="c._id">{{ c.nome }}</option>
          </select>
        </div>
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">Fornecedor</label>
          <input v-model="form.fornecedor" type="text" class="input-field w-full" />
        </div>
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">Valor Total (R$) *</label>
          <input v-model="form.valorTotal" type="number" step="0.01" min="0" class="input-field w-full" />
        </div>
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">Forma de Pagamento</label>
          <select v-model="form.formaPagamento" class="input-field w-full">
            <option value="pix">PIX</option>
            <option value="cartao_corporativo">Cartão Corporativo</option>
            <option value="cartao_pessoal">Cartão Pessoal</option>
            <option value="dinheiro">Dinheiro</option>
            <option value="outro">Outro</option>
          </select>
        </div>
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">Fazenda</label>
          <select v-model="form.fazendaId" class="input-field w-full" :disabled="isEdit && estoqueProcessado">
            <option value="">— Nenhuma —</option>
            <option v-for="f in fazendas" :key="f._id" :value="f._id">{{ f.nome }}</option>
          </select>
        </div>
      </div>
      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Descrição</label>
        <textarea v-model="form.descricao" rows="2" class="input-field w-full resize-none"></textarea>
      </div>
    </div>

    <!-- Itens de Estoque -->
    <div v-if="form.fazendaId" class="bg-white rounded-xl border border-gray-200 p-6 space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="font-semibold text-gray-800">Itens de Estoque</h2>
          <p class="text-xs text-gray-400 mt-0.5">Informe os itens comprados nesta despesa para atualizar o estoque automaticamente.</p>
        </div>
        <div v-if="estoqueProcessado" class="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-2 py-1">
          Estoque já atualizado
        </div>
      </div>

      <div v-if="estoqueProcessado && itensEstoque.length > 0" class="border border-gray-100 rounded-lg overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-xs text-gray-500 border-b">
            <tr>
              <th class="px-3 py-2 text-left font-medium">Item</th>
              <th class="px-3 py-2 text-right font-medium">Qtd</th>
              <th class="px-3 py-2 text-right font-medium">Custo Unit.</th>
              <th class="px-3 py-2 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="row in itensEstoque" :key="row.estoqueItemId" class="hover:bg-gray-50">
              <td class="px-3 py-2">{{ itemLabel(row.estoqueItemId) }}</td>
              <td class="px-3 py-2 text-right">{{ row.quantidade }}</td>
              <td class="px-3 py-2 text-right">{{ row.custoUnitario.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</td>
              <td class="px-3 py-2 text-right font-medium">{{ (row.quantidade * row.custoUnitario).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-else>
        <div v-if="itensEstoque.length > 0" class="border border-gray-100 rounded-lg overflow-hidden mb-3">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-xs text-gray-500 border-b">
              <tr>
                <th class="px-3 py-2 text-left font-medium">Item de Estoque</th>
                <th class="px-3 py-2 text-right font-medium w-28">Quantidade</th>
                <th class="px-3 py-2 text-right font-medium w-32">Custo Unit. (R$)</th>
                <th class="px-3 py-2 text-right font-medium w-32">Total</th>
                <th class="px-3 py-2 w-8"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="(row, i) in itensEstoque" :key="i">
                <td class="px-3 py-2">
                  <select v-model="row.estoqueItemId" @change="onItemSelect(row)" class="input-field w-full text-xs">
                    <option value="">Selecione...</option>
                    <option v-for="it in estoqueItens" :key="it._id" :value="it._id">
                      {{ it.nome }} ({{ it.unidade }})
                    </option>
                  </select>
                </td>
                <td class="px-3 py-2">
                  <input v-model.number="row.quantidade" type="number" min="0.001" step="0.001" class="input-field w-full text-right text-xs" />
                </td>
                <td class="px-3 py-2">
                  <input v-model.number="row.custoUnitario" type="number" min="0" step="0.01" class="input-field w-full text-right text-xs" />
                </td>
                <td class="px-3 py-2 text-right text-gray-700 font-medium text-xs">
                  {{ (row.quantidade * row.custoUnitario).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}
                </td>
                <td class="px-3 py-2">
                  <button type="button" @click="removeItemRow(i)" class="text-gray-300 hover:text-red-500">✕</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="flex items-center justify-between">
          <button type="button" @click="addItemRow"
            class="text-sm text-green-600 hover:text-green-700 font-medium flex items-center gap-1">
            + Adicionar item
          </button>
          <span v-if="itensEstoque.length > 0" class="text-sm text-gray-500">
            Total itens: <span class="font-semibold text-gray-800">{{ custoTotalItens.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
          </span>
        </div>

        <p v-if="itensEstoque.length === 0" class="text-xs text-gray-400">
          Nenhum item adicionado. Clique em "+ Adicionar item" para vincular compras ao estoque.
        </p>
      </div>
    </div>

    <div class="flex gap-3 justify-end">
      <button @click="router.push('/despesas')"
        class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
      <button @click="save" :disabled="saving"
        class="px-6 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
        {{ saving ? 'Salvando...' : 'Salvar' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.input-field { @apply border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500; }
</style>
