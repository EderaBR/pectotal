<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiFetch } from '../../lib/api'

// ── Types ─────────────────────────────────────────────────────────────────────
interface AnimalAlvo {
  _id: string; brinco: number; nome?: string; categoria: string; sexo: string
}

interface Manejo {
  _id: string
  tipoManejo: string
  data: string
  fazenda?: { _id: string; nome: string }
  lote?: { _id: string; nome: string; fase: string }
  animaisAlvo: AnimalAlvo[]
  insumosUsados: Array<{ estoqueItemId: string; nomeItem: string; quantidade: number; unidade: string; custoUnitario?: number }>
  dadosVenda?: {
    compradorNome?: string; quantidadeAnimais: number; pesoTotalKg: number
    arrobasTotais?: number; valorPorArroba?: number; valorTotal: number
    notaFiscal?: string; destino?: string
  }
  dadosEntrada?: {
    fornecedorNome?: string; quantidadeAnimais: number; pesoTotalKg: number
    valorTotal: number; origemLocal?: string; notaFiscal?: string
  }
  dadosPesagem?: {
    quantidadeAnimais: number; pesoTotalKg: number
    pesagens?: Array<{
      brinco: string; pesoKg: number
      gmdDesdeAnterior?: number | null
      pesoEntradaKg?: number | null
      primeiraPesagemPesoKg?: number | null
      primeiraPesagemData?: string | null
    }>
  }
  dadosTrocaLote?: {
    loteDestino?: { _id: string; nome: string }
    executado: boolean
    executadoEm?: string
  }
  custoTotal?: number
  responsavel?: string
  observacao?: string
  createdAt: string
}

// ── State ─────────────────────────────────────────────────────────────────────
const route    = useRoute()
const router   = useRouter()
const manejoId = computed(() => route.params.id as string)

const manejo   = ref<Manejo | null>(null)
const loading  = ref(true)
const error    = ref('')

// Edit modal
const showEditModal  = ref(false)
const editSubmitting = ref(false)
const editForm = ref({ data: '', responsavel: '', observacao: '' })
const editLoteAnimais    = ref<Array<{ _id: string; brinco: number; nome?: string }>>([])
const editSelectedAnimais = ref<string[]>([])
const editAnimaisLoading  = ref(false)
const editPesagemPorAnimal = ref<Array<{ animalId: string; brinco: number; pesoKg: number | null }>>([])

function buildEditPesagens() {
  if (!manejo.value || manejo.value.tipoManejo !== 'pesagem') {
    editPesagemPorAnimal.value = []
    return
  }
  const pesagensExistentes = manejo.value.dadosPesagem?.pesagens ?? []
  const pesoByBrinco = new Map(pesagensExistentes.map(p => [p.brinco, p.pesoKg]))
  const fonte = editLoteAnimais.value.length > 0
    ? editLoteAnimais.value
    : manejo.value.animaisAlvo.map(a => ({ _id: a._id, brinco: a.brinco, nome: a.nome }))
  editPesagemPorAnimal.value = fonte.map(a => ({
    animalId: a._id,
    brinco:   a.brinco,
    pesoKg:   pesoByBrinco.get(String(a.brinco)) ?? null,
  }))
}

// Delete
const showDeleteConfirm = ref(false)
const deleteSubmitting  = ref(false)

// ── Type groups ───────────────────────────────────────────────────────────────
const TIPO_LABELS: Record<string, string> = {
  vacinacao: 'Vacinação', vermifugacao: 'Vermifugação', carrapaticida: 'Carrapaticida',
  exame_sanitario: 'Exame Sanitário', tratamento: 'Tratamento',
  inseminacao: 'Inseminação', diagnostico_gestacao: 'Diagnóstico de Gestação',
  parto: 'Parto', desmama: 'Desmama', monta_natural: 'Monta Natural',
  suplementacao: 'Suplementação', mineralizacao: 'Mineralização', troca_pasto: 'Troca de Pasto',
  pesagem: 'Pesagem',
  entrada_lote: 'Entrada de Lote', saida_abate: 'Saída p/ Abate', saida_venda: 'Saída p/ Venda',
  transferencia_area: 'Transferência de Área', mortalidade: 'Mortalidade',
  troca_lote: 'Troca de Lote', outro: 'Outro',
}

