// ─── Business Units ───────────────────────────────────────────────────────────

export type BusinessUnit = 'imobiliario' | 'agronegocio' | 'familia' | 'contabilidade'

// ─── Semantic Perfis per BU ───────────────────────────────────────────────────

export type PerfilImob    = 'proprietario' | 'gestor' | 'locatario' | 'corretor' | 'imobiliaria' | 'morador' | 'admin' | 'prospect'
export type PerfilAgro    = 'proprietario' | 'gestor' | 'operacional' | 'tecnico'
export type PerfilFamilia = 'patriarca' | 'gestor' | 'membro'
export type PerfilContab  = 'proprietario' | 'contador' | 'financeiro'

export type PerfilBU = PerfilImob | PerfilAgro | PerfilFamilia | PerfilContab

// ─── Auth Tokens ──────────────────────────────────────────────────────────────

/**
 * BridgeToken: emitido pelo core-api após login bem-sucedido.
 * Duração curta (5min). Usado para trocar por um BU-scoped access token.
 */
export interface BridgeTokenPayload {
  sub: string         // userId (ObjectId string)
  email: string
  nome: string
  isAdmin: boolean    // true = acesso cross-BU irrestrito
  type: 'bridge'
  iat?: number
  exp?: number
}

/**
 * BUAccessToken: emitido por cada BU API após troca do bridge token.
 * Duração normal (15min). Contém perfil específico da BU.
 */
export interface BUAccessTokenPayload {
  sub: string         // userId
  bu: BusinessUnit
  perfil: PerfilBU
  nome: string
  email: string
  isAdmin: boolean    // preservado do bridge token
  type: 'access'
  iat?: number
  exp?: number
}

/**
 * ServiceToken: para chamadas inter-serviço (sem usuário).
 * Ex: contabilidade-api → imobiliario-api ao criar Despesa.
 */
export interface ServiceTokenPayload {
  service: string     // nome do serviço chamador
  type: 'service'
  iat?: number
  exp?: number
}

// ─── Auth Response DTOs ───────────────────────────────────────────────────────

export type NavStyle = 'sidebar' | 'topbar'

export interface LoginResponse {
  bridgeToken: string
  user: {
    id: string
    nome: string
    email: string
    isAdmin: boolean
  }
  /** BUs às quais o usuário tem acesso (para o hub redirecionar) */
  buAccess: BusinessUnit[]
  navStyle?: NavStyle
}

export interface BUTokenResponse {
  accessToken: string
  user: {
    id: string
    nome: string
    email: string
    bu: BusinessUnit
    perfil: PerfilBU
    isAdmin: boolean
  }
  navStyle?: NavStyle
}

// ─── Membro ───────────────────────────────────────────────────────────────────

export interface IMembro {
  _id: string
  userId: string
  bu: BusinessUnit
  perfil: PerfilBU
  ativo: boolean
  // Denormalizados do core para evitar join cross-DB em listagens
  nome: string
  email: string
  createdAt: string
  updatedAt: string
}

// ─── Request augmentation (used in Express apps) ─────────────────────────────

export interface AuthenticatedUser {
  id: string
  bu: BusinessUnit
  perfil: PerfilBU
  nome: string
  email: string
  isAdmin: boolean
}

// ─── Errors ───────────────────────────────────────────────────────────────────

export interface ApiErrorResponse {
  error: string
  code: string
}

// ─── Pagination ───────────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  limit: number
}

// ─── Service-to-service DTOs ─────────────────────────────────────────────────

export interface CreateDespesaFromImportDto {
  userId: string          // quem importou
  dataTransacao: string   // ISO date
  descricao: string
  valorTotal: number
  formaPagamento?: string
  fornecedor?: string
  categoriaId?: string
  centroCustoId?: string
  centroCustoNome?: string
  contaBancoTransacaoId?: string  // ref para TransacaoBanco em edera_contabilidade
}
