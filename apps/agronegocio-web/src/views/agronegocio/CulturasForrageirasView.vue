<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { apiFetch } from '../../lib/api'

interface ProdEpoca { aguas?: number; seca?: number; transicaoAguaSeca?: number; transicaoSecaAgua?: number }
interface Bromatologia { proteinaBruta: number; ndt: number; fdn?: number; fda?: number; energiaLiquidaLactacao?: number }
interface Cultura {
  _id: string; nome: string; tipo: string; fonte?: string; ativo: boolean
  produtividadeMV: ProdEpoca; produtividadeMS: ProdEpoca
  densidadeSilagem: number; bromatologia: Bromatologia
}

const TIPO_LABELS: Record<string, string> = {
  milho: 'Milho', sorgo: 'Sorgo', capim_elefante: 'Capim Elefante',
  cana_acucar: 'Cana-de-açúcar', braquiaria: 'Braquiária', panicum: 'Panicum', leguminosa: 'Leguminosa', outro: 'Outro',
}

const culturas = ref<Cultura[]>([])
const loading = ref(false)
const showModal = ref(false)
const editingId = ref<string | null>(null)
const submitting = ref(false)

function blankForm() {
  return {
    nome: '', tipo: 'milho', fonte: '', densidadeSilagem: 0,
    produtividadeMV: { aguas: null as number|null, seca: null as number|null, transicaoAguaSeca: null as number|null, transicaoSecaAgua: null as number|null },
    produtividadeMS: { aguas: null as number|null, seca: null as number|null, transicaoAguaSeca: null as number|null, transicaoSecaAgua: null as number|null },
    bromatologia: { proteinaBruta: 0, ndt: 0, fdn: null as number|null, fda: null as number|null, energiaLiquidaLactacao: null as number|null },
  }
}
const form = ref(blankForm())

async function fetchCulturas() {
  loading.value = true
  try { culturas.value = await apiFetch<Cultura[]>('/culturas-forrageiras?all=true') }
  catch (e: any) { alert(e.message) }
  finally { loading.value = false }
}

function openEdit(c: Cultura) {
  editingId.value = c._id
  form.value = {
    nome: c.nome, tipo: c.tipo, fonte: c.fonte ?? '', densidadeSilagem: c.densidadeSilagem,
    produtividadeMV: { aguas: c.produtividadeMV.aguas ?? null, seca: c.produtividadeMV.seca ?? null, transicaoAguaSeca: c.produtividadeMV.transicaoAguaSeca ?? null, transicaoSecaAgua: c.produtividadeMV.transicaoSecaAgua ?? null },
    produtividadeMS: { aguas: c.produtividadeMS.aguas ?? null, seca: c.produtividadeMS.seca ?? null, transicaoAguaSeca: c.produtividadeMS.transicaoAguaSeca ?? null, transicaoSecaAgua: c.produtividadeMS.transicaoSecaAgua ?? null },
    bromatologia: { proteinaBruta: c.bromatologia.proteinaBruta, ndt: c.bromatologia.ndt, fdn: c.bromatologia.fdn ?? null, fda: c.bromatologia.fda ?? null, energiaLiquidaLactacao: c.bromatologia.energiaLiquidaLactacao ?? null },
  }
  showModal.value = true
}

function closeModal() { showModal.value = false; editingId.value = null; form.value = blankForm() }

function cleanNulls(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== ''))
}

async function submitForm() {
  submitting.value = true
  try {
    const payload = {
      ...form.value,
      produtividadeMV: cleanNulls(form.value.produtividadeMV as any),
      produtividadeMS: cleanNulls(form.value.produtividadeMS as any),
      bromatologia: cleanNulls(form.value.bromatologia as any),
    }
    if (editingId.value) {
      await apiFetch(`/culturas-forrageiras/${editingId.value}`, { method: 'PATCH', body: JSON.stringify(payload) })
    } else {
      await apiFetch('/culturas-forrageiras', { method: 'POST', body: JSON.stringify(payload) })
    }
    closeModal()
    await fetchCulturas()
  } catch (e: any) { alert(e.message) }
  finally { submitting.value = false }
}

onMounted(fetchCulturas)
</script>

