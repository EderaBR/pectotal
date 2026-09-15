<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'

const route = useRoute()
const router = useRouter()
const compraId = route.params.id as string

interface Fazenda { _id: string; nome: string }
interface Lote { _id: string; nome: string; fase?: string; categoria?: string }

const CAT_LABELS: Record<string, string> = {
  bezerro: 'Bezerro', bezerra: 'Bezerra', garrote: 'Garrote', novilho: 'Novilho',
  novilha: 'Novilha', touro: 'Touro', vaca: 'Vaca', boi: 'Boi',
}

const loading = ref(true)
const error = ref('')
const submitting = ref(false)

const fazenda = ref<Fazenda | null>(null)
const fazendaId = ref('')
const compraData = ref('')
const compraStatus = ref<'pendente_atribuicao' | 'completa'>('pendente_atribuicao')
const lotes = ref<Lote[]>([])

interface LinhaAnimal {
  brinco: number | null
  loteId: string
  loteEditado: boolean   // true depois que o usuário troca o lote nessa linha manualmente
  raca: string
  categoria: string
  sexo: 'M' | 'F'
  pesoEntradaKg: number | null
  valorUnitario: number | null
}
const linhas = ref<LinhaAnimal[]>([])

const loteDestinoPadrao = ref('')
const brincoInicial = ref<number | null>(null)

// Quick-create de lote (mesmo padrão de "+ Novo Fornecedor" do CompraFormView)
const showNovoLote = ref(false)
const novoLoteNome = ref('')
const savingLote = ref(false)

async function loadCompra() {
  try {
    const compra = await apiFetch<any>(`/compras-animais/${compraId}`)
    fazendaId.value = compra.fazenda?._id ?? compra.fazenda
    compraData.value = compra.data
    compraStatus.value = compra.status ?? 'completa'

    if (compraStatus.value === 'completa') {
      // Já foi atribuída (ex.: usuário voltou/recarregou depois de concluir) — nada a fazer aqui.
      router.replace(`/agronegocio/compras/${compraId}`)
      return
    }

    const padrao = compra.atributosPadrao ?? {}
    const qtd = compra.quantidadeAnimais ?? 0
    linhas.value = Array.from({ length: qtd }, () => ({
      brinco: null,
      loteId: '',
      loteEditado: false,
      raca: padrao.raca ?? '',
      categoria: padrao.categoria ?? 'bezerro',
      sexo: padrao.sexo ?? 'M',
      pesoEntradaKg: padrao.pesoMedioEstimadoKg ?? null,
      valorUnitario: padrao.valorPorCabeca ?? null,
    }))
  } catch (_) {
    error.value = 'Erro ao carregar compra'
  }
}

async function loadFazenda() {
  if (!fazendaId.value) return
  try { fazenda.value = await apiFetch<Fazenda>(`/fazendas/${fazendaId.value}`) } catch (_) { /* ignore */ }
}

async function loadLotes() {
  if (!fazendaId.value) return
  try {
    const res = await apiFetch<{ data: Lote[] }>(`/lotes?fazendaId=${fazendaId.value}&status=ativo&limit=200`)
    lotes.value = res.data ?? []
  } catch (_) { lotes.value = [] }
}

onMounted(async () => {
  await loadCompra()
  if (!error.value && compraStatus.value === 'pendente_atribuicao') {
    await Promise.all([loadFazenda(), loadLotes()])
  }
  loading.value = false
})

// Aplica o lote padrão a todas as linhas que o usuário ainda não sobrescreveu manualmente
watch(loteDestinoPadrao, (novo) => {
  for (const l of linhas.value) {
    if (!l.loteEditado) l.loteId = novo
  }
})
function onLoteLinhaChange(linha: LinhaAnimal) {
  linha.loteEditado = true
}

