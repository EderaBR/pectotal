<template>
  <div class="min-h-screen bg-gray-50 flex flex-col">

    <!-- ─── TOP HEADER (always visible when authenticated) ─────────────────── -->
    <header v-if="auth.isAuthenticated" class="bg-white border-b border-gray-200 h-14 flex items-center px-4 gap-1 flex-shrink-0 z-30">
      <!-- Mobile hamburger (all nav modes) -->
      <button @click="mobileSidebarOpen = !mobileSidebarOpen"
        class="md:hidden p-1.5 rounded-md hover:bg-gray-100 text-gray-500 hover:text-gray-700 transition-colors mr-1 flex-shrink-0">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>
        </svg>
      </button>
      <!-- Desktop sidebar toggle (sidebar mode only) -->
      <button v-if="auth.navStyle === 'sidebar'" @click="toggleSidebar"
        class="hidden md:flex p-1.5 rounded-md hover:bg-gray-100 text-gray-500 hover:text-gray-700 transition-colors mr-1 flex-shrink-0"
        :title="sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>
        </svg>
      </button>
      <img src="/idvisual/pectotal-logo.svg" alt="PecTotal" class="h-7 w-auto mr-3 shrink-0" />

      <!-- Topbar nav links (topbar mode only, hidden on mobile) -->
      <div v-if="auth.navStyle === 'topbar'" class="hidden md:flex items-center gap-0.5 flex-shrink min-w-0 overflow-hidden">
        <RouterLink to="/" class="top-link">🏠</RouterLink>

        <!-- Fazenda sub-sections at main level when a fazenda is active -->
        <template v-if="fazendaId">
          <RouterLink v-for="sec in SECOES_MAIN" :key="sec.key"
            :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="top-link">
            {{ sec.icon }} {{ sec.label }}
          </RouterLink>
          <!-- Estoque dropdown -->
          <div class="relative">
            <button @click="toggleMenu('estoque')" class="top-link flex items-center gap-1"
              :class="{ 'text-green-700 bg-green-50': openMenu === 'estoque' }">
              📦 Estoque <span class="text-xs">▾</span>
            </button>
            <div v-if="openMenu === 'estoque'" class="dropdown-panel">
              <RouterLink v-for="sec in SECOES_ESTOQUE" :key="sec.key"
                :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`"
                class="dropdown-item" @click="openMenu = null">
                {{ sec.icon }} {{ sec.label }}
              </RouterLink>
            </div>
          </div>
          <!-- Negócios dropdown -->
          <div class="relative">
            <button @click="toggleMenu('negocios')" class="top-link flex items-center gap-1"
              :class="{ 'text-green-700 bg-green-50': openMenu === 'negocios' }">
              💼 Negócios-Bovinos <span class="text-xs">▾</span>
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
            <RouterLink to="/agronegocio/volumoso" class="dropdown-item" @click="openMenu = null">🌽 Silagem</RouterLink>
            <RouterLink to="/agronegocio/plano-nutricional" class="dropdown-item" @click="openMenu = null">🥩 Planejamento Nutricional</RouterLink>
            <RouterLink to="/agronegocio/exigencias-nutricionais" class="dropdown-item" @click="openMenu = null">📊 Exigências</RouterLink>
          </div>
        </div>
        <RouterLink to="/despesas" class="top-link">💳 Despesas</RouterLink>
        <!-- Relatórios dropdown -->
        <div class="relative">
          <button @click="toggleMenu('relatorios')" class="top-link flex items-center gap-1"
            :class="{ 'text-green-700 bg-green-50': openMenu === 'relatorios' }">
            📋 Relatórios <span class="text-xs">▾</span>
          </button>
          <div v-if="openMenu === 'relatorios'" class="dropdown-panel">
            <RouterLink to="/agronegocio/relatorio-diario" class="dropdown-item" @click="openMenu = null">📅 Manejos do Dia</RouterLink>
          </div>
        </div>
      </div>

      <div class="flex-1" />

      <!-- Active fazenda highlight label (always visible when fazenda active) -->
      <span v-if="fazendaId"
        class="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-green-100 text-green-700 border border-green-200 mr-1 max-w-36 truncate">
        🚜 {{ fazendaNome || '…' }}
        <span v-if="defaultStore.defaultFazendaId && !routeFazendaId" title="Fazenda padrão">★</span>
      </span>

      <!-- Right side (topbar mode): Config dropdown (hidden on mobile) -->
      <div v-if="auth.navStyle === 'topbar'" class="hidden md:flex">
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
              <RouterLink to="/admin/backup"      class="dropdown-item" @click="openMenu = null">💾 Backup & Restore</RouterLink>
              <RouterLink to="/admin/usuarios" class="dropdown-item" @click="openMenu = null">👥 Usuários</RouterLink>
            </template>
          </div>
        </div>
      </div>

      <!-- User dropdown (always visible) -->
      <DropdownMenu>
        <DropdownMenuTrigger class="top-link flex items-center gap-1 outline-none">
          {{ auth.user?.nome?.split(' ')[0] }} <span class="text-xs">▾</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="w-48">
          <DropdownMenuLabel class="font-normal">
            <p class="font-medium text-sm">{{ auth.user?.nome }}</p>
            <p class="text-xs text-muted-foreground truncate">{{ auth.user?.email }}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem @click="auth.setNavStyle(auth.navStyle === 'sidebar' ? 'topbar' : 'sidebar')">
            {{ auth.navStyle === 'sidebar' ? '⇔ Modo Topbar' : '☰ Modo Sidebar' }}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem class="text-destructive focus:text-destructive"
            @click="auth.logout().then(() => router.push('/login'))">
            ↩ Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>

    <!-- Backdrop (menus) -->
    <div v-if="openMenu" class="fixed inset-0 z-10" @click="openMenu = null" />

    <!-- ─── Fazenda Picker ────────────────────────────────────────────────── -->
    <div v-if="showFazendaPicker" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div class="bg-white rounded-xl shadow-xl w-full max-w-sm p-6">
        <h2 class="text-lg font-semibold text-gray-900 mb-1">Selecionar fazenda</h2>
        <p class="text-sm text-muted-foreground mb-4">Escolha a fazenda para esta sessão.</p>
        <div class="space-y-2">
          <button
            v-for="f in pickerFazendas" :key="f._id"
            @click="selectFazenda(f)"
            class="w-full text-left px-4 py-3 rounded-lg border border-input hover:border-primary hover:bg-primary/5 transition-colors text-sm font-medium text-gray-800"
          >
            🚜 {{ f.nome }}
          </button>
        </div>
      </div>
    </div>

    <!-- ─── Mobile Nav Drawer (all modes, md:hidden) ─────────────────────── -->
    <Teleport to="body">
      <div v-if="mobileSidebarOpen && auth.isAuthenticated" class="fixed inset-0 z-50 md:hidden">
        <div class="absolute inset-0 bg-black/40" @click="mobileSidebarOpen = false" />
        <aside class="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-background shadow-xl flex flex-col overflow-y-auto">
          <div class="h-14 flex items-center px-4 border-b flex-shrink-0">
            <img src="/idvisual/pectotal-logo.svg" alt="PecTotal" class="h-7 w-auto mr-auto" />
            <button @click="mobileSidebarOpen = false" class="p-1.5 rounded-md hover:bg-gray-100 text-gray-500">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>
          </div>
          <nav class="flex-1 px-2 py-4 flex flex-col gap-0.5">
            <RouterLink to="/" class="sidebar-dashboard" @click="mobileSidebarOpen = false"><span>🏠</span><span> Dashboard</span></RouterLink>
            <div class="my-2 h-px bg-border" />
            <template v-if="fazendaId">
              <RouterLink :to="`/agronegocio/fazendas/${fazendaId}/lotes`" class="sidebar-item" @click="mobileSidebarOpen = false"><span>🐄</span><span> Lotes</span></RouterLink>
              <RouterLink v-for="sec in SECOES_MAIN" :key="sec.key"
                :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="sidebar-item" @click="mobileSidebarOpen = false">
                <span>{{ sec.icon }}</span><span> {{ sec.label }}</span>
              </RouterLink>
              <button @click="estoqueOpen = !estoqueOpen" class="sidebar-item justify-between">
                <span class="flex items-center gap-2.5"><span>📦</span> Estoque</span>
                <span class="text-xs text-muted-foreground">{{ estoqueOpen ? '▾' : '▸' }}</span>
              </button>
              <template v-if="estoqueOpen">
                <RouterLink v-for="sec in SECOES_ESTOQUE" :key="sec.key"
                  :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="sidebar-item sidebar-sub" @click="mobileSidebarOpen = false">
                  <span>{{ sec.icon }}</span> {{ sec.label }}
                </RouterLink>
              </template>
              <div class="my-1 h-px bg-border" />
            </template>
            <button @click="nutricaoOpen = !nutricaoOpen" class="sidebar-item justify-between">
              <span class="flex items-center gap-2.5"><span>🥩</span> Nutrição</span>
              <span class="text-xs text-muted-foreground">{{ nutricaoOpen ? '▾' : '▸' }}</span>
            </button>
            <template v-if="nutricaoOpen">
              <RouterLink to="/agronegocio/fabrica-racao" class="sidebar-item sidebar-sub" @click="mobileSidebarOpen = false"><span>🌽</span> Concentrado</RouterLink>
              <RouterLink to="/agronegocio/volumoso" class="sidebar-item sidebar-sub" @click="mobileSidebarOpen = false"><span>🌿</span> Volumoso</RouterLink>
              <RouterLink to="/agronegocio/plano-nutricional" class="sidebar-item sidebar-sub" @click="mobileSidebarOpen = false"><span>🥩</span> Plan. Nutricional</RouterLink>
              <RouterLink to="/agronegocio/exigencias-nutricionais" class="sidebar-item sidebar-sub" @click="mobileSidebarOpen = false"><span>📊</span> Exigências</RouterLink>
            </template>
            <template v-if="fazendaId">
              <button @click="negociosOpen = !negociosOpen" class="sidebar-item justify-between">
                <span class="flex items-center gap-2.5"><span>💼</span> Negócios-Bovinos</span>
                <span class="text-xs text-muted-foreground">{{ negociosOpen ? '▾' : '▸' }}</span>
              </button>
              <template v-if="negociosOpen">
                <RouterLink v-for="sec in SECOES_NEGOCIOS" :key="sec.key"
                  :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="sidebar-item sidebar-sub" @click="mobileSidebarOpen = false">
                  <span>{{ sec.icon }}</span> {{ sec.label }}
                </RouterLink>
              </template>
            </template>
            <RouterLink to="/despesas" class="sidebar-item" @click="mobileSidebarOpen = false"><span>💳</span><span> Despesas</span></RouterLink>
            <button @click="relatoriosOpen = !relatoriosOpen" class="sidebar-item justify-between">
              <span class="flex items-center gap-2.5"><span>📋</span> Relatórios</span>
              <span class="text-xs text-muted-foreground">{{ relatoriosOpen ? '▾' : '▸' }}</span>
            </button>
            <template v-if="relatoriosOpen">
              <RouterLink to="/agronegocio/relatorio-diario" class="sidebar-item sidebar-sub" @click="mobileSidebarOpen = false"><span>📅</span> Manejos do Dia</RouterLink>
            </template>
            <p class="sidebar-section-label mt-3">Config</p>
            <RouterLink to="/agronegocio/grupos" class="sidebar-item" @click="mobileSidebarOpen = false"><span>🌾</span><span> Grupos Agro</span></RouterLink>
            <RouterLink to="/agronegocio/fazendas" class="sidebar-item" @click="mobileSidebarOpen = false"><span>🚜</span><span> Fazendas</span></RouterLink>
            <RouterLink v-if="fazendaId" :to="`/agronegocio/fazendas/${fazendaId}/areas`" class="sidebar-item" @click="mobileSidebarOpen = false"><span>🗺️</span><span> Áreas</span></RouterLink>
            <RouterLink to="/admin/culturas-forrageiras" class="sidebar-item" @click="mobileSidebarOpen = false"><span>🌿</span><span> Culturas Forrageiras</span></RouterLink>
            <template v-if="auth.user?.isAdmin">
              <p class="sidebar-section-label mt-3">Admin</p>
              <RouterLink to="/admin/configuracao" class="sidebar-item" @click="mobileSidebarOpen = false"><span>⚙️</span><span> Configurações</span></RouterLink>
              <RouterLink to="/admin/backup" class="sidebar-item" @click="mobileSidebarOpen = false"><span>💾</span><span> Backup & Restore</span></RouterLink>
              <RouterLink to="/admin/usuarios" class="sidebar-item" @click="mobileSidebarOpen = false"><span>👥</span><span> Usuários</span></RouterLink>
            </template>
          </nav>
        </aside>
      </div>
    </Teleport>

    <!-- ─── BODY ────────────────────────────────────────────────────────────── -->
    <div class="flex flex-1 overflow-hidden">

      <!-- Sidebar (sidebar mode only, hidden on mobile — use mobile drawer instead) -->
      <aside v-if="auth.isAuthenticated && auth.navStyle === 'sidebar'"
        :class="[sidebarCollapsed ? 'w-14' : 'w-60', 'hidden md:flex bg-background border-r flex-col flex-shrink-0 overflow-y-auto transition-all duration-200']">

        <nav class="flex-1 px-2 py-4 flex flex-col gap-0.5">

          <!-- Dashboard -->
          <RouterLink to="/" class="sidebar-dashboard" :title="sidebarCollapsed ? 'Dashboard' : ''">
            <span>🏠</span><span v-show="!sidebarCollapsed"> Dashboard</span>
          </RouterLink>

          <div class="my-2 h-px bg-border" />

          <!-- Fazenda sections -->
          <template v-if="fazendaId">
            <RouterLink :to="`/agronegocio/fazendas/${fazendaId}/lotes`" class="sidebar-item" :title="sidebarCollapsed ? 'Lotes' : ''"><span>🐄</span><span v-show="!sidebarCollapsed"> Lotes</span></RouterLink>
            <RouterLink v-for="sec in SECOES_MAIN" :key="sec.key"
              :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="sidebar-item" :title="sidebarCollapsed ? sec.label : ''">
              <span>{{ sec.icon }}</span><span v-show="!sidebarCollapsed"> {{ sec.label }}</span>
            </RouterLink>
            <template v-if="!sidebarCollapsed">
              <button @click="estoqueOpen = !estoqueOpen" class="sidebar-item justify-between">
                <span class="flex items-center gap-2.5"><span>📦</span> Estoque</span>
                <span class="text-xs text-muted-foreground">{{ estoqueOpen ? '▾' : '▸' }}</span>
              </button>
              <template v-if="estoqueOpen">
                <RouterLink v-for="sec in SECOES_ESTOQUE" :key="sec.key"
                  :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="sidebar-item sidebar-sub">
                  <span>{{ sec.icon }}</span> {{ sec.label }}
                </RouterLink>
              </template>
            </template>
            <RouterLink v-else :to="`/agronegocio/fazendas/${fazendaId}/estoque`" class="sidebar-item" title="Estoque"><span>📦</span></RouterLink>
            <div class="my-1 h-px bg-border" />
          </template>

          <!-- Nutrição -->
          <template v-if="!sidebarCollapsed">
            <button @click="nutricaoOpen = !nutricaoOpen" class="sidebar-item justify-between">
              <span class="flex items-center gap-2.5"><span>🥩</span> Nutrição</span>
              <span class="text-xs text-muted-foreground">{{ nutricaoOpen ? '▾' : '▸' }}</span>
            </button>
            <template v-if="nutricaoOpen">
              <RouterLink to="/agronegocio/fabrica-racao"           class="sidebar-item sidebar-sub"><span>🌽</span> Concentrado</RouterLink>
              <RouterLink to="/agronegocio/volumoso"                 class="sidebar-item sidebar-sub"><span>🌿</span> Volumoso</RouterLink>
              <RouterLink to="/agronegocio/plano-nutricional"       class="sidebar-item sidebar-sub"><span>🥩</span> Plan. Nutricional</RouterLink>
              <RouterLink to="/agronegocio/exigencias-nutricionais" class="sidebar-item sidebar-sub"><span>📊</span> Exigências</RouterLink>
            </template>
          </template>
          <RouterLink v-else to="/agronegocio/fabrica-racao" class="sidebar-item" title="Nutrição"><span>🥩</span></RouterLink>

          <!-- Negócios -->
          <template v-if="fazendaId">
            <template v-if="!sidebarCollapsed">
              <button @click="negociosOpen = !negociosOpen" class="sidebar-item justify-between">
                <span class="flex items-center gap-2.5"><span>💼</span> Negócios-Bovinos</span>
                <span class="text-xs text-muted-foreground">{{ negociosOpen ? '▾' : '▸' }}</span>
              </button>
              <template v-if="negociosOpen">
                <RouterLink v-for="sec in SECOES_NEGOCIOS" :key="sec.key"
                  :to="`/agronegocio/fazendas/${fazendaId}/${sec.key}`" class="sidebar-item sidebar-sub">
                  <span>{{ sec.icon }}</span> {{ sec.label }}
                </RouterLink>
              </template>
            </template>
            <RouterLink v-else :to="`/agronegocio/fazendas/${fazendaId}/compras`" class="sidebar-item" title="Negócios-Bovinos"><span>💼</span></RouterLink>
          </template>

          <RouterLink to="/despesas" class="sidebar-item" :title="sidebarCollapsed ? 'Despesas' : ''"><span>💳</span><span v-show="!sidebarCollapsed"> Despesas</span></RouterLink>

          <!-- Relatórios -->
          <template v-if="!sidebarCollapsed">
            <button @click="relatoriosOpen = !relatoriosOpen" class="sidebar-item justify-between">
              <span class="flex items-center gap-2.5"><span>📋</span> Relatórios</span>
              <span class="text-xs text-muted-foreground">{{ relatoriosOpen ? '▾' : '▸' }}</span>
            </button>
            <template v-if="relatoriosOpen">
              <RouterLink to="/agronegocio/relatorio-diario" class="sidebar-item sidebar-sub"><span>📅</span> Manejos do Dia</RouterLink>
            </template>
          </template>
          <RouterLink v-else to="/agronegocio/relatorio-diario" class="sidebar-item" title="Relatórios"><span>📋</span></RouterLink>

          <!-- Config -->
          <p v-show="!sidebarCollapsed" class="sidebar-section-label mt-3">Config</p>
          <div v-show="sidebarCollapsed" class="my-2 h-px bg-border" />
          <RouterLink to="/agronegocio/grupos"   class="sidebar-item" :title="sidebarCollapsed ? 'Grupos Agro' : ''"><span>🌾</span><span v-show="!sidebarCollapsed"> Grupos Agro</span></RouterLink>
          <RouterLink to="/agronegocio/fazendas" class="sidebar-item" :title="sidebarCollapsed ? 'Fazendas' : ''"><span>🚜</span><span v-show="!sidebarCollapsed"> Fazendas</span></RouterLink>
          <RouterLink v-if="fazendaId" :to="`/agronegocio/fazendas/${fazendaId}/areas`" class="sidebar-item" :title="sidebarCollapsed ? 'Áreas' : ''"><span>🗺️</span><span v-show="!sidebarCollapsed"> Áreas</span></RouterLink>
          <RouterLink to="/admin/culturas-forrageiras" class="sidebar-item" :title="sidebarCollapsed ? 'Culturas Forrageiras' : ''"><span>🌿</span><span v-show="!sidebarCollapsed"> Culturas Forrageiras</span></RouterLink>

          <template v-if="auth.user?.isAdmin">
            <p v-show="!sidebarCollapsed" class="sidebar-section-label mt-3">Admin</p>
            <RouterLink to="/admin/configuracao" class="sidebar-item" :title="sidebarCollapsed ? 'Configurações' : ''"><span>⚙️</span><span v-show="!sidebarCollapsed"> Configurações</span></RouterLink>
            <RouterLink to="/admin/backup"       class="sidebar-item" :title="sidebarCollapsed ? 'Backup' : ''"><span>💾</span><span v-show="!sidebarCollapsed"> Backup & Restore</span></RouterLink>
            <RouterLink to="/admin/usuarios"     class="sidebar-item" :title="sidebarCollapsed ? 'Usuários' : ''"><span>👥</span><span v-show="!sidebarCollapsed"> Usuários</span></RouterLink>
          </template>

        </nav>
      </aside>

      <!-- Main -->
      <main class="flex-1 overflow-auto">
        <div class="max-w-7xl mx-auto px-3 py-4 md:px-6 md:py-6">
          <RouterView />
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from './stores/auth'
import { useFazendaDefaultStore } from './stores/fazendaDefault'
import { apiFetch } from './lib/api'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'

const auth = useAuthStore()
const defaultStore = useFazendaDefaultStore()
const route = useRoute()
const router = useRouter()
const openMenu = ref<string | null>(null)

// ── Fazenda picker ────────────────────────────────────────────────────────────
interface FazendaOption { _id: string; nome: string }
const showFazendaPicker  = ref(false)
const pickerFazendas     = ref<FazendaOption[]>([])
const pickerLoading      = ref(false)

async function initFazendaDefault() {
  if (defaultStore.defaultFazendaId) return
  pickerLoading.value = true
  try {
    const res = await apiFetch<{ data: FazendaOption[] }>('/fazendas?limit=100')
    const fazendas = res.data.filter(f => f)
    if (fazendas.length === 0) return
    if (fazendas.length === 1) {
      defaultStore.setDefault(fazendas[0]._id, fazendas[0].nome)
    } else {
      pickerFazendas.value = fazendas
      showFazendaPicker.value = true
    }
  } catch { /* silently ignore */ }
  finally { pickerLoading.value = false }
}

function selectFazenda(f: FazendaOption) {
  defaultStore.setDefault(f._id, f.nome)
  showFazendaPicker.value = false
}

watch(() => auth.isAuthenticated, (authed) => {
  if (authed) initFazendaDefault()
}, { immediate: true })

function toggleMenu(name: string) {
  openMenu.value = openMenu.value === name ? null : name
}

const SECOES_MAIN = [
  { key: 'animais', icon: '🏷️', label: 'Animais' },
  { key: 'manejo',  icon: '💉', label: 'Manejos' },
]
const SECOES_ESTOQUE = [
  { key: 'estoque',         icon: '📦', label: 'Itens' },
  { key: 'pedidos-compra',  icon: '🧾', label: 'Pedidos de Compra' },
]
const SECOES_NEGOCIOS = [
  { key: 'compras', icon: '🛒', label: 'Compras' },
  { key: 'vendas',  icon: '💰', label: 'Vendas' },
]
const negociosOpen   = ref(true)
const estoqueOpen    = ref(true)
const nutricaoOpen   = ref(true)
const relatoriosOpen = ref(true)
const sidebarCollapsed = ref(localStorage.getItem('sidebar-collapsed') === '1')
const mobileSidebarOpen = ref(false)
function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
  localStorage.setItem('sidebar-collapsed', sidebarCollapsed.value ? '1' : '0')
}
watch(() => route.path, () => { mobileSidebarOpen.value = false })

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
/* ── Sidebar ─────────────────────────────────────────────── */
.sidebar-item {
  @apply flex items-center gap-2.5 px-3 py-2 text-sm rounded-md
         text-muted-foreground hover:bg-accent hover:text-accent-foreground
         transition-colors w-full text-left;
}
.router-link-active.sidebar-item {
  @apply bg-accent text-foreground font-medium;
}
.sidebar-sub {
  @apply pl-8;
}
.sidebar-dashboard {
  @apply flex items-center gap-2.5 px-3 py-2 text-sm rounded-md font-semibold
         text-primary bg-primary/10 hover:bg-primary/15 transition-colors;
}
.sidebar-section-label {
  @apply px-3 pb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider;
}

/* ── Topbar ──────────────────────────────────────────────── */
.top-link {
  @apply flex items-center gap-1 px-3 py-1.5 text-sm text-muted-foreground rounded-md
         hover:bg-accent hover:text-accent-foreground transition-colors whitespace-nowrap;
}
.router-link-active.top-link {
  @apply text-foreground font-medium bg-accent;
}
.dropdown-panel {
  @apply absolute top-full mt-1 bg-popover border border-border rounded-lg shadow-lg min-w-40 z-20 py-1;
}
.dropdown-item {
  @apply flex items-center gap-2 px-4 py-2 text-sm text-popover-foreground hover:bg-accent transition-colors;
}
</style>