<template>
  <div class="p-6 max-w-6xl mx-auto">
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-800">Culturas Forrageiras</h1>
      <button @click="closeModal(); showModal = true" class="btn-primary">+ Nova Cultura</button>
    </div>

    <div class="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 border-b text-xs text-gray-500">
          <tr>
            <th class="px-4 py-3 text-left font-medium">Nome</th>
            <th class="px-4 py-3 text-left font-medium">Tipo</th>
            <th class="px-4 py-3 text-right font-medium">MV Águas (t/ha)</th>
            <th class="px-4 py-3 text-right font-medium">MS Águas (t/ha)</th>
            <th class="px-4 py-3 text-right font-medium">PB (% MS)</th>
            <th class="px-4 py-3 text-right font-medium">NDT (% MS)</th>
            <th class="px-4 py-3 text-right font-medium">Densidade (kg/m³)</th>
            <th class="px-4 py-3 text-left font-medium">Fonte</th>
            <th class="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-if="loading"><td colspan="9" class="px-4 py-8 text-center text-gray-400">Carregando...</td></tr>
          <tr v-for="c in culturas" :key="c._id" v-else class="hover:bg-gray-50" :class="!c.ativo ? 'opacity-50' : ''">
            <td class="px-4 py-3 font-medium">{{ c.nome }}</td>
            <td class="px-4 py-3 text-gray-600">{{ TIPO_LABELS[c.tipo] ?? c.tipo }}</td>
            <td class="px-4 py-3 text-right">{{ c.produtividadeMV.aguas ?? '—' }}</td>
            <td class="px-4 py-3 text-right">{{ c.produtividadeMS.aguas ?? '—' }}</td>
            <td class="px-4 py-3 text-right">{{ c.bromatologia.proteinaBruta }}</td>
            <td class="px-4 py-3 text-right">{{ c.bromatologia.ndt }}</td>
            <td class="px-4 py-3 text-right">{{ c.densidadeSilagem }}</td>
            <td class="px-4 py-3 text-xs text-gray-400">{{ c.fonte ?? '—' }}</td>
            <td class="px-4 py-3 text-right">
              <button @click="openEdit(c)" class="text-xs text-blue-600 hover:underline">Editar</button>
            </td>
          </tr>
          <tr v-if="!loading && culturas.length === 0">
            <td colspan="9" class="px-4 py-8 text-center text-gray-400">Nenhuma cultura cadastrada</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Modal -->
    <div v-if="showModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-2xl p-6 overflow-y-auto max-h-[90vh]">
        <h2 class="text-lg font-semibold mb-4">{{ editingId ? 'Editar Cultura' : 'Nova Cultura' }}</h2>
        <div class="space-y-4">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Nome</label>
              <input v-model="form.nome" class="input-field w-full" placeholder="Ex: Milho para Silagem" />
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Tipo</label>
              <select v-model="form.tipo" class="input-field w-full">
                <option v-for="(label, key) in TIPO_LABELS" :key="key" :value="key">{{ label }}</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Densidade Silagem (kg/m³)</label>
              <input v-model.number="form.densidadeSilagem" type="number" min="0" class="input-field w-full" />
            </div>
            <div>
              <label class="text-xs text-gray-500 mb-1 block">Fonte</label>
              <input v-model="form.fonte" class="input-field w-full" placeholder="Ex: EMBRAPA..." />
            </div>
          </div>

          <!-- Produtividade MV -->
          <div>
            <p class="text-xs font-medium text-gray-600 mb-2">Produtividade Matéria Verde (t/ha) por época</p>
            <div class="grid grid-cols-4 gap-2">
              <div v-for="(label, key) in { aguas: 'Águas', seca: 'Seca', transicaoAguaSeca: 'Trans. Á→S', transicaoSecaAgua: 'Trans. S→Á' }" :key="key">
                <label class="text-xs text-gray-400 mb-1 block">{{ label }}</label>
                <input v-model.number="(form.produtividadeMV as any)[key]" type="number" min="0" step="0.1" placeholder="—" class="input-field w-full" />
              </div>
            </div>
          </div>

          <!-- Produtividade MS -->
          <div>
            <p class="text-xs font-medium text-gray-600 mb-2">Produtividade Matéria Seca (t/ha) por época</p>
            <div class="grid grid-cols-4 gap-2">
              <div v-for="(label, key) in { aguas: 'Águas', seca: 'Seca', transicaoAguaSeca: 'Trans. Á→S', transicaoSecaAgua: 'Trans. S→Á' }" :key="key">
                <label class="text-xs text-gray-400 mb-1 block">{{ label }}</label>
                <input v-model.number="(form.produtividadeMS as any)[key]" type="number" min="0" step="0.1" placeholder="—" class="input-field w-full" />
              </div>
            </div>
          </div>

          <!-- Bromatologia -->
          <div>
            <p class="text-xs font-medium text-gray-600 mb-2">Bromatologia (valores médios em % da MS)</p>
            <div class="grid grid-cols-3 gap-2">
              <div>
                <label class="text-xs text-gray-400 mb-1 block">PB (%)</label>
                <input v-model.number="form.bromatologia.proteinaBruta" type="number" min="0" step="0.1" class="input-field w-full" />
              </div>
              <div>
                <label class="text-xs text-gray-400 mb-1 block">NDT (%)</label>
                <input v-model.number="form.bromatologia.ndt" type="number" min="0" step="0.1" class="input-field w-full" />
              </div>
              <div>
                <label class="text-xs text-gray-400 mb-1 block">FDN (%)</label>
                <input v-model.number="form.bromatologia.fdn" type="number" min="0" step="0.1" placeholder="—" class="input-field w-full" />
              </div>
              <div>
                <label class="text-xs text-gray-400 mb-1 block">FDA (%)</label>
                <input v-model.number="form.bromatologia.fda" type="number" min="0" step="0.1" placeholder="—" class="input-field w-full" />
              </div>
              <div>
                <label class="text-xs text-gray-400 mb-1 block">ELL (Mcal/kg MS)</label>
                <input v-model.number="form.bromatologia.energiaLiquidaLactacao" type="number" min="0" step="0.01" placeholder="—" class="input-field w-full" />
              </div>
            </div>
          </div>
        </div>
        <div class="flex gap-3 mt-5">
          <button @click="closeModal" class="btn-secondary flex-1">Cancelar</button>
          <button @click="submitForm" :disabled="submitting" class="btn-primary flex-1">{{ submitting ? 'Salvando...' : 'Salvar' }}</button>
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
