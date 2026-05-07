<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'

const route = useRoute()
const router = useRouter()
const id = route.params.id as string

interface Fazenda { _id: string; nome: string }
interface EstoqueItem { _id: string; nome: string; natureza: string; unidade: string; custoMedioUnitario: number }
interface ItemRow { estoqueItemId: string; quantidade: number; custoUnitario: number }

interface Despesa {
  _id: string
  dataTransacao: string
  categoriaNome: string
  fornecedor?: string
  valorTotal: number
  descricao: string
  formaPagamento: string
  statusAprovacao: 'pendente' | 'aprovado' | 'rejeitado'
  centroCusto?: { tipo: string; entidadeId: string }
  itensEstoque?: Array<{ estoqueItemId: string; estoqueItemNome: string; quantidade: number; custoUnitario: number; custoTotal: number }>
  estoqueProcessado: boolean
}

const despesa = ref<Despesa | null>(null)
const fazendas = ref<Fazenda[]>([])
const estoqueItens = ref<EstoqueItem[]>([])

const fazendaId = ref('')
const itensEstoque = ref<ItemRow[]>([])

const loading = ref(true)
const saving = ref(false)
const error = ref('')

const custoTotalItens = computed(() =>
  itensEstoque.value.reduce((s, r) => s + r.quantidade * r.custoUnitario, 0)
)

const STATUS_LABELS: Record<string, string> = { pendente: 'Pendente', aprovado: 'Aprovado', rejeitado: 'Rejeitado' }
const STATUS_CLASSES: Record<string, string> = {
  pendente: 'bg-yellow-100 text-yellow-700',
  aprovado: 'bg-green-100 text-green-700',
  rejeitado: 'bg-red-100 text-red-700',
}
const FORMA_LABELS: Record<string, string> = {
  pix: 'PIX', cartao_corporativo: 'Cartão Corp.', cartao_pessoal: 'Cartão Pess.', dinheiro: 'Dinheiro', outro: 'Outro',
}

function formatDate(d: string) { return new Date(d).toLocaleDateString('pt-BR') }
function formatCurrency(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }

async function loadEstoqueItens(fId: string) {
  if (!fId) { estoqueItens.value = []; return }
  try {
    const res = await apiFetch<{ data: EstoqueItem[] }>(`/estoque-agro?fazendaId=${fId}&ativo=true&limit=200`)
    estoqueItens.value = res.data ?? []
  } catch { estoqueItens.value = [] }
}

watch(fazendaId, (fId) => {
  // Only clear items if user is actively changing fazenda (not during initial load)
  if (despesa.value && !despesa.value.estoqueProcessado) itensEstoque.value = []
  loadEstoqueItens(fId)
})

function addItemRow() {
  itensEstoque.value.push({ estoqueItemId: '', quantidade: 1, custoUnitario: 0 })
}

function removeItemRow(i: number) {
  itensEstoque.value.splice(i, 1)
}

function onItemSelect(row: ItemRow) {
  const it = estoqueItens.value.find(e => e._id === row.estoqueItemId)
  if (it && it.custoMedioUnitario > 0) row.custoUnitario = it.custoMedioUnitario
}

function itemLabel(estoqueItemId: string) {
  const it = estoqueItens.value.find(e => e._id === estoqueItemId)
  return it ? `${it.nome} (${it.unidade})` : estoqueItemId
}

async function load() {
  loading.value = true
  try {
    const [d, fazRes] = await Promise.all([
      apiFetch<Despesa>(`/despesas/${id}`),
      apiFetch<{ data: Fazenda[] }>('/fazendas?limit=200'),
    ])
    despesa.value = d
    fazendas.value = fazRes.data ?? []

    // Pre-fill fazenda from centroCusto if tipo=fazenda
    if (d.centroCusto?.tipo === 'fazenda') {
      fazendaId.value = String(d.centroCusto.entidadeId)
      await loadEstoqueItens(fazendaId.value)
    }

    // Pre-fill itens from saved snapshot
    if (d.itensEstoque?.length) {
      itensEstoque.value = d.itensEstoque.map(it => ({
        estoqueItemId: String(it.estoqueItemId),
        quantidade: it.quantidade,
        custoUnitario: it.custoUnitario,
      }))
    }
  } catch (e: any) { error.value = e.message }
  finally { loading.value = false }
}

