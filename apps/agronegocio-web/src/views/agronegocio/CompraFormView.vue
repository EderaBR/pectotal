<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'

const route = useRoute()
const router = useRouter()

// isEdit aqui significa "visualizando uma compra existente" (pendente ou
// completa) — não há mais edição de campos depois de criada, só visualização
// e, se pendente, continuação pra Etapa 2 (atribuir brinco/lote).
const isEdit = computed(() => !!route.params.id && route.params.id !== 'nova')
const fazendaId = ref((route.query.fazendaId as string) || '')

interface Fazenda { _id: string; nome: string }
interface Fornecedor { _id: string; nome: string }
interface SnapshotAnimal {
  animalId: string; brinco: number | string; raca?: string; categoria?: string
  loteNome?: string; valorUnitario: number; custoTotal: number
}

const fazenda = ref<Fazenda | null>(null)
const fazendasOrigem = ref<Fazenda[]>([])
const fornecedores = ref<Fornecedor[]>([])
const showNovoFornecedor = ref(false)
const novoFornecedorNome = ref('')
const savingFornecedor = ref(false)
const loading = ref(false)
const submitting = ref(false)
const error = ref('')

const CAT_LABELS: Record<string, string> = {
  bezerro: 'Bezerro', bezerra: 'Bezerra', garrote: 'Garrote', novilho: 'Novilho',
  novilha: 'Novilha', touro: 'Touro', vaca: 'Vaca', boi: 'Boi',
}

// ── Form state (Etapa 1) ────────────────────────────────────────────────────
const form = ref({
  data: new Date().toISOString().slice(0, 10),
  fornecedor: '',
  fazendaOrigem: '',
  frete: 0,
  comissao: 0,
  extras: 0,
  quantidadeAnimais: 1,
  raca: '',
  categoria: 'bezerro' as string,
  sexo: 'M' as 'M' | 'F',
  pesoMedioEstimadoKg: 0,
  valorPorCabeca: 0,
  notaFiscal: '',
  observacao: '',
})

const totalAdicionais = computed(() => (form.value.frete || 0) + (form.value.comissao || 0) + (form.value.extras || 0))
const valorAnimaisEstimado = computed(() => (form.value.quantidadeAnimais || 0) * (form.value.valorPorCabeca || 0))
const valorTotalEstimado = computed(() => valorAnimaisEstimado.value + totalAdicionais.value)

// ── Detalhe de uma compra existente ────────────────────────────────────────
const compraStatus = ref<'pendente_atribuicao' | 'completa'>('completa')
const compraQuantidadeAnimais = ref(0)
const animaisSnapshot = ref<SnapshotAnimal[]>([])
const compraValorTotal = ref(0)

// ── Data loading ──────────────────────────────────────────────────────────────
async function loadFazenda() {
  if (!fazendaId.value) return
  try {
    fazenda.value = await apiFetch<Fazenda>(`/fazendas/${fazendaId.value}`)
  } catch (_) { error.value = 'Fazenda não encontrada' }
}

async function loadFazendasOrigem() {
  try {
    const res = await apiFetch<{ data: Fazenda[] }>('/fazendas?limit=100')
    fazendasOrigem.value = (res.data ?? []).filter(f => f._id !== fazendaId.value)
  } catch (_) { fazendasOrigem.value = [] }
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
    form.value.fazendaOrigem = compra.fazendaOrigem?._id ?? ''
    form.value.frete = compra.frete ?? 0
    form.value.comissao = compra.comissao ?? 0
    form.value.extras = compra.extras ?? 0
    form.value.notaFiscal = compra.notaFiscal ?? ''
    form.value.observacao = compra.observacao ?? ''
    // Legado: compras criadas antes desse campo existir não têm `status` —
    // como sempre tinham animaisSnapshot preenchido de uma vez, tratamos como completa.
    compraStatus.value = compra.status ?? 'completa'
    compraQuantidadeAnimais.value = compra.quantidadeAnimais ?? compra.animaisSnapshot?.length ?? 0
    animaisSnapshot.value = compra.animaisSnapshot ?? []
    compraValorTotal.value = compra.valorTotal ?? 0
  } catch (_) { error.value = 'Erro ao carregar compra' }
  finally { loading.value = false }
}

onMounted(async () => {
  await loadCompra()
  await loadFazenda()
  if (!isEdit.value) await Promise.all([loadFazendasOrigem(), loadFornecedores()])
})