async function criarLoteRapido() {
  const nome = novoLoteNome.value.trim()
  if (!nome) return
  savingLote.value = true
  try {
    // fase/categoria não são informadas aqui — o lote se classifica sozinho
    // assim que os animais forem atribuídos a ele, logo abaixo.
    const novo = await apiFetch<Lote>('/lotes', {
      method: 'POST',
      body: JSON.stringify({
        nome,
        fazenda: fazendaId.value,
        dataEntrada: compraData.value?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
      }),
    })
    lotes.value = [...lotes.value, novo].sort((a, b) => a.nome.localeCompare(b.nome))
    loteDestinoPadrao.value = novo._id
    novoLoteNome.value = ''
    showNovoLote.value = false
  } catch (e: any) { alert(e.message) }
  finally { savingLote.value = false }
}

// Preenche brincos vazios em sequência a partir do valor informado — cobre o
// caso comum de brincar um lote inteiro com números seguidos.
function preencherSequencia() {
  if (brincoInicial.value == null) return
  let next = brincoInicial.value
  for (const l of linhas.value) {
    if (l.brinco == null) { l.brinco = next; next++ }
  }
}

const brincosDuplicados = computed(() => {
  const contagem = new Map<number, number>()
  for (const l of linhas.value) {
    if (l.brinco == null) continue
    contagem.set(l.brinco, (contagem.get(l.brinco) ?? 0) + 1)
  }
  return new Set([...contagem.entries()].filter(([, c]) => c > 1).map(([b]) => b))
})

const linhasIncompletas = computed(() =>
  linhas.value.filter(l => l.brinco == null || !l.loteId).length
)
const podeEnviar = computed(() => linhasIncompletas.value === 0 && brincosDuplicados.value.size === 0)

async function submit() {
  if (!podeEnviar.value) return
  submitting.value = true
  try {
    const animais = linhas.value.map(l => ({
      brinco: l.brinco,
      loteId: l.loteId,
      raca: l.raca || undefined,
      categoria: l.categoria || undefined,
      sexo: l.sexo,
      pesoEntradaKg: l.pesoEntradaKg ?? undefined,
      valorUnitario: l.valorUnitario ?? undefined,
    }))
    await apiFetch(`/compras-animais/${compraId}/atribuir`, { method: 'POST', body: JSON.stringify({ animais }) })
    router.push(`/agronegocio/compras/${compraId}`)
  } catch (e: any) { alert(e.message) }
  finally { submitting.value = false }
}

function cancel() {
  router.push(`/agronegocio/compras/${compraId}`)
}
</script>