const TIPO_GRUPO: Record<string, string> = {
  vacinacao: 'sanitario', vermifugacao: 'sanitario', carrapaticida: 'sanitario',
  exame_sanitario: 'sanitario', tratamento: 'sanitario',
  inseminacao: 'reprodutivo', diagnostico_gestacao: 'reprodutivo',
  parto: 'reprodutivo', desmama: 'reprodutivo', monta_natural: 'reprodutivo',
  suplementacao: 'nutricional', mineralizacao: 'nutricional',
  troca_pasto: 'movimento', transferencia_area: 'movimento', mortalidade: 'movimento',
  troca_lote: 'troca_lote',
  pesagem: 'pesagem',
  entrada_lote: 'entrada',
  saida_abate: 'saida', saida_venda: 'saida',
  outro: 'outro',
}

const TIPO_BADGE: Record<string, string> = {
  sanitario:   'bg-yellow-100 text-yellow-700',
  reprodutivo: 'bg-pink-100 text-pink-700',
  nutricional: 'bg-green-100 text-green-700',
  pesagem:     'bg-blue-100 text-blue-700',
  entrada:     'bg-teal-100 text-teal-700',
  saida:       'bg-red-100 text-red-700',
  movimento:   'bg-purple-100 text-purple-700',
  troca_lote:  'bg-orange-100 text-orange-700',
  outro:       'bg-gray-100 text-gray-600',
}

const CATEGORIA_LABELS: Record<string, string> = {
  bezerro: 'Bezerro', bezerra: 'Bezerra', garrote: 'Garrote', novilho: 'Novilho',
  novilha: 'Novilha', touro: 'Touro', vaca: 'Vaca', boi: 'Boi',
}

// ── Computed ──────────────────────────────────────────────────────────────────
const grupo           = computed(() => manejo.value ? (TIPO_GRUPO[manejo.value.tipoManejo] ?? 'outro') : 'outro')
const showInsumos     = computed(() => ['sanitario', 'nutricional'].includes(grupo.value))
const showVenda       = computed(() => grupo.value === 'saida')
const showEntrada     = computed(() => grupo.value === 'entrada')
const showPesagem     = computed(() => grupo.value === 'pesagem')
const showTrocaLote   = computed(() => grupo.value === 'troca_lote')
const showAnimais     = computed(() => grupo.value !== 'entrada')

// ── Troca de Lote ─────────────────────────────────────────────────────────────
interface LoteOption { _id: string; nome: string; fase: string }
const trocaLoteDestino   = ref('')
const trocaLotes         = ref<LoteOption[]>([])
const trocaExecutando    = ref(false)
const trocaError         = ref('')

async function fetchLotesParaTroca() {
  if (!manejo.value?.fazenda?._id) return
  try {
    const res = await apiFetch<{ data: LoteOption[] }>(`/lotes?fazendaId=${manejo.value.fazenda._id}&status=ativo&limit=100`)
    trocaLotes.value = res.data ?? []
  } catch { trocaLotes.value = [] }
}

async function executarTroca() {
  if (!trocaLoteDestino.value || trocaExecutando.value) return
  trocaExecutando.value = true; trocaError.value = ''
  try {
    const updated = await apiFetch<Manejo>(`/manejo-agro/${manejoId.value}/executar-troca-lote`, {
      method: 'POST',
      body: JSON.stringify({ loteDestinoId: trocaLoteDestino.value }),
    })
    manejo.value = updated
  } catch (e: any) {
    trocaError.value = e.message ?? 'Erro ao executar transferência'
  } finally {
    trocaExecutando.value = false
  }
}

