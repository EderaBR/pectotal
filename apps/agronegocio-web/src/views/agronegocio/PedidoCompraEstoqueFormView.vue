<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'

const route = useRoute()
const router = useRouter()

const isEdit = computed(() => !!route.params.id && route.params.id !== 'nova')
const fazendaId = ref((route.query.fazendaId as string) || '')

interface Fazenda { _id: string; nome: string }
interface Fornecedor { _id: string; nome: string }
interface EstoqueItem { _id: string; nome: string; unidade: string; custoMedioUnitario: number; custoEstimado?: number }

const fazenda = ref<Fazenda | null>(null)
const fornecedores = ref<Fornecedor[]>([])
const estoqueItens = ref<EstoqueItem[]>([])
const showNovoFornecedor = ref(false)
const novoFornecedorNome = ref('')
const savingFornecedor = ref(false)
const loading = ref(false)
const submitting = ref(false)
const error = ref('')

// ── Form (Etapa 1) ──────────────────────────────────────────────────────────
const form = ref({
  data: new Date().toISOString().slice(0, 10),
  fornecedor: '',
  frete: 0,
  extras: 0,
  notaFiscal: '',
  observacao: '',
})

interface LinhaItem { estoqueItemId: string; quantidade: number; custoUnitario: number }
const linhas = ref<LinhaItem[]>([{ estoqueItemId: '', quantidade: 0, custoUnitario: 0 }])

function addLinha() { linhas.value.push({ estoqueItemId: '', quantidade: 0, custoUnitario: 0 }) }
function removeLinha(i: number) { linhas.value.splice(i, 1) }
function onItemChange(linha: LinhaItem) {
  const item = estoqueItens.value.find(e => e._id === linha.estoqueItemId)
  if (item && !linha.custoUnitario) linha.custoUnitario = item.custoMedioUnitario || item.custoEstimado || 0
}
function unidadeDe(estoqueItemId: string) {
  return estoqueItens.value.find(e => e._id === estoqueItemId)?.unidade ?? ''
}

const linhasValidas = computed(() => linhas.value.filter(l => l.estoqueItemId && l.quantidade > 0))
const valorItens = computed(() => linhasValidas.value.reduce((s, l) => s + l.quantidade * l.custoUnitario, 0))
const valorTotal = computed(() => valorItens.value + (form.value.frete || 0) + (form.value.extras || 0))

// ── Detalhe de um pedido existente ─────────────────────────────────────────
interface ItemPedido {
  estoqueItemId: string; estoqueItemNome: string; unidade: string
  quantidadeSolicitada: number; custoUnitarioEsperado: number
  quantidadeRecebida?: number; custoUnitarioReal?: number
}
const pedidoStatus = ref<'pendente' | 'recebido' | 'cancelado'>('pendente')
const pedidoItens = ref<ItemPedido[]>([])
const pedidoValorTotal = ref(0)
const cancelando = ref(false)

// ── Data loading ──────────────────────────────────────────────────────────────
async function loadFazenda() {
  if (!fazendaId.value) return
  try { fazenda.value = await apiFetch<Fazenda>(`/fazendas/${fazendaId.value}`) } catch (_) { error.value = 'Fazenda não encontrada' }
}
async function loadFornecedores() {
  if (!fazendaId.value) return
  try { fornecedores.value = await apiFetch<Fornecedor[]>(`/fornecedores?fazendaId=${fazendaId.value}`) } catch (_) { fornecedores.value = [] }
}
async function loadEstoqueItens() {
  if (!fazendaId.value) return
  try {
    const res = await apiFetch<{ data: EstoqueItem[] }>(`/estoque-agro?fazendaId=${fazendaId.value}&limit=200&sortBy=nome&sortOrder=asc`)
    estoqueItens.value = res.data ?? []
  } catch (_) { estoqueItens.value = [] }
}

async function criarFornecedor() {
  const nome = novoFornecedorNome.value.trim()
  if (!nome) return
  savingFornecedor.value = true
  try {
    const novo = await apiFetch<Fornecedor>('/fornecedores', { method: 'POST', body: JSON.stringify({ fazenda: fazendaId.value, nome }) })
    fornecedores.value = [...fornecedores.value, novo].sort((a, b) => a.nome.localeCompare(b.nome))
    form.value.fornecedor = novo._id
    novoFornecedorNome.value = ''
    showNovoFornecedor.value = false
  } catch (e: any) { alert(e.message) }
  finally { savingFornecedor.value = false }
}