// ── Submit (Etapa 1) ─────────────────────────────────────────────────────────
async function submit() {
  if (!form.value.quantidadeAnimais || form.value.quantidadeAnimais < 1) {
    alert('Informe a quantidade de animais comprados')
    return
  }
  submitting.value = true
  try {
    const body = {
      fazenda: fazendaId.value,
      data: form.value.data,
      fazendaOrigem: form.value.fazendaOrigem || undefined,
      fornecedor: form.value.fornecedor || undefined,
      frete: form.value.frete || 0,
      comissao: form.value.comissao || 0,
      extras: form.value.extras || 0,
      quantidadeAnimais: form.value.quantidadeAnimais,
      atributosPadrao: {
        raca: form.value.raca || undefined,
        categoria: form.value.categoria || undefined,
        sexo: form.value.sexo,
        pesoMedioEstimadoKg: form.value.pesoMedioEstimadoKg || undefined,
        valorPorCabeca: form.value.valorPorCabeca || undefined,
      },
      notaFiscal: form.value.notaFiscal || undefined,
      observacao: form.value.observacao || undefined,
    }
    const compra = await apiFetch<{ _id: string }>('/compras-animais', { method: 'POST', body: JSON.stringify(body) })
    // Segue direto pra Etapa 2 — atribuir brinco e lote
    router.push(`/agronegocio/compras/${compra._id}/atribuir`)
  } catch (e: any) { alert(e.message) }
  finally { submitting.value = false }
}