// ── Fetch ─────────────────────────────────────────────────────────────────────
async function fetchManejo() {
  loading.value = true; error.value = ''
  try {
    manejo.value = await apiFetch<Manejo>(`/manejo-agro/${manejoId.value}`)
    if (manejo.value.tipoManejo === 'troca_lote') fetchLotesParaTroca()
  } catch (e: any) { error.value = e.message }
  finally { loading.value = false }
}

// ── Edit ──────────────────────────────────────────────────────────────────────
async function openEdit() {
  if (!manejo.value) return
  editForm.value = {
    data:        manejo.value.data.slice(0, 10),
    responsavel: manejo.value.responsavel ?? '',
    observacao:  manejo.value.observacao ?? '',
  }
  editSelectedAnimais.value = manejo.value.animaisAlvo.map(a => a._id)

  // Load animals for lote if available
  if (manejo.value.lote) {
    editAnimaisLoading.value = true
    try {
      const res = await apiFetch<{ data: Array<{ _id: string; brinco: number; nome?: string }> }>(
        `/animais-agro?loteId=${manejo.value.lote._id}&status=ativo&limit=200`
      )
      editLoteAnimais.value = res.data
    } catch (_) { editLoteAnimais.value = [] }
    finally { editAnimaisLoading.value = false }
  } else {
    editLoteAnimais.value = []
  }
  buildEditPesagens()
  showEditModal.value = true
}

function toggleEditAnimal(id: string) {
  const idx = editSelectedAnimais.value.indexOf(id)
  if (idx === -1) editSelectedAnimais.value.push(id)
  else editSelectedAnimais.value.splice(idx, 1)
}

async function submitEdit() {
  editSubmitting.value = true
  try {
    let dadosPesagem: Manejo['dadosPesagem'] | undefined
    let animaisAlvo = editSelectedAnimais.value.length > 0 ? [...editSelectedAnimais.value] : []

    if (manejo.value?.tipoManejo === 'pesagem') {
      const filled = editPesagemPorAnimal.value.filter(p => p.pesoKg != null && p.pesoKg > 0)
      if (filled.length > 0) {
        const pesoTotalKg = filled.reduce((s, p) => s + (p.pesoKg ?? 0), 0)
        dadosPesagem = {
          quantidadeAnimais: filled.length,
          pesoTotalKg,
          pesagens: filled.map(p => ({ brinco: String(p.brinco), pesoKg: p.pesoKg! })),
        }
        const comPeso = new Set(filled.map(p => p.animalId))
        animaisAlvo = [...new Set([...animaisAlvo, ...comPeso])]
      }
    }

    manejo.value = await apiFetch<Manejo>(`/manejo-agro/${manejoId.value}`, {
      method: 'PATCH',
      body: JSON.stringify({
        data:          editForm.value.data || undefined,
        animaisAlvo,
        responsavel:   editForm.value.responsavel || undefined,
        observacao:    editForm.value.observacao || undefined,
        dadosPesagem,
      }),
    })
    showEditModal.value = false
  } catch (e: any) { alert(e.message) }
  finally { editSubmitting.value = false }
}

// ── Delete ────────────────────────────────────────────────────────────────────
async function confirmDelete() {
  deleteSubmitting.value = true
  try {
    await apiFetch(`/manejo-agro/${manejoId.value}`, { method: 'DELETE' })
    const fazendaId = typeof manejo.value?.fazenda === 'object' ? manejo.value?.fazenda?._id : manejo.value?.fazenda
    router.push(fazendaId ? `/agronegocio/fazendas/${fazendaId}/manejo` : '/agronegocio/fazendas')
  } catch (e: any) { alert(e.message) }
  finally { deleteSubmitting.value = false }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmtDate(d?: string) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}
function fmtNum(n?: number | null, dec = 1) {
  return n != null ? n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : '—'
}
function fmtBRL(n?: number | null) {
  return n != null ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'
}
function calcGmdTotal(pesoKg: number, primeiraPesoKg: number | null | undefined, primeiraData: string | null | undefined, manejoData: string) {
  if (!primeiraPesoKg || !primeiraData) return null
  const dias = (new Date(manejoData).getTime() - new Date(primeiraData).getTime()) / (1000 * 86400)
  if (dias <= 0) return null
  return (pesoKg - primeiraPesoKg) / dias
}

