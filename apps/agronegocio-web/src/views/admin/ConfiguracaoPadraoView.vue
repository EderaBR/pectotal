<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { apiFetch } from '../../lib/api'

interface Categoria { _id: string; nome: string; ativo: boolean; excluirDeRelatorios: boolean }
interface Fazenda { _id: string; nome: string }
interface Lote { _id: string; nome: string; fase: string; categoria: string }

// ── Import Animais — 3-step wizard ─────────────────────────────────────────
// Step 1: select fazenda + upload CSV
// Step 2: map CSV lote names → existing lotes (or "create new")
// Step 3: running + result

type ImportStep = 'setup' | 'mapping' | 'result'
const importStep = ref<ImportStep>('setup')

const fazendas = ref<Fazenda[]>([])
const importFazendaId = ref('')
const existingLotes = ref<Lote[]>([])

const csvFile = ref<File | null>(null)
const csvContent = ref('')
const csvHeaders = ref<string[]>([])
const csvPreview = ref<string[][]>([])
const csvLoteNames = ref<string[]>([])   // unique lote names from CSV
const csvRowCount = ref(0)

// mapping: csvLoteName → existing loteId  OR  'new'
const loteMapping = ref<Record<string, string>>({})

const importLoading = ref(false)
const importResult = ref<{ imported: number; skipped: number; errors: string[] } | null>(null)
const importError = ref<string | null>(null)

const PREVIEW_COLS = ['Número', 'Sexo', 'Lote', 'Categoria', 'Raça', 'No Lote Desde', 'Peso', 'Situação']

async function loadFazendas() {
  try {
    const res = await apiFetch<{ data: Fazenda[] }>('/fazendas?limit=100')
    fazendas.value = res.data
  } catch { fazendas.value = [] }
}

async function loadLotesDaFazenda() {
  if (!importFazendaId.value) return
  try {
    const res = await apiFetch<{ data: Lote[] }>(`/lotes?fazendaId=${importFazendaId.value}&limit=200`)
    existingLotes.value = res.data
  } catch { existingLotes.value = [] }
}

function parseCSVLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false
  for (const ch of line) {
    if (ch === '"') { inQuotes = !inQuotes }
    else if (ch === ',' && !inQuotes) { fields.push(current); current = '' }
    else { current += ch }
  }
  fields.push(current)
  return fields
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  csvFile.value = input.files?.[0] ?? null
  csvContent.value = ''
  csvHeaders.value = []
  csvPreview.value = []
  csvLoteNames.value = []
  csvRowCount.value = 0
  importResult.value = null
  importError.value = null
  if (!csvFile.value) return

  const reader = new FileReader()
  reader.onload = (ev) => {
    const text = ev.target?.result as string
    csvContent.value = text
    const lines = text.split(/\r?\n/).filter(l => l.trim() !== '')
    if (lines.length < 2) return
    const headers = parseCSVLine(lines[0])
    csvHeaders.value = headers
    csvRowCount.value = lines.length - 1
    csvPreview.value = lines.slice(1, 6).map(l => parseCSVLine(l))

    const loteIdx = headers.indexOf('Lote')
    if (loteIdx >= 0) {
      const names = new Set<string>()
      lines.slice(1).forEach(l => {
        const cols = parseCSVLine(l)
        const name = cols[loteIdx]?.trim()
        if (name) names.add(name)
      })
      csvLoteNames.value = [...names]
    }
  }
  reader.readAsText(csvFile.value, 'UTF-8')
}

async function goToMapping() {
  if (!importFazendaId.value || !csvFile.value || csvRowCount.value === 0) return
  await loadLotesDaFazenda()
  // Pre-fill mapping: try to auto-match by name
  const mapping: Record<string, string> = {}
  for (const csvName of csvLoteNames.value) {
    const match = existingLotes.value.find(
      l => l.nome.trim().toLowerCase() === csvName.trim().toLowerCase()
    )
    mapping[csvName] = match ? match._id : 'new'
  }
  loteMapping.value = mapping
  importStep.value = 'mapping'
}

function previewCell(row: string[], col: string) {
  const i = csvHeaders.value.indexOf(col)
  return i >= 0 ? (row[i] ?? '') : '—'
}

const mappingValid = () => csvLoteNames.value.every(n => loteMapping.value[n])