async function loadPedido() {
  if (!isEdit.value) return
  loading.value = true
  try {
    const pedido = await apiFetch<any>(`/pedidos-compra-estoque/${route.params.id}`)
    fazendaId.value = pedido.fazenda?._id ?? pedido.fazenda
    form.value.data = pedido.data?.slice(0, 10) ?? ''
    form.value.fornecedor = pedido.fornecedor?._id ?? ''
    form.value.frete = pedido.frete ?? 0
    form.value.extras = pedido.extras ?? 0
    form.value.notaFiscal = pedido.notaFiscal ?? ''
    form.value.observacao = pedido.observacao ?? ''
    pedidoStatus.value = pedido.status ?? 'pendente'
    pedidoItens.value = pedido.itens ?? []
    pedidoValorTotal.value = pedido.valorTotal ?? 0
  } catch (_) { error.value = 'Erro ao carregar pedido' }
  finally { loading.value = false }
}

onMounted(async () => {
  await loadPedido()
  await loadFazenda()
  if (!isEdit.value) {
    await Promise.all([loadFornecedores(), loadEstoqueItens()])
    // Veio do botão 🧾 na linha de um item específico, na aba Estoque —
    // pré-seleciona esse item na primeira linha, pronto pra só ajustar quantidade.
    const itemId = route.query.itemId as string | undefined
    if (itemId) {
      const item = estoqueItens.value.find(e => e._id === itemId)
      if (item) {
        linhas.value[0].estoqueItemId = itemId
        linhas.value[0].custoUnitario = item.custoMedioUnitario || item.custoEstimado || 0
      }
    }
  }
})

// ── Submit (Etapa 1) ─────────────────────────────────────────────────────────
async function submit() {
  if (linhasValidas.value.length === 0) { alert('Adicione ao menos um item com quantidade'); return }
  submitting.value = true
  try {
    const body = {
      fazenda: fazendaId.value,
      data: form.value.data,
      fornecedor: form.value.fornecedor || undefined,
      itens: linhasValidas.value.map(l => ({
        estoqueItemId: l.estoqueItemId,
        quantidadeSolicitada: l.quantidade,
        custoUnitarioEsperado: l.custoUnitario,
      })),
      frete: form.value.frete || 0,
      extras: form.value.extras || 0,
      notaFiscal: form.value.notaFiscal || undefined,
      observacao: form.value.observacao || undefined,
    }
    const pedido = await apiFetch<{ _id: string }>('/pedidos-compra-estoque', { method: 'POST', body: JSON.stringify(body) })
    router.push(`/agronegocio/pedidos-compra-estoque/${pedido._id}`)
  } catch (e: any) { alert(e.message) }
  finally { submitting.value = false }
}

async function cancelarPedido() {
  if (!confirm('Cancelar este pedido? A despesa lançada será removida.')) return
  cancelando.value = true
  try {
    await apiFetch(`/pedidos-compra-estoque/${route.params.id}/cancelar`, { method: 'POST' })
    await loadPedido()
  } catch (e: any) { alert(e.message) }
  finally { cancelando.value = false }
}

function irParaRecebimento() {
  router.push(`/agronegocio/pedidos-compra-estoque/${route.params.id}/receber`)
}

function cancel() {
  if (fazendaId.value) router.push(`/agronegocio/fazendas/${fazendaId.value}/estoque`)
  else router.back()
}
function fmtBRL(n?: number) { return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }
function fmtNum(n?: number) { return n != null ? n.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '—' }
</script>

