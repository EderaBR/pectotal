export type PerfilAgro = 'proprietario' | 'gestor' | 'operacional' | 'tecnico'
export interface AuthUser {
  id: string
  nome: string
  email: string
  bu: 'agronegocio'
  perfil: PerfilAgro
  isAdmin: boolean
}