async function runImport() {
  if (!mappingValid()) return
  importLoading.value = true
  importResult.value = null
  importError.value = null
  importStep.value = 'result'
  try {
    const res = await apiFetch<{ imported: number; skipped: number; errors: string[] }>(
      '/animais-agro/importar',
      {
        method: 'POST',
        body: JSON.stringify({
          fazendaId: importFazendaId.value,
          csvContent: csvContent.value,
          loteMapping: loteMapping.value,
        }),
      }
    )
    importResult.value = res
  } catch (err: any) {
    importError.value = err.message
  } finally {
    importLoading.value = false
  }
}

function resetImport() {
  importStep.value = 'setup'
  csvFile.value = null
  csvContent.value = ''
  csvHeaders.value = []
  csvPreview.value = []
  csvLoteNames.value = []
  csvRowCount.value = 0
  loteMapping.value = {}
  importResult.value = null
  importError.value = null
}

// ── Import Pesagem ──────────────────────────────────────────────────────────
type PesagemImportStep = 'setup' | 'result'
const pesagemStep     = ref<PesagemImportStep>('setup')
const pesagemFazendaId = ref('')
const pesagemDate     = ref('')
const pesagemFile     = ref<File | null>(null)
const pesagemContent  = ref('')
const pesagemRowCount = ref(0)
const pesagemPreview  = ref<Array<{ numero: string; peso: string }>>([])
const pesagemLoading  = ref(false)
const pesagemResult   = ref<{ imported: number; skipped: number; notFound: number; errors: string[] } | null>(null)
const pesagemError    = ref<string | null>(null)

function onPesagemFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  pesagemFile.value = input.files?.[0] ?? null
  pesagemContent.value = ''
  pesagemRowCount.value = 0
  pesagemPreview.value = []
  pesagemResult.value = null
  pesagemError.value = null
  if (!pesagemFile.value) return

  const reader = new FileReader()
  reader.onload = (ev) => {
    const text = ev.target?.result as string
    pesagemContent.value = text
    const lines = text.split(/\r?\n/).filter(l => l.trim() !== '')
    if (lines.length < 2) return
    const headers = parseCSVLine(lines[0])
    const iNumero = headers.indexOf('Número')
    const iPeso   = headers.indexOf('Peso')
    pesagemRowCount.value = lines.length - 1
    pesagemPreview.value = lines.slice(1, 6).map(l => {
      const cols = parseCSVLine(l)
      return { numero: cols[iNumero] ?? '', peso: cols[iPeso] ?? '' }
    })
  }
  reader.readAsText(pesagemFile.value, 'UTF-8')
}

async function runPesagemImport() {
  if (!pesagemFazendaId.value || !pesagemContent.value || !pesagemDate.value) return
  pesagemLoading.value = true
  pesagemResult.value = null
  pesagemError.value = null
  pesagemStep.value = 'result'
  try {
    pesagemResult.value = await apiFetch<{ imported: number; skipped: number; notFound: number; errors: string[] }>(
      '/animais-agro/importar-pesagem',
      { method: 'POST', body: JSON.stringify({ fazendaId: pesagemFazendaId.value, csvContent: pesagemContent.value, dataPesagem: pesagemDate.value }) }
    )
  } catch (err: any) {
    pesagemError.value = err.message
  } finally {
    pesagemLoading.value = false
  }
}

function resetPesagemImport() {
  pesagemStep.value = 'setup'
  pesagemFile.value = null
  pesagemContent.value = ''
  pesagemRowCount.value = 0
  pesagemPreview.value = []
  pesagemResult.value = null
  pesagemError.value = null
}

const categorias = ref<Categoria[]>([])
const novaCategoria = ref('')
const editandoCategoria = ref<{ id: string; nome: string } | null>(null)
const categoriaLoading = ref(false)
const categoriaError = ref<string | null>(null)

async function loadCategorias() {
  try {
    categorias.value = await apiFetch<Categoria[]>('/despesas/categorias')
  } catch {
    categorias.value = []
  }
}

async function adicionarCategoria() {
  if (!novaCategoria.value.trim()) return
  categoriaLoading.value = true
  categoriaError.value = null
  try {
    await apiFetch('/despesas/categorias', {
      method: 'POST',
      body: JSON.stringify({ nome: novaCategoria.value.trim() }),
    })
    novaCategoria.value = ''
    await loadCategorias()
  } catch (err: any) {
    categoriaError.value = err.message
  } finally {
    categoriaLoading.value = false
  }
}

