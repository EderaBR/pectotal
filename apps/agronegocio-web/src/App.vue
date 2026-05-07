<template>
  <div class="min-h-screen bg-gray-50 flex flex-col">

    <!-- ─── TOP HEADER (always visible when authenticated) ─────────────────── -->
    <header v-if="auth.isAuthenticated" class="bg-white border-b border-gray-200 h-14 flex items-center px-4 gap-1 flex-shrink-0 z-30">
      <span class="text-sm font-semibold text-green-700 uppercase tracking-widest mr-3">🌾 Agroneg.</span>

      <!-- Topbar nav links (topbar mode only) -->
      <template v-if="auth.navStyle === 'topbar'">
        <RouterLink to="/" class="top-link">🏠</RouterLink>

        <!-- Fazenda sub-sections at main level when a fazenda is active -->
        <template v-if="fazendaId">
          <RouterLink v-for="sec in SECOES_MAIN" :key="sec.key"
            :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="top-link">
            {{ sec.icon }} {{ sec.label }}
          </RouterLink>
          <!-- Negócios dropdown -->
          <div class="relative">
            <button @click="toggleMenu('negocios')" class="top-link flex items-center gap-1"
              :class="{ 'text-green-700 bg-green-50': openMenu === 'negocios' }">
              💼 Negócios <span class="text-xs">▾</span>
            </button>
            <div v-if="openMenu === 'negocios'" class="dropdown-panel">
              <RouterLink v-for="sec in SECOES_NEGOCIOS" :key="sec.key"
                :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`"
                class="dropdown-item" @click="openMenu = null">
                {{ sec.icon }} {{ sec.label }}
              </RouterLink>
            </div>
          </div>
          <span class="text-gray-200 select-none mx-1">|</span>
        </template>

        <!-- Nutrição dropdown -->
        <div class="relative">
          <button @click="toggleMenu('nutricao')" class="top-link flex items-center gap-1"
            :class="{ 'text-green-700 bg-green-50': openMenu === 'nutricao' }">
            🥩 Nutrição <span class="text-xs">▾</span>
          </button>
          <div v-if="openMenu === 'nutricao'" class="dropdown-panel">
            <RouterLink to="/agronegocio/fabrica-racao" class="dropdown-item" @click="openMenu = null">⚙️ Fábrica</RouterLink>
            <RouterLink to="/agronegocio/silagem" class="dropdown-item" @click="openMenu = null">🌽 Silagem</RouterLink>
            <RouterLink to="/agronegocio/plano-nutricional" class="dropdown-item" @click="openMenu = null">🥩 Planejamento Nutricional</RouterLink>
            <RouterLink to="/agronegocio/exigencias-nutricionais" class="dropdown-item" @click="openMenu = null">📊 Exigências</RouterLink>
          </div>
        </div>
        <RouterLink to="/despesas" class="top-link">💳 Despesas</RouterLink>
      </template>

      <div class="flex-1" />

      <!-- Active fazenda highlight label (always visible when fazenda active) -->
      <span v-if="fazendaId"
        class="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-green-100 text-green-700 border border-green-200 mr-1 max-w-36 truncate">
        🚜 {{ fazendaNome || '…' }}
        <span v-if="defaultStore.defaultFazendaId && !routeFazendaId" title="Fazenda padrão">★</span>
      </span>

      <!-- Right side (topbar mode): Config dropdown -->
      <template v-if="auth.navStyle === 'topbar'">
        <!-- Config dropdown (Fazendas, Grupos + Admin items) -->
        <div class="relative">
          <button @click="toggleMenu('config')" class="top-link flex items-center gap-1"
            :class="{ 'text-green-700 bg-green-50': openMenu === 'config' }">
            Config <span class="text-xs">▾</span>
          </button>
          <div v-if="openMenu === 'config'" class="dropdown-panel right-0">
            <RouterLink to="/agronegocio/fazendas" class="dropdown-item" @click="openMenu = null">🚜 Fazendas</RouterLink>
            <RouterLink to="/agronegocio/grupos" class="dropdown-item" @click="openMenu = null">🌾 Grupos</RouterLink>
            <RouterLink to="/admin/culturas-forrageiras" class="dropdown-item" @click="openMenu = null">🌿 Culturas Forrageiras</RouterLink>
            <template v-if="fazendaId">
              <div class="border-t border-gray-100 my-1" />
              <RouterLink :to="`/agronegocio/fazendas/${fazendaId}/lotes`" class="dropdown-item" @click="openMenu = null">🐄 Lotes</RouterLink>
              <RouterLink :to="`/agronegocio/fazendas/${fazendaId}/areas`" class="dropdown-item" @click="openMenu = null">🗺️ Áreas</RouterLink>
            </template>
            <template v-if="auth.user?.isAdmin">
              <div class="border-t border-gray-100 my-1" />
              <RouterLink to="/admin/configuracao" class="dropdown-item" @click="openMenu = null">⚙️ Configurações</RouterLink>
              <RouterLink to="/admin/usuarios" class="dropdown-item" @click="openMenu = null">👥 Usuários</RouterLink>
            </template>
          </div>
        </div>
      </template>

      <!-- User dropdown (always visible) -->
      <div class="relative">
        <button @click="toggleMenu('user')" class="top-link flex items-center gap-1"
          :class="{ 'text-green-700 bg-green-50': openMenu === 'user' }">
          {{ auth.user?.nome?.split(' ')[0] }} <span class="text-xs">▾</span>
        </button>
        <div v-if="openMenu === 'user'" class="dropdown-panel right-0">
          <button @click="auth.setNavStyle(auth.navStyle === 'sidebar' ? 'topbar' : 'sidebar'); openMenu = null"
            class="dropdown-item w-full text-left">
            {{ auth.navStyle === 'sidebar' ? '⇔ Modo Topbar' : '☰ Modo Sidebar' }}
          </button>
          <div class="border-t border-gray-100 my-1" />
          <button @click="auth.logout().then(() => $router.push('/login'))" class="dropdown-item w-full text-left text-red-600">
            ↩ Sair
          </button>
        </div>
      </div>
    </header>

    <!-- Backdrop -->
    <div v-if="openMenu" class="fixed inset-0 z-10" @click="openMenu = null" />

    <!-- ─── BODY ────────────────────────────────────────────────────────────── -->
    <div class="flex flex-1 overflow-hidden">

      <!-- Sidebar (sidebar mode only) -->
      <aside v-if="auth.isAuthenticated && auth.navStyle === 'sidebar'"
        class="w-56 bg-white border-r border-gray-200 flex flex-col flex-shrink-0 overflow-y-auto">
        <nav class="flex-1 px-3 py-4 space-y-0.5">
          <RouterLink to="/" class="nav-link"><span>🏠</span> Dashboard</RouterLink>

          <!-- Active fazenda sub-sections at main nav level -->
          <template v-if="fazendaId">
            <RouterLink v-for="sec in SECOES_MAIN" :key="sec.key"
              :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="nav-link">
              <span>{{ sec.icon }}</span> {{ sec.label }}
            </RouterLink>
            <!-- Negócios collapsible -->
            <button @click="negociosOpen = !negociosOpen"
              class="nav-link w-full text-left flex items-center">
              <span>💼</span> Negócios
              <span class="ml-auto text-xs text-gray-400">{{ negociosOpen ? '▾' : '▸' }}</span>
            </button>
            <template v-if="negociosOpen">
              <RouterLink v-for="sec in SECOES_NEGOCIOS" :key="sec.key"
                :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="nav-link pl-8">
                <span>{{ sec.icon }}</span> {{ sec.label }}
              </RouterLink>
            </template>
          </template>

          <!-- Nutrição collapsible -->
          <button @click="nutricaoOpen = !nutricaoOpen"
            class="nav-link w-full text-left flex items-center">
            <span>🥩</span> Nutrição
            <span class="ml-auto text-xs text-gray-400">{{ nutricaoOpen ? '▾' : '▸' }}</span>
          </button>
          <template v-if="nutricaoOpen">
            <RouterLink to="/agronegocio/fabrica-racao" class="nav-link pl-8"><span>⚙️</span> Fábrica</RouterLink>
            <RouterLink to="/agronegocio/silagem" class="nav-link pl-8"><span>🌽</span> Silagem</RouterLink>
            <RouterLink to="/agronegocio/plano-nutricional" class="nav-link pl-8"><span>🥩</span> Planejamento Nutricional</RouterLink>
            <RouterLink to="/agronegocio/exigencias-nutricionais" class="nav-link pl-8"><span>📊</span> Exigências</RouterLink>
          </template>
          <RouterLink to="/despesas" class="nav-link"><span>💳</span> Despesas</RouterLink>

          <!-- Config section -->
          <div class="pt-3 pb-1 px-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Config</div>
          <RouterLink to="/agronegocio/fazendas" class="nav-link"><span>🚜</span> Fazendas</RouterLink>
          <RouterLink to="/agronegocio/grupos" class="nav-link"><span>🌾</span> Grupos Agro</RouterLink>
          <RouterLink v-if="fazendaId" :to="`/agronegocio/fazendas/${fazendaId}/lotes`" class="nav-link"><span>🐄</span> Lotes</RouterLink>
          <RouterLink v-if="fazendaId" :to="`/agronegocio/fazendas/${fazendaId}/areas`" class="nav-link"><span>🗺️</span> Áreas</RouterLink>
          <RouterLink v-if="fazendaId" :to="`/agronegocio/fazendas/${fazendaId}/config`" class="nav-link"><span>⚙️</span> Config. Fazenda</RouterLink>
          <RouterLink to="/admin/culturas-forrageiras" class="nav-link"><span>🌿</span> Culturas Forrageiras</RouterLink>

          <template v-if="auth.user?.isAdmin">
            <div class="pt-3 pb-1 px-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Admin</div>
            <RouterLink to="/admin/configuracao" class="nav-link"><span>⚙️</span> Configurações</RouterLink>
            <RouterLink to="/admin/usuarios" class="nav-link"><span>👥</span> Usuários</RouterLink>
          </template>
        </nav>
      </aside>

      <!-- Main -->
      <main class="flex-1 overflow-auto">
        <div class="max-w-7xl mx-auto px-6 py-6">
          <RouterView />
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from './stores/auth'
import { useFazendaDefaultStore } from './stores/fazendaDefault'
import { apiFetch } from './lib/api'

const auth = useAuthStore()
const defaultStore = useFazendaDefaultStore()
const route = useRoute()
const openMenu = ref<string | null>(null)

function toggleMenu(name: string) {
  openMenu.value = openMenu.value === name ? null : name
}

const SECOES_MAIN = [
  { key: 'animais', icon: '🏷️', label: 'Animais' },
  { key: 'manejo',  icon: '💉', label: 'Manejos' },
  { key: 'estoque', icon: '📦', label: 'Estoque' },
]
const SECOES_NEGOCIOS = [
  { key: 'compras', icon: '🛒', label: 'Compras' },
  { key: 'vendas',  icon: '💰', label: 'Vendas' },
]
const negociosOpen = ref(true)
const nutricaoOpen = ref(true)

const routeFazendaId = computed(() =>
  route.path.startsWith('/agronegocio/fazendas/') ? route.params.id as string : ''
)
const fazendaId = computed(() => routeFazendaId.value || defaultStore.defaultFazendaId)

const routeFazendaNome = ref('')
watch(routeFazendaId, async (id) => {
  if (!id) { routeFazendaNome.value = ''; return }
  try {
    const f = await apiFetch<{ nome: string }>(`/fazendas/${id}`)
    routeFazendaNome.value = f.nome
  } catch { routeFazendaNome.value = '' }
}, { immediate: true })

onMounted(async () => {
  if (defaultStore.defaultFazendaId && !defaultStore.defaultFazendaNome) {
    try {
      const f = await apiFetch<{ nome: string }>(`/fazendas/${defaultStore.defaultFazendaId}`)
      defaultStore.defaultFazendaNome = f.nome
    } catch { defaultStore.clearDefault() }
  }
})

const fazendaNome = computed(() =>
  routeFazendaId.value ? routeFazendaNome.value : defaultStore.defaultFazendaNome
)
</script>

<style>
.nav-link {
  @apply flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 rounded-lg hover:bg-green-50 hover:text-green-700 transition-colors;
}
.nav-link-sub {
  @apply flex items-center gap-2 px-3 py-1.5 text-sm text-gray-600 rounded-lg hover:bg-green-50 hover:text-green-700 transition-colors;
}
.router-link-active.nav-link,
.router-link-active.nav-link-sub {
  @apply bg-green-50 text-green-700 font-medium;
}
.top-link {
  @apply flex items-center gap-1 px-3 py-1.5 text-sm text-gray-600 rounded-lg hover:bg-green-50 hover:text-green-700 transition-colors whitespace-nowrap;
}
.router-link-active.top-link {
  @apply text-green-700 font-medium bg-green-50;
}
.dropdown-panel {
  @apply absolute top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg min-w-40 z-20 py-1;
}
.dropdown-item {
  @apply flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors;
}
</style>