<template>
  <div class="max-w-3xl mx-auto">
    <div class="flex items-center gap-3 mb-6">
      <button @click="cancel" class="text-gray-400 hover:text-gray-600">← Voltar</button>
      <div>
        <h1 class="text-xl font-bold text-gray-900">{{ isEdit ? 'Pedido de Compra' : 'Novo Pedido de Compra' }}</h1>
        <p v-if="fazenda" class="text-sm text-gray-500">{{ fazenda.nome }}</p>
      </div>
    </div>

    <div v-if="loading" class="text-center py-12 text-gray-400">Carregando...</div>
    <div v-else-if="error" class="text-red-500 py-8">{{ error }}</div>

    <!-- ─── Modo detalhe ──────────────────────────────────────────────────────── -->
    <div v-else-if="isEdit" class="space-y-6">
      <div v-if="pedidoStatus === 'pendente'" class="bg-amber-50 border border-amber-300 rounded-xl p-5 flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 class="font-semibold text-amber-800 mb-1">Aguardando recebimento</h2>
          <p class="text-sm text-amber-700">O estoque só será atualizado quando você confirmar o que foi efetivamente recebido.</p>
        </div>
        <div class="flex gap-2">
          <button type="button" @click="cancelarPedido" :disabled="cancelando" class="btn-secondary whitespace-nowrap">{{ cancelando ? '...' : 'Cancelar Pedido' }}</button>
          <button type="button" @click="irParaRecebimento" class="btn-primary whitespace-nowrap">Confirmar Recebimento</button>
        </div>
      </div>
      <div v-else-if="pedidoStatus === 'cancelado'" class="bg-gray-50 border border-gray-200 rounded-xl p-5 text-sm text-gray-600">
        Este pedido foi cancelado — nenhum item entrou no estoque.
      </div>
      <div v-else class="bg-green-50 border border-green-300 rounded-xl p-5 text-sm text-green-800">
        ✓ Recebido — estoque e custo médio já atualizados.
      </div>

      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-3">Itens</h2>
        <div class="border border-gray-100 rounded-lg overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-xs text-gray-500 border-b">
              <tr>
                <th class="px-3 py-2 text-left font-medium">Item</th>
                <th class="px-3 py-2 text-right font-medium">Qtd. Solicitada</th>
                <th class="px-3 py-2 text-right font-medium">Custo Esperado</th>
                <th v-if="pedidoStatus === 'recebido'" class="px-3 py-2 text-right font-medium">Qtd. Recebida</th>
                <th v-if="pedidoStatus === 'recebido'" class="px-3 py-2 text-right font-medium">Custo Real</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="it in pedidoItens" :key="it.estoqueItemId">
                <td class="px-3 py-2">{{ it.estoqueItemNome }}</td>
                <td class="px-3 py-2 text-right">{{ fmtNum(it.quantidadeSolicitada) }} {{ it.unidade }}</td>
                <td class="px-3 py-2 text-right">{{ fmtBRL(it.custoUnitarioEsperado) }}</td>
                <td v-if="pedidoStatus === 'recebido'" class="px-3 py-2 text-right">
                  {{ it.quantidadeRecebida != null ? `${fmtNum(it.quantidadeRecebida)} ${it.unidade}` : '—' }}
                </td>
                <td v-if="pedidoStatus === 'recebido'" class="px-3 py-2 text-right">{{ fmtBRL(it.custoUnitarioReal) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-200 p-5 text-sm text-gray-500 space-y-1">
        <p><span class="text-gray-400">Fornecedor:</span> {{ fornecedores.find(f => f._id === form.fornecedor)?.nome ?? '—' }}</p>
        <p><span class="text-gray-400">Frete:</span> {{ fmtBRL(form.frete) }}</p>
        <p v-if="form.notaFiscal"><span class="text-gray-400">Nota Fiscal:</span> {{ form.notaFiscal }}</p>
        <p class="font-semibold text-gray-800 text-base pt-1">Total: <span class="text-green-700">{{ fmtBRL(pedidoValorTotal) }}</span></p>
      </div>

      <div class="flex justify-end">
        <button type="button" @click="cancel" class="btn-secondary px-6">Voltar</button>
      </div>
    </div>

    <!-- ─── Etapa 1: Novo Pedido ──────────────────────────────────────────────── -->
    <form v-else @submit.prevent="submit" class="space-y-6">
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-4">Dados Gerais</h2>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Data do Pedido *</label>
            <input v-model="form.data" type="date" required class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Fornecedor</label>
            <div class="flex gap-2">
              <select v-model="form.fornecedor" class="input-field flex-1">
                <option value="">— Nenhum —</option>
                <option v-for="f in fornecedores" :key="f._id" :value="f._id">{{ f.nome }}</option>
              </select>
              <button type="button" @click="showNovoFornecedor = !showNovoFornecedor"
                class="text-xs px-2 py-1 rounded-lg border border-dashed border-green-400 text-green-600 hover:bg-green-50 whitespace-nowrap">+ Novo</button>
            </div>
            <div v-if="showNovoFornecedor" class="mt-2 flex gap-2">
              <input v-model="novoFornecedorNome" placeholder="Nome do fornecedor" class="input-field flex-1 text-sm py-1.5"
                @keydown.enter.prevent="criarFornecedor" @keydown.escape="showNovoFornecedor = false" />
              <button type="button" @click="criarFornecedor" :disabled="savingFornecedor || !novoFornecedorNome.trim()"
                class="text-xs px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">{{ savingFornecedor ? '...' : 'Criar' }}</button>
              <button type="button" @click="showNovoFornecedor = false" class="text-xs px-2 py-1.5 text-gray-400 hover:text-gray-600">✕</button>
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Frete (R$)</label>
            <input v-model.number="form.frete" type="number" min="0" step="0.01" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Extras (R$)</label>
            <input v-model.number="form.extras" type="number" min="0" step="0.01" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Nota Fiscal</label>
            <input v-model="form.notaFiscal" placeholder="Opcional" class="input-field w-full" />
          </div>
          <div class="col-span-2">
            <label class="text-xs text-gray-500 mb-1 block">Observação</label>
            <textarea v-model="form.observacao" rows="2" placeholder="Opcional" class="input-field w-full" />
          </div>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <div class="flex items-center justify-between mb-3">
          <h2 class="font-semibold text-gray-800">Itens</h2>
          <button type="button" @click="addLinha" class="text-xs text-blue-600 hover:underline">+ Adicionar item</button>
        </div>
        <div class="space-y-2">
          <div v-for="(l, i) in linhas" :key="i" class="grid grid-cols-12 gap-2 items-end">
            <div class="col-span-6">
              <label class="text-xs text-gray-500 mb-1 block" v-if="i === 0">Item</label>
              <select v-model="l.estoqueItemId" @change="onItemChange(l)" class="input-field w-full">
                <option value="">— Selecionar —</option>
                <option v-for="e in estoqueItens" :key="e._id" :value="e._id">{{ e.nome }}</option>
              </select>
            </div>
            <div class="col-span-2">
              <label class="text-xs text-gray-500 mb-1 block" v-if="i === 0">Qtd. ({{ unidadeDe(l.estoqueItemId) || 'un' }})</label>
              <input v-model.number="l.quantidade" type="number" min="0" step="0.001" class="input-field w-full" />
            </div>
            <div class="col-span-3">
              <label class="text-xs text-gray-500 mb-1 block" v-if="i === 0">Custo Unitário (R$)</label>
              <input v-model.number="l.custoUnitario" type="number" min="0" step="0.01" class="input-field w-full" />
            </div>
            <div class="col-span-1">
              <button type="button" @click="removeLinha(i)" :disabled="linhas.length === 1" class="text-gray-400 hover:text-red-500 disabled:opacity-30 px-2 py-2">✕</button>
            </div>
          </div>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <div class="flex justify-end">
          <div class="space-y-1 text-sm min-w-56">
            <div class="flex justify-between gap-8"><span class="text-gray-500">Itens:</span><span>{{ fmtBRL(valorItens) }}</span></div>
            <div class="flex justify-between gap-8"><span class="text-gray-500">Frete + Extras:</span><span>{{ fmtBRL((form.frete||0)+(form.extras||0)) }}</span></div>
            <div class="flex justify-between gap-8 border-t pt-1 font-semibold text-base"><span>Total Estimado:</span><span class="text-green-700">{{ fmtBRL(valorTotal) }}</span></div>
          </div>
        </div>
      </div>

      <div class="flex gap-3 justify-end">
        <button type="button" @click="cancel" class="btn-secondary px-6">Cancelar</button>
        <button type="submit" :disabled="submitting" class="btn-primary px-6">{{ submitting ? 'Salvando...' : 'Salvar Pedido' }}</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.btn-primary { @apply px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50; }
.btn-secondary { @apply px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200; }
.input-field { @apply border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500; }
</style>