function iniciarEdicao(c: Categoria) {
  editandoCategoria.value = { id: c._id, nome: c.nome }
}

async function salvarEdicaoCategoria() {
  if (!editandoCategoria.value) return
  categoriaLoading.value = true
  categoriaError.value = null
  try {
    await apiFetch(`/despesas/categorias/${editandoCategoria.value.id}`, {
      method: 'PUT',
      body: JSON.stringify({ nome: editandoCategoria.value.nome }),
    })
    editandoCategoria.value = null
    await loadCategorias()
  } catch (err: any) {
    categoriaError.value = err.message
  } finally {
    categoriaLoading.value = false
  }
}

async function toggleExcluirRelatorio(c: Categoria) {
  try {
    await apiFetch(`/despesas/categorias/${c._id}`, {
      method: 'PUT',
      body: JSON.stringify({ nome: c.nome, excluirDeRelatorios: !c.excluirDeRelatorios }),
    })
    c.excluirDeRelatorios = !c.excluirDeRelatorios
  } catch (err: any) {
    categoriaError.value = err.message
  }
}

async function excluirCategoria(id: string) {
  if (!confirm('Excluir esta categoria?')) return
  categoriaError.value = null
  try {
    await apiFetch(`/despesas/categorias/${id}`, { method: 'DELETE' })
    await loadCategorias()
  } catch (err: any) {
    categoriaError.value = err.message
  }
}

onMounted(() => { loadCategorias(); loadFazendas() })
</script>