<template>
  <div class="max-w-5xl mx-auto">
    <div class="flex items-center gap-3 mb-6">
      <button @click="cancel" class="text-gray-400 hover:text-gray-600">← Voltar</button>
      <div>
        <h1 class="text-xl font-bold text-gray-900">Atribuir Brinco e Lote</h1>
        <p v-if="fazenda" class="text-sm text-gray-500">{{ fazenda.nome }} — {{ linhas.length }} animal(is)</p>
      </div>
    </div>

    <div v-if="loading" class="text-center py-12 text-gray-400">Carregando...</div>
    <div v-else-if="error" class="text-red-500 py-8">{{ error }}</div>

    <div v-else class="space-y-6">
      <!-- Ferramentas em lote -->
      <div class="bg-white rounded-xl border border-gray-200 p-5">
        <h2 class="font-semibold text-gray-800 mb-3">Preenchimento em Lote</h2>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Lote Padrão</label>
            <div class="flex gap-2">
              <select v-model="loteDestinoPadrao" class="input-field flex-1">
                <option value="">— Selecionar —</option>
                <option v-for="l in lotes" :key="l._id" :value="l._id">{{ l.nome }}</option>
              </select>
              <button type="button" @click="showNovoLote = !showNovoLote"
                class="text-xs px-2 py-1 rounded-lg border border-dashed border-green-400 text-green-600 hover:bg-green-50 whitespace-nowrap">
                + Novo Lote
              </button>
            </div>
            <p class="text-xs text-gray-400 mt-1">Aplica a todas as linhas que você ainda não editou individualmente.</p>
            <div v-if="showNovoLote" class="mt-2 flex gap-2 flex-wrap">
              <input v-model="novoLoteNome" placeholder="Nome do lote" class="input-field flex-1 min-w-32 text-sm py-1.5" />
              <button type="button" @click="criarLoteRapido" :disabled="savingLote || !novoLoteNome.trim()"
                class="text-xs px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
                {{ savingLote ? '...' : 'Criar' }}
              </button>
              <button type="button" @click="showNovoLote = false" class="text-xs px-2 py-1.5 text-gray-400 hover:text-gray-600">✕</button>
            </div>
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Sequência de Brincos</label>
            <div class="flex gap-2">
              <input v-model.number="brincoInicial" type="number" min="1" placeholder="Brinco inicial" class="input-field flex-1" />
              <button type="button" @click="preencherSequencia" class="text-xs px-3 py-2 bg-gray-100 rounded-lg hover:bg-gray-200 whitespace-nowrap">
                Preencher sequência
              </button>
            </div>
            <p class="text-xs text-gray-400 mt-1">Preenche as linhas com brinco vazio, em sequência a partir do valor informado.</p>
          </div>
        </div>
      </div>

      <!-- Tabela de atribuição -->
      <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-sm min-w-[820px]">
            <thead class="bg-gray-50 text-xs text-gray-500 border-b">
              <tr>
                <th class="px-3 py-2 text-left font-medium w-10">#</th>
                <th class="px-3 py-2 text-left font-medium">Brinco *</th>
                <th class="px-3 py-2 text-left font-medium">Lote *</th>
                <th class="px-3 py-2 text-left font-medium">Raça</th>
                <th class="px-3 py-2 text-left font-medium">Categoria</th>
                <th class="px-3 py-2 text-left font-medium">Sexo</th>
                <th class="px-3 py-2 text-right font-medium">Peso (kg)</th>
                <th class="px-3 py-2 text-right font-medium">Valor (R$)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="(l, i) in linhas" :key="i" class="hover:bg-gray-50">
                <td class="px-3 py-1.5 text-gray-400">{{ i + 1 }}</td>
                <td class="px-3 py-1.5">
                  <input v-model.number="l.brinco" type="number" min="1"
                    class="input-field text-sm py-1 w-24"
                    :class="{ 'border-red-400 bg-red-50': l.brinco != null && brincosDuplicados.has(l.brinco) }" />
                </td>
                <td class="px-3 py-1.5">
                  <select v-model="l.loteId" @change="onLoteLinhaChange(l)" class="input-field text-sm py-1 w-36">
                    <option value="">—</option>
                    <option v-for="lo in lotes" :key="lo._id" :value="lo._id">{{ lo.nome }}</option>
                  </select>
                </td>
                <td class="px-3 py-1.5"><input v-model="l.raca" class="input-field text-sm py-1 w-28" /></td>
                <td class="px-3 py-1.5">
                  <select v-model="l.categoria" class="input-field text-sm py-1 w-28">
                    <option v-for="(label, key) in CAT_LABELS" :key="key" :value="key">{{ label }}</option>
                  </select>
                </td>
                <td class="px-3 py-1.5">
                  <select v-model="l.sexo" class="input-field text-sm py-1 w-16">
                    <option value="M">M</option>
                    <option value="F">F</option>
                  </select>
                </td>
                <td class="px-3 py-1.5"><input v-model.number="l.pesoEntradaKg" type="number" min="0" step="0.1" class="input-field text-sm py-1 w-20 text-right" /></td>
                <td class="px-3 py-1.5"><input v-model.number="l.valorUnitario" type="number" min="0" step="0.01" class="input-field text-sm py-1 w-24 text-right" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="flex items-center justify-between">
        <div class="text-sm">
          <span v-if="linhasIncompletas > 0" class="text-amber-600">{{ linhasIncompletas }} linha(s) sem brinco ou lote</span>
          <span v-if="brincosDuplicados.size > 0" class="text-red-600 ml-3">Brincos duplicados: {{ [...brincosDuplicados].join(', ') }}</span>
          <span v-if="podeEnviar" class="text-green-600">Pronto para confirmar</span>
        </div>
        <div class="flex gap-3">
          <button type="button" @click="cancel" class="btn-secondary px-6">Deixar Pendente</button>
          <button type="button" @click="submit" :disabled="!podeEnviar || submitting" class="btn-primary px-6">
            {{ submitting ? 'Salvando...' : `Confirmar ${linhas.length} Animais` }}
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
