import { Historico, IHistorico, HistoricoEntidade } from '../models/Historico'

export interface LogEntry {
  entidade: HistoricoEntidade
  entidadeId: string
  acao: string
  descricao: string
  usuario?: string
  dadosAntigos?: Record<string, unknown>
  dadosNovos?: Record<string, unknown>
}

export interface ListHistoricoFilters {
  entidade?: HistoricoEntidade
  entidadeId?: string
  usuario?: string
  from?: Date
  to?: Date
  page?: number
  limit?: number
}

export async function log(entry: LogEntry): Promise<void> {
  await Historico.create({
    entidade: entry.entidade,
    entidadeId: entry.entidadeId,
    acao: entry.acao,
    descricao: entry.descricao,
    usuario: entry.usuario,
    dadosAntigos: entry.dadosAntigos,
    dadosNovos: entry.dadosNovos,
  })
}

export async function listHistorico(filters: ListHistoricoFilters = {}): Promise<{
  data: IHistorico[]
  total: number
  page: number
  limit: number
}> {
  const { entidade, entidadeId, usuario, from, to, page = 1, limit = 50 } = filters
  const query: Record<string, unknown> = {}
  if (entidade) query.entidade = entidade
  if (entidadeId) query.entidadeId = entidadeId
  if (usuario) query.usuario = usuario
  if (from || to) {
    const dateFilter: Record<string, Date> = {}
    if (from) dateFilter.$gte = from
    if (to) dateFilter.$lte = to
    query.createdAt = dateFilter
  }

  const [data, total] = await Promise.all([
    Historico.find(query)
      .skip((page - 1) * limit)
      .limit(limit)
      .sort({ createdAt: -1 })
      .lean() as unknown as Promise<IHistorico[]>,
    Historico.countDocuments(query),
  ])
  return { data, total, page, limit }
}