<template>
  <div class="max-w-3xl space-y-8">
    <div class="border-b border-gray-200 pb-4">
      <h2 class="text-2xl font-bold text-gray-800">Configurações — Agronegócio</h2>
      <p class="mt-1 text-sm text-gray-500">Parametrização da unidade de negócio de Agronegócio.</p>
    </div>

    <!-- ── IMPORTAR ANIMAIS ──────────────────────────────────────────────────── -->
    <div class="space-y-4">
      <div class="flex items-center gap-3">
        <h2 class="text-xs font-bold text-gray-400 uppercase tracking-widest">Importação de Dados</h2>
        <div class="flex-1 border-t border-gray-200"></div>
      </div>

      <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <!-- Header with step indicator -->
        <div class="px-6 pt-5 pb-4 border-b border-gray-100">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-gray-700">Importar Animais via CSV</h3>
            <div class="flex items-center gap-2 text-xs text-gray-400">
              <span :class="importStep === 'setup' ? 'text-green-600 font-semibold' : ''">1. Arquivo</span>
              <span>›</span>
              <span :class="importStep === 'mapping' ? 'text-green-600 font-semibold' : ''">2. Mapear Lotes</span>
              <span>›</span>
              <span :class="importStep === 'result' ? 'text-green-600 font-semibold' : ''">3. Resultado</span>
            </div>
          </div>
        </div>

        <!-- ── STEP 1: Fazenda + File ──────────────────────────────────────── -->
        <div v-if="importStep === 'setup'" class="px-6 py-6 space-y-5">
          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Fazenda de destino</label>
            <select v-model="importFazendaId" class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500">
              <option value="">— Selecione —</option>
              <option v-for="f in fazendas" :key="f._id" :value="f._id">{{ f.nome }}</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Arquivo CSV</label>
            <input type="file" accept=".csv,text/csv" @change="onFileChange"
              class="block w-full text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-green-50 file:text-green-700 hover:file:bg-green-100" />
          </div>

          <!-- Preview -->
          <div v-if="csvPreview.length > 0">
            <div class="flex items-center justify-between mb-2">
              <p class="text-xs font-medium text-gray-500">Pré-visualização — {{ csvRowCount }} animais encontrados</p>
            </div>
            <div class="overflow-x-auto rounded-lg border border-gray-200">
              <table class="w-full text-xs">
                <thead class="bg-gray-50 border-b">
                  <tr>
                    <th v-for="col in PREVIEW_COLS" :key="col" class="px-3 py-2 text-left font-medium text-gray-500 whitespace-nowrap">{{ col }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100">
                  <tr v-for="(row, i) in csvPreview" :key="i">
                    <td v-for="col in PREVIEW_COLS" :key="col" class="px-3 py-1.5 whitespace-nowrap">{{ previewCell(row, col) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="text-xs text-gray-400 mt-1">Mostrando 5 de {{ csvRowCount }} linhas.</p>
          </div>

          <div class="flex justify-end">
            <button @click="goToMapping"
              :disabled="!importFazendaId || !csvFile || csvRowCount === 0"
              class="px-5 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
              Próximo: Mapear Lotes →
            </button>
          </div>
        </div>

        <!-- ── STEP 2: Lote Mapping ────────────────────────────────────────── -->
        <div v-if="importStep === 'mapping'" class="px-6 py-6 space-y-5">
          <p class="text-sm text-gray-600">
            O CSV contém <strong>{{ csvLoteNames.length }}</strong> lote(s). Para cada um, escolha o lote de destino na fazenda ou crie um novo.
          </p>

          <div class="rounded-lg border border-gray-200 overflow-hidden">
            <table class="w-full text-sm">
              <thead class="bg-gray-50 border-b">
                <tr>
                  <th class="px-4 py-3 text-left font-medium text-gray-600">Lote no CSV</th>
                  <th class="px-4 py-3 text-left font-medium text-gray-600">Qtd animais</th>
                  <th class="px-4 py-3 text-left font-medium text-gray-600">Destino na fazenda</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100">
                <tr v-for="csvName in csvLoteNames" :key="csvName">
                  <td class="px-4 py-3 font-mono text-gray-800">{{ csvName }}</td>
                  <td class="px-4 py-3 text-gray-500 text-xs">
                    {{ csvPreview.filter(r => previewCell(r, 'Lote') === csvName).length }}
                    <span class="text-gray-400">(prévia)</span>
                  </td>
                  <td class="px-4 py-3">
                    <select v-model="loteMapping[csvName]"
                      class="w-full px-2 py-1.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                      :class="loteMapping[csvName] ? 'border-gray-300' : 'border-red-300'">
                      <option value="">— Selecione —</option>
                      <option value="new">✚ Criar novo lote "{{ csvName }}"</option>
                      <option v-for="l in existingLotes" :key="l._id" :value="l._id">
                        {{ l.nome }} ({{ l.fase }})
                      </option>
                    </select>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-if="existingLotes.length === 0" class="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Nenhum lote cadastrado nesta fazenda ainda. Todos serão criados como novos.
          </div>

          <div class="flex justify-between">
            <button @click="importStep = 'setup'" class="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50">
              ← Voltar
            </button>
            <button @click="runImport" :disabled="!mappingValid()"
              class="px-5 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
              Confirmar e Importar ({{ csvRowCount }} animais)
            </button>
          </div>
        </div>

        <!-- ── STEP 3: Result ──────────────────────────────────────────────── -->
        <div v-if="importStep === 'result'" class="px-6 py-6 space-y-4">
          <div v-if="importLoading" class="text-center py-8">
            <div class="text-gray-400 text-sm animate-pulse">Processando {{ csvRowCount }} animais…</div>
          </div>

          <template v-else>
            <div v-if="importError" class="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              {{ importError }}
            </div>

            <div v-if="importResult">
              <div class="flex gap-8 mb-4">
                <div class="text-center">
                  <div class="text-3xl font-bold text-green-600">{{ importResult.imported }}</div>
                  <div class="text-xs text-gray-500 mt-1">importados</div>
                </div>
                <div class="text-center">
                  <div class="text-3xl font-bold text-amber-500">{{ importResult.skipped }}</div>
                  <div class="text-xs text-gray-500 mt-1">ignorados (já existiam)</div>
                </div>
                <div class="text-center">
                  <div class="text-3xl font-bold text-red-500">{{ importResult.errors.length }}</div>
                  <div class="text-xs text-gray-500 mt-1">erros</div>
                </div>
              </div>

              <div v-if="importResult.errors.length > 0" class="rounded-lg border border-red-200 overflow-hidden">
                <div class="bg-red-50 px-4 py-2 text-xs font-medium text-red-700 border-b border-red-200">
                  Erros de importação
                </div>
                <ul class="max-h-48 overflow-y-auto divide-y divide-red-100">
                  <li v-for="(e, i) in importResult.errors" :key="i" class="px-4 py-1.5 text-xs text-red-600 font-mono">{{ e }}</li>
                </ul>
              </div>
            </div>

            <button @click="resetImport" class="text-sm text-green-700 hover:underline">
              ← Nova importação
            </button>
          </template>
        </div>
      </div>

      <!-- ── IMPORTAR PESAGEM ────────────────────────────────────────────────── -->
      <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div class="px-6 pt-5 pb-4 border-b border-gray-100">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-gray-700">Importar Pesagens via CSV</h3>
            <div class="flex items-center gap-2 text-xs text-gray-400">
              <span :class="pesagemStep === 'setup' ? 'text-green-600 font-semibold' : ''">1. Arquivo</span>
              <span>›</span>
              <span :class="pesagemStep === 'result' ? 'text-green-600 font-semibold' : ''">2. Resultado</span>
            </div>
          </div>
        </div>

        <!-- ── STEP 1: Setup ──────────────────────────────────────────────── -->
        <div v-if="pesagemStep === 'setup'" class="px-6 py-6 space-y-5">
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-medium text-gray-500 mb-1">Fazenda</label>
              <select v-model="pesagemFazendaId" class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500">
                <option value="">— Selecione —</option>
                <option v-for="f in fazendas" :key="f._id" :value="f._id">{{ f.nome }}</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-500 mb-1">Data da pesagem</label>
              <input v-model="pesagemDate" type="date"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
            </div>
          </div>

          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Arquivo CSV</label>
            <input type="file" accept=".csv,text/csv" @change="onPesagemFileChange"
              class="block w-full text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-green-50 file:text-green-700 hover:file:bg-green-100" />
          </div>

          <div v-if="pesagemPreview.length > 0">
            <p class="text-xs font-medium text-gray-500 mb-2">
              Pré-visualização — {{ pesagemRowCount }} animal(is) no arquivo
            </p>
            <div class="rounded-lg border border-gray-200 overflow-hidden">
              <table class="w-full text-xs">
                <thead class="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th class="px-3 py-2 text-left font-medium text-gray-500">Número (Brinco)</th>
                    <th class="px-3 py-2 text-right font-medium text-gray-500">Peso (kg)</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100">
                  <tr v-for="(row, i) in pesagemPreview" :key="i" class="text-gray-700">
                    <td class="px-3 py-2 font-mono">{{ row.numero }}</td>
                    <td class="px-3 py-2 text-right">{{ row.peso }}</td>
                  </tr>
                  <tr v-if="pesagemRowCount > 5">
                    <td colspan="2" class="px-3 py-2 text-gray-400 italic text-center">
                      + {{ pesagemRowCount - 5 }} mais...
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <button
            @click="runPesagemImport"
            :disabled="!pesagemFazendaId || !pesagemDate || pesagemRowCount === 0"
            class="w-full py-2.5 bg-green-600 hover:bg-green-700 disabled:bg-gray-200 disabled:text-gray-400 text-white text-sm font-medium rounded-lg transition-colors">
            Importar {{ pesagemRowCount > 0 ? pesagemRowCount + ' pesagens' : '' }}
          </button>
        </div>

        <!-- ── STEP 2: Result ──────────────────────────────────────────────── -->
        <div v-if="pesagemStep === 'result'" class="px-6 py-6 space-y-4">
          <div v-if="pesagemLoading" class="text-center py-8">
            <p class="text-sm text-gray-400">Importando pesagens...</p>
          </div>
          <template v-else>
            <div v-if="pesagemError" class="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              {{ pesagemError }}
            </div>
            <div v-if="pesagemResult">
              <div class="grid grid-cols-4 gap-3 mb-4">
                <div class="bg-green-50 rounded-lg p-4 text-center">
                  <div class="text-3xl font-bold text-green-600">{{ pesagemResult.imported }}</div>
                  <div class="text-xs text-gray-500 mt-1">importadas</div>
                </div>
                <div class="bg-amber-50 rounded-lg p-4 text-center">
                  <div class="text-3xl font-bold text-amber-500">{{ pesagemResult.skipped }}</div>
                  <div class="text-xs text-gray-500 mt-1">já existiam</div>
                </div>
                <div class="bg-gray-50 rounded-lg p-4 text-center">
                  <div class="text-3xl font-bold text-gray-500">{{ pesagemResult.notFound }}</div>
                  <div class="text-xs text-gray-500 mt-1">não encontrados</div>
                </div>
                <div class="bg-red-50 rounded-lg p-4 text-center">
                  <div class="text-3xl font-bold text-red-500">{{ pesagemResult.errors.length }}</div>
                  <div class="text-xs text-gray-500 mt-1">erros</div>
                </div>
              </div>
              <div v-if="pesagemResult.errors.length > 0" class="rounded-lg border border-red-200 overflow-hidden">
                <div class="px-4 py-2 bg-red-50 text-xs font-semibold text-red-700 border-b border-red-200">
                  Erros de importação
                </div>
                <ul class="max-h-40 overflow-y-auto divide-y divide-red-100">
                  <li v-for="(e, i) in pesagemResult.errors" :key="i" class="px-4 py-1.5 text-xs text-red-600 font-mono">{{ e }}</li>
                </ul>
              </div>
            </div>
            <button @click="resetPesagemImport"
              class="text-sm text-green-600 hover:underline font-medium">
              ← Nova importação
            </button>
          </template>
        </div>
      </div>
    </div>

    <!-- ── DESPESAS ─────────────────────────────────────────────────────────── -->
    <div class="space-y-4">
      <div class="flex items-center gap-3">
        <h2 class="text-xs font-bold text-gray-400 uppercase tracking-widest">Despesas</h2>
        <div class="flex-1 border-t border-gray-200"></div>
      </div>

      <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div class="px-6 pt-5 pb-4">
          <h3 class="text-sm font-semibold text-gray-700">Categorias de Despesa</h3>
        </div>
        <div class="px-6 pb-6 space-y-4">
          <div class="flex gap-2">
            <input v-model="novaCategoria" type="text" placeholder="Nova categoria..."
              @keydown.enter.prevent="adicionarCategoria"
              class="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
            <button @click="adicionarCategoria" :disabled="categoriaLoading || !novaCategoria.trim()"
              class="px-3 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg">
              Adicionar
            </button>
          </div>
          <div v-if="categoriaError" class="text-xs text-red-600">{{ categoriaError }}</div>
          <ul class="divide-y divide-gray-100">
            <li v-for="c in categorias" :key="c._id" class="flex items-center justify-between py-2">
              <div v-if="editandoCategoria?.id === c._id" class="flex items-center gap-2 flex-1">
                <input v-model="editandoCategoria.nome" type="text"
                  class="flex-1 px-2 py-1 border border-green-400 rounded text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
                <button @click="salvarEdicaoCategoria" :disabled="categoriaLoading"
                  class="text-xs px-2 py-1 bg-green-100 text-green-700 hover:bg-green-200 rounded font-medium">Salvar</button>
                <button @click="editandoCategoria = null" class="text-xs px-2 py-1 bg-gray-100 text-gray-600 rounded font-medium">Cancelar</button>
              </div>
              <div v-else class="flex items-center justify-between flex-1 gap-3">
                <div class="flex items-center gap-2 flex-1 min-w-0">
                  <span class="text-sm text-gray-700 truncate" :class="{ 'text-gray-400 italic': !c.ativo }">
                    {{ c.nome }}{{ !c.ativo ? ' (inativa)' : '' }}
                  </span>
                  <span v-if="c.excluirDeRelatorios"
                    class="text-xs px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 whitespace-nowrap flex-shrink-0">
                    fora de relatórios
                  </span>
                </div>
                <div class="flex gap-2 flex-shrink-0">
                  <button @click="toggleExcluirRelatorio(c)"
                    :title="c.excluirDeRelatorios ? 'Incluir em relatórios' : 'Excluir de relatórios'"
                    class="text-xs px-2 py-0.5 rounded border"
                    :class="c.excluirDeRelatorios
                      ? 'border-amber-300 text-amber-700 bg-amber-50 hover:bg-amber-100'
                      : 'border-gray-200 text-gray-500 hover:bg-gray-100'">
                    {{ c.excluirDeRelatorios ? 'Incluir' : 'Excluir' }}
                  </button>
                  <button @click="iniciarEdicao(c)" class="text-xs text-green-600 hover:underline">Editar</button>
                  <button @click="excluirCategoria(c._id)" class="text-xs text-red-500 hover:underline">Excluir</button>
                </div>
              </div>
            </li>
            <li v-if="categorias.length === 0" class="py-3 text-sm text-gray-400 italic text-center">Nenhuma categoria cadastrada.</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>