function irParaAtribuicao() {
  router.push(`/agronegocio/compras/${route.params.id}/atribuir`)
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

    <!-- ─── Modo detalhe: compra pendente de atribuição ──────────────────────── -->
    <div v-else-if="isEdit && compraStatus === 'pendente_atribuicao'" class="space-y-6">
      <div class="bg-amber-50 border border-amber-300 rounded-xl p-5 flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 class="font-semibold text-amber-800 mb-1">Atribuição de brinco e lote pendente</h2>
          <p class="text-sm text-amber-700">
            Esta compra registrou <strong>{{ compraQuantidadeAnimais }} animal(is)</strong>, mas eles ainda não
            foram cadastrados individualmente no sistema — falta atribuir brinco e lote a cada um.
          </p>
        </div>
        <button type="button" @click="irParaAtribuicao" class="btn-primary whitespace-nowrap">Atribuir Brinco e Lote</button>
      </div>
      <div class="bg-white rounded-xl border border-gray-200 p-5 text-sm text-gray-500 space-y-1">
        <p><span class="text-gray-400">Valor total estimado:</span> {{ compraValorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</p>
        <p><span class="text-gray-400">Frete:</span> {{ (form.frete || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</p>
        <p v-if="form.notaFiscal"><span class="text-gray-400">Nota Fiscal:</span> {{ form.notaFiscal }}</p>
        <p v-if="form.observacao"><span class="text-gray-400">Observação:</span> {{ form.observacao }}</p>
      </div>
      <div class="flex justify-end">
        <button type="button" @click="cancel" class="btn-secondary px-6">Voltar</button>
      </div>
    </div>

    <!-- ─── Modo detalhe: compra completa ─────────────────────────────────────── -->
    <div v-else-if="isEdit" class="space-y-6">
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-3">Animais ({{ animaisSnapshot.length }})</h2>
        <div class="border border-gray-100 rounded-lg overflow-hidden">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-xs text-gray-500 border-b">
              <tr>
                <th class="px-3 py-2 text-left font-medium">Brinco</th>
                <th class="px-3 py-2 text-left font-medium">Raça</th>
                <th class="px-3 py-2 text-left font-medium">Categoria</th>
                <th class="px-3 py-2 text-left font-medium">Lote</th>
                <th class="px-3 py-2 text-right font-medium">Custo Final</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="s in animaisSnapshot" :key="String(s.animalId)" class="hover:bg-gray-50">
                <td class="px-3 py-2 font-mono font-medium">{{ s.brinco }}</td>
                <td class="px-3 py-2">{{ s.raca ?? '—' }}</td>
                <td class="px-3 py-2">{{ CAT_LABELS[s.categoria ?? ''] ?? s.categoria ?? '—' }}</td>
                <td class="px-3 py-2">{{ s.loteNome ?? '—' }}</td>
                <td class="px-3 py-2 text-right font-semibold text-green-700">
                  {{ s.custoTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}
                </td>
              </tr>
              <tr v-if="animaisSnapshot.length === 0">
                <td colspan="5" class="px-3 py-6 text-center text-gray-400">Sem animais registrados</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <div class="flex justify-end">
          <div class="space-y-1 text-sm min-w-56">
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
            <div class="flex justify-between gap-8 border-t pt-1 font-semibold text-base">
              <span>Total:</span>
              <span class="text-green-700">{{ compraValorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="flex justify-end">
        <button type="button" @click="cancel" class="btn-secondary px-6">Voltar</button>
      </div>
    </div>

    <!-- ─── Etapa 1: Nova Compra ──────────────────────────────────────────────── -->
    <form v-else @submit.prevent="submit" class="space-y-6">
      <!-- Dados Gerais -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-4">Dados Gerais</h2>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Data da Compra *</label>
            <input v-model="form.data" type="date" required class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Fazenda de Origem</label>
            <select v-model="form.fazendaOrigem" class="input-field w-full">
              <option value="">— Nenhuma —</option>
              <option v-for="f in fazendasOrigem" :key="f._id" :value="f._id">{{ f.nome }}</option>
            </select>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Fornecedor</label>
            <div class="flex gap-2">
              <select v-model="form.fornecedor" class="input-field flex-1">
                <option value="">— Nenhum —</option>
                <option v-for="f in fornecedores" :key="f._id" :value="f._id">{{ f.nome }}</option>
              </select>
              <button type="button" @click="showNovoFornecedor = !showNovoFornecedor"
                class="text-xs px-2 py-1 rounded-lg border border-dashed border-green-400 text-green-600 hover:bg-green-50 whitespace-nowrap">
                + Novo
              </button>
            </div>
            <div v-if="showNovoFornecedor" class="mt-2 flex gap-2">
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
            <label class="text-xs text-gray-500 mb-1 block">Nota Fiscal</label>
            <input v-model="form.notaFiscal" placeholder="Opcional" class="input-field w-full" />
          </div>
          <div class="col-span-2">
            <label class="text-xs text-gray-500 mb-1 block">Observação</label>
            <textarea v-model="form.observacao" rows="2" placeholder="Opcional" class="input-field w-full" />
          </div>
        </div>
      </div>

      <!-- Quantidade e Atributos Padrão -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-1">Animais</h2>
        <p class="text-xs text-gray-400 mb-4">
          Os animais ainda não precisam existir no sistema — informe quantos foram comprados e um perfil padrão.
          Brinco e lote são atribuídos individualmente na próxima etapa.
        </p>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Quantidade de Animais *</label>
            <input v-model.number="form.quantidadeAnimais" type="number" min="1" step="1" required class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Sexo predominante</label>
            <div class="flex gap-4 items-center h-9">
              <label class="flex items-center gap-2 cursor-pointer"><input type="radio" v-model="form.sexo" value="M" /> <span class="text-sm">Macho</span></label>
              <label class="flex items-center gap-2 cursor-pointer"><input type="radio" v-model="form.sexo" value="F" /> <span class="text-sm">Fêmea</span></label>
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Raça</label>
            <input v-model="form.raca" placeholder="Ex.: Nelore" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Categoria</label>
            <select v-model="form.categoria" class="input-field w-full">
              <option v-for="(label, key) in CAT_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Peso Médio Estimado (kg)</label>
            <input v-model.number="form.pesoMedioEstimadoKg" type="number" min="0" step="0.1" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Valor por Cabeça (R$)</label>
            <input v-model.number="form.valorPorCabeca" type="number" min="0" step="0.01" class="input-field w-full" />
          </div>
        </div>
      </div>

      <!-- Custos Adicionais -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-4">Custos Adicionais</h2>
        <div class="grid grid-cols-3 gap-4">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Frete (R$)</label>
            <input v-model.number="form.frete" type="number" min="0" step="0.01" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Comissão (R$)</label>
            <input v-model.number="form.comissao" type="number" min="0" step="0.01" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Extras (R$)</label>
            <input v-model.number="form.extras" type="number" min="0" step="0.01" class="input-field w-full" />
          </div>
        </div>
      </div>

      <!-- Totais -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <div class="flex justify-end">
          <div class="space-y-1 text-sm min-w-56">
            <div class="flex justify-between gap-8">
              <span class="text-gray-500">Animais ({{ form.quantidadeAnimais || 0 }} cab. × estimado):</span>
              <span class="font-medium">{{ valorAnimaisEstimado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <div class="flex justify-between gap-8">
              <span class="text-gray-500">Adicionais (frete + comissão + extras):</span>
              <span>{{ totalAdicionais.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <div class="flex justify-between gap-8 border-t pt-1 font-semibold text-base">
              <span>Total Estimado:</span>
              <span class="text-green-700">{{ valorTotalEstimado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }}</span>
            </div>
            <p class="text-xs text-gray-400 italic pt-1">Valor final ajustado na atribuição, se custos individuais diferirem.</p>
          </div>
        </div>
      </div>

      <!-- Actions -->
      <div class="flex gap-3 justify-end">
        <button type="button" @click="cancel" class="btn-secondary px-6">Cancelar</button>
        <button type="submit" :disabled="submitting" class="btn-primary px-6">
          {{ submitting ? 'Salvando...' : 'Salvar e Atribuir Animais →' }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.btn-primary { @apply px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50; }
.btn-secondary { @apply px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200; }
.input-field { @apply border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500; }
</style>
