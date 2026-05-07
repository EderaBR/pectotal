import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import type { AuthUser } from '../types/auth'

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3003/api'

export const useAuthStore = defineStore('auth', () => {
  const accessToken = ref<string | null>(null)
  const user = ref<AuthUser | null>(null)
  const isLoading = ref(false)
  const navStyle = ref<'sidebar' | 'topbar'>(
    (localStorage.getItem('navStyle') as 'sidebar' | 'topbar') ?? 'sidebar'
  )
  const isAuthenticated = computed(() => !!accessToken.value && !!user.value)
  const hasPerfil = (p: string) => user.value?.isAdmin || user.value?.perfil === p

  async function setNavStyle(style: 'sidebar' | 'topbar') {
    navStyle.value = style
    localStorage.setItem('navStyle', style)
    try {
      await fetch(`${API}/auth/me/preferencias`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken.value ? { Authorization: `Bearer ${accessToken.value}` } : {}),
        },
        body: JSON.stringify({ navStyle: style }),
      })
    } catch { /* best effort */ }
  }

  function applyAuthResponse(d: { accessToken: string; user: AuthUser; navStyle?: string }) {
    accessToken.value = d.accessToken
    user.value = d.user
    if (d.navStyle) { navStyle.value = d.navStyle as any; localStorage.setItem('navStyle', d.navStyle) }
  }

  async function login(email: string, senha: string) {
    isLoading.value = true
    try {
      const r = await fetch(`${API}/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, senha }),
      })
      if (!r.ok) {
        const b = await r.json().catch(() => ({}))
        throw new Error(b.error ?? 'Erro ao fazer login')
      }
      applyAuthResponse(await r.json())
    } finally {
      isLoading.value = false
    }
  }

  async function refresh() {
    const r = await fetch(`${API}/auth/refresh`, { method: 'POST', credentials: 'include' })
    if (!r.ok) {
      accessToken.value = null
      user.value = null
      throw new Error('Sessão expirada')
    }
    applyAuthResponse(await r.json())
  }

  async function logout() {
    try {
      await fetch(`${API}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: accessToken.value ? { Authorization: `Bearer ${accessToken.value}` } : {},
      })
    } catch { /* ignore */ }
    accessToken.value = null
    user.value = null
  }

  async function initFromSession() {
    if (isAuthenticated.value) return
    try {
      await refresh()
    } catch {
      accessToken.value = null
      user.value = null
    }
  }

  return { accessToken, user, isLoading, isAuthenticated, hasPerfil, navStyle, setNavStyle, login, refresh, logout, initFromSession }
})