onMounted(fetchManejo)
</script>

<template>
  <div class="p-6 max-w-4xl mx-auto space-y-5">

    <div v-if="loading" class="text-gray-400 text-sm">Carregando...</div>
    <div v-else-if="error" class="text-red-600 text-sm">{{ error }}</div>

    <template v-else-if="manejo">

      <!-- ── Header ───────────────────────────────────────────────────────── -->
      <div class="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div class="flex items-center gap-3">
            <button @click="router.back()" class="text-gray-400 hover:text-gray-600 text-xl leading-none">←</button>
            <h1 class="text-xl font-bold text-gray-900">{{ TIPO_LABELS[manejo.tipoManejo] ?? manejo.tipoManejo }}</h1>
            <span :class="['px-2.5 py-0.5 rounded-full text-xs font-medium', TIPO_BADGE[grupo]]">
              {{ grupo }}
            </span>
          </div>
          <p class="mt-1 text-sm text-gray-500 ml-9">
            {{ fmtDate(manejo.data) }}
            <span v-if="manejo.fazenda"> · {{ manejo.fazenda.nome }}</span>
            <span v-if="manejo.lote"> · Lote: {{ manejo.lote.nome }}</span>
          </p>
        </div>
        <div class="flex gap-2">
          <button @click="openEdit" class="px-3 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Editar</button>
          <button @click="showDeleteConfirm = true" class="px-3 py-1.5 text-sm border border-red-200 text-red-600 rounded-lg hover:bg-red-50">Excluir</button>
        </div>
      </div>

      <!-- ── Info card ─────────────────────────────────────────────────────── -->
      <div class="bg-white border border-gray-200 rounded-xl p-5">
        <div class="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-sm">
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Data</p>
            <p class="text-gray-800">{{ fmtDate(manejo.data) }}</p>
          </div>
          <div v-if="manejo.responsavel">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Responsável</p>
            <p class="text-gray-800">{{ manejo.responsavel }}</p>
          </div>
          <div v-if="manejo.custoTotal">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Custo Total</p>
            <p class="font-semibold text-gray-800">{{ fmtBRL(manejo.custoTotal) }}</p>
          </div>
          <div v-if="manejo.animaisAlvo.length > 0">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Animais envolvidos</p>
            <p class="text-gray-800">{{ manejo.animaisAlvo.length }}</p>
          </div>
          <div v-if="manejo.observacao" class="col-span-2 md:col-span-4">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Observação</p>
            <p class="text-gray-700">{{ manejo.observacao }}</p>
          </div>
        </div>
      </div>

      <!-- ── Animais Alvo ───────────────────────────────────────────────────── -->
      <div v-if="showAnimais && manejo.animaisAlvo.length > 0" class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-3">Animais Envolvidos</h2>
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          <div v-for="a in manejo.animaisAlvo" :key="a._id"
            class="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2">
            <router-link :to="`/agronegocio/animais/${a._id}`"
              class="font-medium text-blue-600 hover:underline text-sm">#{{ a.brinco }}</router-link>
            <span class="text-xs text-gray-500">{{ CATEGORIA_LABELS[a.categoria] ?? a.categoria }}</span>
            <span class="text-xs text-gray-400">{{ a.sexo }}</span>
          </div>
        </div>
      </div>
      <div v-else-if="showAnimais" class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-1">Animais Envolvidos</h2>
        <p class="text-sm text-gray-400">Nenhum animal específico registrado — manejo aplicado ao lote inteiro.</p>
      </div>

      <!-- ── Troca de Lote ─────────────────────────────────────────────────── -->
      <div v-if="showTrocaLote" class="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
        <h2 class="text-base font-semibold text-gray-800">Transferência de Lote</h2>

        <!-- Already executed -->
        <template v-if="manejo.dadosTrocaLote?.executado">
          <div class="flex items-center gap-2 text-sm text-green-700 bg-green-50 rounded-lg px-4 py-3">
            <svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
            </svg>
            <span>
              Transferência executada
              <span v-if="manejo.dadosTrocaLote.executadoEm"> em {{ fmtDate(manejo.dadosTrocaLote.executadoEm) }}</span>
              <span v-if="manejo.dadosTrocaLote.loteDestino"> → <strong>{{ manejo.dadosTrocaLote.loteDestino.nome }}</strong></span>
            </span>
          </div>
        </template>

        <!-- Pending execution -->
        <template v-else>
          <p class="text-sm text-gray-500">
            Selecione o lote de destino e confirme para mover os <strong>{{ manejo.animaisAlvo.length }} animal(is)</strong> listados acima.
          </p>
          <div class="flex flex-wrap gap-3 items-end">
            <div class="flex-1 min-w-48">
              <label class="block text-xs text-gray-500 mb-1">Lote de destino</label>
              <select v-model="trocaLoteDestino" class="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 bg-white">
                <option value="">Selecione um lote...</option>
                <option v-for="l in trocaLotes" :key="l._id" :value="l._id"
                  :disabled="l._id === manejo.lote?._id">
                  {{ l.nome }} ({{ l.fase }}){{ l._id === manejo.lote?._id ? ' — lote atual' : '' }}
                </option>
              </select>
            </div>
            <button
              @click="executarTroca"
              :disabled="!trocaLoteDestino || trocaExecutando"
              class="px-4 py-2 text-sm bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white rounded-lg font-medium"
            >
              {{ trocaExecutando ? 'Transferindo...' : 'Executar Transferência' }}
            </button>
          </div>
          <p v-if="trocaError" class="text-sm text-red-600">{{ trocaError }}</p>
        </template>
      </div>

      <!-- ── Insumos ────────────────────────────────────────────────────────── -->
      <div v-if="showInsumos && manejo.insumosUsados.length > 0" class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-3">Insumos Utilizados</h2>
        <table class="w-full text-sm">
          <thead>
            <tr class="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
              <th class="px-4 py-2">Item</th>
              <th class="px-4 py-2 text-right">Quantidade</th>
              <th class="px-4 py-2">Unidade</th>
              <th class="px-4 py-2 text-right">Custo Unit.</th>
              <th class="px-4 py-2 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="ins in manejo.insumosUsados" :key="ins.nomeItem" class="hover:bg-gray-50">
              <td class="px-4 py-2.5 font-medium">{{ ins.nomeItem }}</td>
              <td class="px-4 py-2.5 text-right">{{ fmtNum(ins.quantidade, 3) }}</td>
              <td class="px-4 py-2.5 text-gray-500">{{ ins.unidade }}</td>
              <td class="px-4 py-2.5 text-right">{{ fmtBRL(ins.custoUnitario) }}</td>
              <td class="px-4 py-2.5 text-right">
                {{ ins.custoUnitario ? fmtBRL(ins.quantidade * ins.custoUnitario) : '—' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- ── Dados Venda ────────────────────────────────────────────────────── -->
      <div v-if="showVenda && manejo.dadosVenda" class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-4">Dados da Venda / Saída</h2>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-sm">
          <div v-if="manejo.dadosVenda.compradorNome">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Comprador</p>
            <p class="text-gray-800">{{ manejo.dadosVenda.compradorNome }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Qtd. Animais</p>
            <p class="text-gray-800 font-semibold">{{ manejo.dadosVenda.quantidadeAnimais }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Peso Total</p>
            <p class="text-gray-800">{{ fmtNum(manejo.dadosVenda.pesoTotalKg) }} kg</p>
          </div>
          <div v-if="manejo.dadosVenda.arrobasTotais">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Arrobas Totais</p>
            <p class="text-gray-800">{{ fmtNum(manejo.dadosVenda.arrobasTotais, 2) }} @</p>
          </div>
          <div v-if="manejo.dadosVenda.valorPorArroba">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Valor / @</p>
            <p class="text-gray-800">{{ fmtBRL(manejo.dadosVenda.valorPorArroba) }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Valor Total</p>
            <p class="text-gray-800 font-semibold">{{ fmtBRL(manejo.dadosVenda.valorTotal) }}</p>
          </div>
          <div v-if="manejo.dadosVenda.notaFiscal">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Nota Fiscal</p>
            <p class="text-gray-800">{{ manejo.dadosVenda.notaFiscal }}</p>
          </div>
          <div v-if="manejo.dadosVenda.destino">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Destino</p>
            <p class="text-gray-800">{{ manejo.dadosVenda.destino }}</p>
          </div>
        </div>
      </div>

      <!-- ── Dados Entrada ──────────────────────────────────────────────────── -->
      <div v-if="showEntrada && manejo.dadosEntrada" class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-4">Dados de Entrada</h2>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-sm">
          <div v-if="manejo.dadosEntrada.fornecedorNome">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Fornecedor</p>
            <p class="text-gray-800">{{ manejo.dadosEntrada.fornecedorNome }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Qtd. Animais</p>
            <p class="text-gray-800 font-semibold">{{ manejo.dadosEntrada.quantidadeAnimais }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Peso Total</p>
            <p class="text-gray-800">{{ fmtNum(manejo.dadosEntrada.pesoTotalKg) }} kg</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Valor Total</p>
            <p class="text-gray-800 font-semibold">{{ fmtBRL(manejo.dadosEntrada.valorTotal) }}</p>
          </div>
          <div v-if="manejo.dadosEntrada.origemLocal">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Origem / Local</p>
            <p class="text-gray-800">{{ manejo.dadosEntrada.origemLocal }}</p>
          </div>
          <div v-if="manejo.dadosEntrada.notaFiscal">
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Nota Fiscal</p>
            <p class="text-gray-800">{{ manejo.dadosEntrada.notaFiscal }}</p>
          </div>
        </div>
      </div>

      <!-- ── Dados Pesagem ──────────────────────────────────────────────────── -->
      <div v-if="showPesagem && manejo.dadosPesagem" class="bg-white border border-gray-200 rounded-xl p-5">
        <h2 class="text-base font-semibold text-gray-800 mb-4">Dados de Pesagem</h2>
        <div class="grid grid-cols-2 gap-x-6 gap-y-3 text-sm mb-4">
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Qtd. Animais</p>
            <p class="text-gray-800">{{ manejo.dadosPesagem.quantidadeAnimais }}</p>
          </div>
          <div>
            <p class="text-gray-400 text-xs uppercase tracking-wide mb-0.5">Peso Total</p>
            <p class="text-gray-800">{{ fmtNum(manejo.dadosPesagem.pesoTotalKg) }} kg</p>
          </div>
        </div>
        <div v-if="manejo.dadosPesagem.pesagens && manejo.dadosPesagem.pesagens.length > 0" class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <th class="px-4 py-2 text-left">Brinco</th>
                <th class="px-4 py-2 text-right">Peso Entrada (kg)</th>
                <th class="px-4 py-2 text-right">Peso (kg)</th>
                <th class="px-4 py-2 text-right">GMD – Últ. Pesagem (kg/dia)</th>
                <th class="px-4 py-2 text-right">GMD Médio Total (kg/dia)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="p in manejo.dadosPesagem.pesagens" :key="p.brinco" class="hover:bg-gray-50">
                <td class="px-4 py-2">#{{ p.brinco }}</td>
                <td class="px-4 py-2 text-right">{{ fmtNum(p.pesoEntradaKg, 1) }}</td>
                <td class="px-4 py-2 text-right font-medium">{{ fmtNum(p.pesoKg) }}</td>
                <td class="px-4 py-2 text-right">{{ fmtNum(p.gmdDesdeAnterior, 1) }}</td>
                <td class="px-4 py-2 text-right">
                  {{ fmtNum(calcGmdTotal(p.pesoKg, p.primeiraPesagemPesoKg, p.primeiraPesagemData, manejo.data), 1) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </template>

    <!-- ── Edit Modal ──────────────────────────────────────────────────────── -->
    <div v-if="showEditModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-xl shadow-xl w-full max-w-md overflow-y-auto max-h-[90vh] p-6">
        <h2 class="text-lg font-semibold mb-4">Editar Manejo</h2>
        <div class="space-y-3">
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Data</label>
            <input v-model="editForm.data" type="date" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Responsável</label>
            <input v-model="editForm.responsavel" placeholder="Responsável" class="input-field w-full" />
          </div>
          <div>
            <label class="text-xs text-gray-500 mb-1 block">Observação</label>
            <textarea v-model="editForm.observacao" rows="2" class="input-field w-full" />
          </div>

          <!-- Animal selection -->
          <div v-if="manejo && showAnimais" class="border border-gray-200 rounded-lg p-3">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-medium text-gray-600">
                Animais Alvo
                <span v-if="editSelectedAnimais.length > 0" class="ml-1 text-green-600">({{ editSelectedAnimais.length }})</span>
              </span>
              <button @click="editSelectedAnimais = editLoteAnimais.map(a => a._id)" type="button"
                class="text-xs text-blue-600 hover:underline">Todos</button>
            </div>
            <div v-if="editAnimaisLoading" class="text-xs text-gray-400">Carregando...</div>
            <div v-else-if="editLoteAnimais.length === 0" class="text-xs text-gray-400">Sem lote associado</div>
            <div v-else class="max-h-40 overflow-y-auto space-y-1">
              <label v-for="a in editLoteAnimais" :key="a._id"
                class="flex items-center gap-2 text-sm cursor-pointer hover:bg-gray-50 rounded px-1 py-0.5">
                <input type="checkbox" :value="a._id" :checked="editSelectedAnimais.includes(a._id)"
                  @change="toggleEditAnimal(a._id)" class="rounded" />
                <span class="font-medium">#{{ a.brinco }}</span>
                <span v-if="a.nome" class="text-gray-500">{{ a.nome }}</span>
              </label>
            </div>
          </div>

          <!-- Pesagem: per-animal weight inputs -->
          <div v-if="showPesagem && editPesagemPorAnimal.length > 0" class="border border-blue-200 rounded-lg p-3">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-medium text-blue-700">Pesos por Animal (kg)</span>
              <span class="text-xs text-gray-400">
                Total: {{ editPesagemPorAnimal.filter(p => p.pesoKg).reduce((s, p) => s + (p.pesoKg ?? 0), 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) }} kg
              </span>
            </div>
            <div class="max-h-52 overflow-y-auto space-y-1.5">
              <div v-for="p in editPesagemPorAnimal" :key="p.animalId"
                class="flex items-center gap-2">
                <span class="text-xs font-medium text-gray-700 w-14 shrink-0">#{{ p.brinco }}</span>
                <input
                  v-model.number="p.pesoKg"
                  type="number" step="0.1" min="0" placeholder="—"
                  class="input-field flex-1 text-sm py-1" />
                <span class="text-xs text-gray-400">kg</span>
              </div>
            </div>
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="showEditModal = false" class="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Cancelar</button>
          <button @click="submitEdit" :disabled="editSubmitting"
            class="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 disabled:opacity-50">
            {{ editSubmitting ? 'Salvando...' : 'Salvar' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ── Delete Confirm ──────────────────────────────────────────────────── -->
    <div v-if="showDeleteConfirm" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold mb-2">Confirmar Exclusão</h2>
        <p class="text-sm text-gray-600 mb-5">Excluir permanentemente este manejo de <strong>{{ TIPO_LABELS[manejo?.tipoManejo ?? ''] }}</strong>?</p>
        <div class="flex gap-3">
          <button @click="showDeleteConfirm = false" class="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Cancelar</button>
          <button @click="confirmDelete" :disabled="deleteSubmitting"
            class="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700 disabled:opacity-50">
            {{ deleteSubmitting ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>

  </div>
</template>
