export type BusinessUnit = 'imobiliario' | 'agronegocio' | 'familia' | 'contabilidade';
export declare enum PerfilImob {
    PROPRIETARIO = "proprietario",// dono do imóvel / empresa imobiliária
    GESTOR = "gestor",// gestor operacional da carteira
    LOCATARIO = "locatario",// inquilino com acesso ao portal
    CORRETOR = "corretor",// corretor de imóveis vinculado
    IMOBILIARIA = "imobiliaria",// representante de imobiliária parceira
    MORADOR = "morador"
}
export declare enum PerfilAgro {
    PROPRIETARIO = "proprietario",// dono da fazenda / grupo
    GESTOR = "gestor",// gestor administrativo
    OPERACIONAL = "operacional",// funcionário operacional (lançamentos)
    TECNICO = "tecnico"
}
export declare enum PerfilFamilia {
    PATRIARCA = "patriarca",// dono / tomador de decisão
    GESTOR = "gestor",// gestor financeiro da família
    MEMBRO = "membro"
}
export declare enum PerfilContab {
    PROPRIETARIO = "proprietario",// proprietário com acesso contábil
    CONTADOR = "contador",// contador externo
    FINANCEIRO = "financeiro"
}
export type PerfilBU = PerfilImob | PerfilAgro | PerfilFamilia | PerfilContab;
/**
 * BridgeToken: emitido pelo core-api após login bem-sucedido.
 * Duração curta (5min). Usado para trocar por um BU-scoped access token.
 */
export interface BridgeTokenPayload {
    sub: string;
    email: string;
    nome: string;
    isAdmin: boolean;
    type: 'bridge';
    iat?: number;
    exp?: number;
}
/**
 * BUAccessToken: emitido por cada BU API após troca do bridge token.
 * Duração normal (15min). Contém perfil específico da BU.
 */
export interface BUAccessTokenPayload {
    sub: string;
    bu: BusinessUnit;
    perfil: PerfilBU;
    nome: string;
    email: string;
    isAdmin: boolean;
    type: 'access';
    iat?: number;
    exp?: number;
}
/**
 * ServiceToken: para chamadas inter-serviço (sem usuário).
 * Ex: contabilidade-api → imobiliario-api ao criar Despesa.
 */
export interface ServiceTokenPayload {
    service: string;
    type: 'service';
    iat?: number;
    exp?: number;
}
export interface LoginResponse {
    bridgeToken: string;
    user: {
        id: string;
        nome: string;
        email: string;
        isAdmin: boolean;
    };
    /** BUs às quais o usuário tem acesso (para o hub redirecionar) */
    buAccess: BusinessUnit[];
}
export interface BUTokenResponse {
    accessToken: string;
    user: {
        id: string;
        nome: string;
        email: string;
        bu: BusinessUnit;
        perfil: PerfilBU;
        isAdmin: boolean;
    };
}
export interface IMembro {
    _id: string;
    userId: string;
    bu: BusinessUnit;
    perfil: PerfilBU;
    ativo: boolean;
    nome: string;
    email: string;
    createdAt: string;
    updatedAt: string;
}
export interface AuthenticatedUser {
    id: string;
    bu: BusinessUnit;
    perfil: PerfilBU;
    nome: string;
    email: string;
    isAdmin: boolean;
}
export interface ApiErrorResponse {
    error: string;
    code: string;
}
export interface PaginatedResponse<T> {
    data: T[];
    total: number;
    page: number;
    limit: number;
}
export interface CreateDespesaFromImportDto {
    userId: string;
    dataTransacao: string;
    descricao: string;
    valorTotal: number;
    formaPagamento?: string;
    fornecedor?: string;
    categoriaId?: string;
    centroCustoId?: string;
    contaBancoTransacaoId?: string;
}
//# sourceMappingURL=index.d.ts.map