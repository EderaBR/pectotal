<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'

const route = useRoute()
const router = useRouter()
const pedidoId = route.params.id as string

interface Fazenda { _id: string; nome: string }

const loading = ref(true)
const error = ref('')
const submitting = ref(false)

const fazenda = ref<Fazenda | null>(null)
const fazendaId = ref('')
const pedidoStatus = ref<'pendente' | 'recebido' | 'cancelado'>('pendente')
const dataRecebimento = ref(new Date().toISOString().slice(0, 10))

interface LinhaRecebimento {
  estoqueItemId: string; nome: string; unidade: string
  quantidadeSolicitada: number; custoUnitarioEsperado: number
  quantidadeRecebida: number | null; custoUnitarioReal: number | null
}
const linhas = ref<LinhaRecebimento[]>([])

async function loadPedido() {
  try {
    const pedido = await apiFetch<any>(`/pedidos-compra-estoque/${pedidoId}`)
    fazendaId.value = pedido.fazenda?._id ?? pedido.fazenda
    pedidoStatus.value = pedido.status ?? 'pendente'

    if (pedidoStatus.value !== 'pendente') {
      router.replace(`/agronegocio/pedidos-compra-estoque/${pedidoId}`)
      return
    }

    linhas.value = (pedido.itens ?? []).map((it: any) => ({
      estoqueItemId: it.estoqueItemId,
      nome: it.estoqueItemNome,
      unidade: it.unidade,
      quantidadeSolicitada: it.quantidadeSolicitada,
      custoUnitarioEsperado: it.custoUnitarioEsperado,
      // Pré-preenche com o que foi pedido — usuário ajusta se divergir
      quantidadeRecebida: it.quantidadeSolicitada,
      custoUnitarioReal: it.custoUnitarioEsperado,
    }))
  } catch (_) {
    error.value = 'Erro ao carregar pedido'
  }
}

async function loadFazenda() {
  if (!fazendaId.value) return
  try { fazenda.value = await apiFetch<Fazenda>(`/fazendas/${fazendaId.value}`) } catch (_) { /* ignore */ }
}

onMounted(async () => {
  await loadPedido()
  if (!error.value) await loadFazenda()
  loading.value = false
})

const linhasComRecebimento = computed(() => linhas.value.filter(l => l.quantidadeRecebida != null && l.quantidadeRecebida > 0))
const podeConfirmar = computed(() => linhasComRecebimento.value.length > 0)

function limparLinha(l: LinhaRecebimento) { l.quantidadeRecebida = null; l.custoUnitarioReal = null }
function restaurarLinha(l: LinhaRecebimento) { l.quantidadeRecebida = l.quantidadeSolicitada; l.custoUnitarioReal = l.custoUnitarioEsperado }

async function submit() {
  if (!podeConfirmar.value) return
  submitting.value = true
  try {
    const itens = linhasComRecebimento.value.map(l => ({
      estoqueItemId: l.estoqueItemId,
      quantidadeRecebida: l.quantidadeRecebida,
      custoUnitarioReal: l.custoUnitarioReal ?? l.custoUnitarioEsperado,
    }))
    await apiFetch(`/pedidos-compra-estoque/${pedidoId}/confirmar-recebimento`, {
      method: 'POST',
      body: JSON.stringify({ itens, dataRecebimento: dataRecebimento.value }),
    })
    router.push(`/agronegocio/pedidos-compra-estoque/${pedidoId}`)
  } catch (e: any) { alert(e.message) }
  finally { submitting.value = false }
}

function cancel() { router.push(`/agronegocio/pedidos-compra-estoque/${pedidoId}`) }
function fmtBRL(n?: number | null) { return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—' }
</script>

<template>
  <div class="max-w-4xl mx-auto">
    <div class="flex items-center gap-3 mb-6">
      <button @click="cancel" class="text-gray-400 hover:text-gray-600">← Voltar</button>
      <div>
        <h1 class="text-xl font-bold text-gray-900">Confirmar Recebimento</h1>
        <p v-if="fazenda" class="text-sm text-gray-500">{{ fazenda.nome }}</p>
      </div>
    </div>

    <div v-if="loading" class="text-center py-12 text-gray-400">Carregando...</div>
    <div v-else-if="error" class="text-red-500 py-8">{{ error }}</div>

    <div v-else class="space-y-6">
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <label class="text-xs text-gray-500 mb-1 block">Data do Recebimento</label>
        <input v-model="dataRecebimento" type="date" class="input-field w-48" />
        <p class="text-xs text-gray-400 mt-2">
          Ajuste quantidade e custo real de cada item, se diferirem do pedido (entrega parcial, reajuste de preço).
          Deixe a quantidade em branco pra itens que ainda não chegaram — o pedido continua pendente pra eles.
        </p>
      </div>

      <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-xs text-gray-500 border-b">
              <tr>
                <th class="px-3 py-2 text-left font-medium">Item</th>
                <th class="px-3 py-2 text-right font-medium">Pedido</th>
                <th class="px-3 py-2 text-right font-medium">Custo Esperado</th>
                <th class="px-3 py-2 text-right font-medium">Qtd. Recebida</th>
                <th class="px-3 py-2 text-right font-medium">Custo Real (R$)</th>
                <th class="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="l in linhas" :key="l.estoqueItemId" :class="{ 'bg-gray-50 opacity-60': !l.quantidadeRecebida }">
                <td class="px-3 py-2 font-medium">{{ l.nome }}</td>
                <td class="px-3 py-2 text-right text-gray-500">{{ l.quantidadeSolicitada }} {{ l.unidade }}</td>
                <td class="px-3 py-2 text-right text-gray-500">{{ fmtBRL(l.custoUnitarioEsperado) }}</td>
                <td class="px-3 py-2 text-right">
                  <input v-model.number="l.quantidadeRecebida" type="number" min="0" step="0.001" class="input-field w-24 text-right" />
                </td>
                <td class="px-3 py-2 text-right">
                  <input v-model.number="l.custoUnitarioReal" type="number" min="0" step="0.01" class="input-field w-24 text-right" />
                </td>
                <td class="px-3 py-2 text-right whitespace-nowrap">
                  <button v-if="l.quantidadeRecebida" type="button" @click="limparLinha(l)" class="text-xs text-gray-400 hover:text-red-500">não chegou</button>
                  <button v-else type="button" @click="restaurarLinha(l)" class="text-xs text-blue-600 hover:underline">restaurar</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="flex items-center justify-between">
        <span v-if="!podeConfirmar" class="text-sm text-amber-600">Informe a quantidade recebida de ao menos um item</span>
        <span v-else class="text-sm text-green-600">{{ linhasComRecebimento.length }} de {{ linhas.length }} item(ns) recebido(s)</span>
        <div class="flex gap-3">
          <button type="button" @click="cancel" class="btn-secondary px-6">Cancelar</button>
          <button type="button" @click="submit" :disabled="!podeConfirmar || submitting" class="btn-primary px-6">
            {{ submitting ? 'Salvando...' : 'Confirmar Recebimento' }}
          </button>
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