async function saveEstoque() {
  if (!fazendaId.value) { error.value = 'Selecione uma fazenda.'; return }
  for (const row of itensEstoque.value) {
    if (!row.estoqueItemId) { error.value = 'Selecione o item em todas as linhas.'; return }
    if (row.quantidade <= 0) { error.value = 'Quantidade deve ser maior que zero.'; return }
  }
  saving.value = true; error.value = ''
  try {
    const body: Record<string, any> = {
      centroCusto: { tipo: 'fazenda', entidadeId: fazendaId.value },
    }
    if (itensEstoque.value.length > 0) {
      body.itensEstoque = itensEstoque.value.map(r => ({
        estoqueItemId: r.estoqueItemId,
        quantidade: r.quantidade,
        custoUnitario: r.custoUnitario,
      }))
    }
    const updated = await apiFetch<Despesa>(`/despesas/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
    despesa.value = updated
    // Reload itens (names may have been denormalized server-side)
    if (updated.itensEstoque?.length) {
      itensEstoque.value = updated.itensEstoque.map(it => ({
        estoqueItemId: String(it.estoqueItemId),
        quantidade: it.quantidade,
        custoUnitario: it.custoUnitario,
      }))
    }
  } catch (e: any) { error.value = e.message }
  finally { saving.value = false }
}

onMounted(load)
</script>

<template>
  <div class="p-6 max-w-2xl mx-auto space-y-6">
    <!-- Header -->
    <div class="flex items-center justify-between gap-4">
      <div class="flex items-center gap-4">
        <button @click="router.push('/despesas')" class="text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18"/>
          </svg>
          Voltar
        </button>
        <div>
          <h1 class="text-2xl font-bold text-gray-900">Despesa — Estoque</h1>
          <p class="text-sm text-gray-500 mt-0.5">Vincule itens comprados ao estoque da fazenda.</p>
        </div>
      </div>
      <button @click="router.push(`/despesas/${route.params.id}/editar`)"
        class="px-3 py-1.5 text-sm font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">
        Editar
      </button>
    </div>

    <div v-if="loading" class="text-center py-12 text-gray-400">Carregando...</div>
    <div v-else-if="error && !despesa" class="text-red-500 py-8">{{ error }}</div>

    <template v-else-if="despesa">
      <!-- Despesa info (read-only) -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <div class="flex items-start justify-between mb-4">
          <h2 class="font-semibold text-gray-800">Dados da Despesa</h2>
          <span :class="STATUS_CLASSES[despesa.statusAprovacao]" class="text-xs px-2 py-0.5 rounded-full font-medium">
            {{ STATUS_LABELS[despesa.statusAprovacao] }}
          </span>
        </div>
        <div class="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <div>
            <span class="text-xs text-gray-400 block">Data</span>
            <span class="text-gray-800 font-medium">{{ formatDate(despesa.dataTransacao) }}</span>
          </div>
          <div>
            <span class="text-xs text-gray-400 block">Categoria</span>
            <span class="text-gray-800">{{ despesa.categoriaNome }}</span>
          </div>
          <div>
            <span class="text-xs text-gray-400 block">Fornecedor</span>
            <span class="text-gray-800">{{ despesa.fornecedor || '—' }}</span>
          </div>
          <div>
            <span class="text-xs text-gray-400 block">Valor Total</span>
            <span class="text-gray-800 font-semibold text-base">{{ formatCurrency(despesa.valorTotal) }}</span>
          </div>
          <div class="col-span-2">
            <span class="text-xs text-gray-400 block">Descrição</span>
            <span class="text-gray-700">{{ despesa.descricao || '—' }}</span>
          </div>
          <div>
            <span class="text-xs text-gray-400 block">Forma de Pagamento</span>
            <span class="text-gray-700">{{ FORMA_LABELS[despesa.formaPagamento] ?? despesa.formaPagamento }}</span>
          </div>
        </div>
      </div>

      <!-- Estoque section -->
      <div class="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
        <div class="flex items-start justify-between">
          <div>
            <h2 class="font-semibold text-gray-800">Itens de Estoque</h2>
            <p class="text-xs text-gray-400 mt-0.5">Informe quais itens foram comprados nesta despesa.</p>
          </div>
          <span v-if="despesa.estoqueProcessado" class="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-2 py-1 font-medium">
            Estoque atualizado ✓
          </span>
        </div>

        <!-- Fazenda selector -->
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">Fazenda</label>
          <select v-model="fazendaId" class="input-field w-full" :disabled="despesa.estoqueProcessado">
            <option value="">— Selecione —</option>
            <option v-for="f in fazendas" :key="f._id" :value="f._id">{{ f.nome }}</option>
          </select>
        </div>

        <!-- Read-only view when already processed -->
        <div v-if="despesa.estoqueProcessado && itensEstoque.length > 0"
          class="border border-gray-100 rounded-lg overflow-hidden">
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
                <td class="px-3 py-2">
                  {{ despesa.itensEstoque?.find(i => String(i.estoqueItemId) === row.estoqueItemId)?.estoqueItemNome ?? itemLabel(row.estoqueItemId) }}
                </td>
                <td class="px-3 py-2 text-right">{{ row.quantidade }}</td>
                <td class="px-3 py-2 text-right">{{ formatCurrency(row.custoUnitario) }}</td>
                <td class="px-3 py-2 text-right font-medium">{{ formatCurrency(row.quantidade * row.custoUnitario) }}</td>
              </tr>
              <tr class="bg-gray-50 font-medium text-sm">
                <td colspan="3" class="px-3 py-2 text-right text-gray-500">Total itens:</td>
                <td class="px-3 py-2 text-right text-green-700">{{ formatCurrency(custoTotalItens) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Editable when not yet processed -->
        <template v-else-if="!despesa.estoqueProcessado">
          <div v-if="!fazendaId" class="text-xs text-gray-400 py-4 text-center border border-dashed border-gray-200 rounded-lg">
            Selecione uma fazenda para vincular itens de estoque.
          </div>
          <template v-else>
            <div v-if="itensEstoque.length > 0" class="border border-gray-100 rounded-lg overflow-hidden">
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
                      <input v-model.number="row.quantidade" type="number" min="0.001" step="0.001"
                        class="input-field w-full text-right text-xs" />
                    </td>
                    <td class="px-3 py-2">
                      <input v-model.number="row.custoUnitario" type="number" min="0" step="0.01"
                        class="input-field w-full text-right text-xs" />
                    </td>
                    <td class="px-3 py-2 text-right text-gray-700 font-medium text-xs">
                      {{ formatCurrency(row.quantidade * row.custoUnitario) }}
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
                Total: <span class="font-semibold text-gray-800">{{ formatCurrency(custoTotalItens) }}</span>
              </span>
            </div>

            <p v-if="itensEstoque.length === 0" class="text-xs text-gray-400">
              Nenhum item adicionado. Os itens serão incluídos no estoque ao salvar.
            </p>
          </template>
        </template>

        <div v-if="error" class="text-sm text-red-600 bg-red-50 rounded-lg p-3">{{ error }}</div>

        <div v-if="!despesa.estoqueProcessado" class="flex justify-end gap-3">
          <button @click="router.push('/despesas')"
            class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Cancelar</button>
          <button @click="saveEstoque" :disabled="saving || !fazendaId"
            class="px-6 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
            {{ saving ? 'Salvando...' : itensEstoque.length > 0 ? 'Salvar e Atualizar Estoque' : 'Salvar Fazenda' }}
          </button>
        </div>
        <div v-else class="flex justify-end">
          <button @click="router.push('/despesas')"
            class="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Voltar</button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.input-field { @apply border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500; }
</style>
