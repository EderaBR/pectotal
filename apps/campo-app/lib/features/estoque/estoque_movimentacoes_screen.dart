import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/agro_dio.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';

final _movProvider =
    FutureProvider.autoDispose.family<Map<String, dynamic>, String>((ref, id) async {
  final dio = ref.watch(agroDioProvider);
  final itemRes = await dio.get('/estoque-agro/$id');
  final movRes = await dio.get('/estoque-agro/$id/movimentacoes');
  final movData = movRes.data;
  final movs = movData is List ? movData : (movData['docs'] ?? movData['movimentacoes'] ?? []);
  return {
    'item': Map<String, dynamic>.from(itemRes.data as Map),
    'movimentacoes': List<Map<String, dynamic>>.from(movs as List),
  };
});

class EstoqueMovimentacoesScreen extends ConsumerWidget {
  final String id;
  const EstoqueMovimentacoesScreen({super.key, required this.id});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_movProvider(id));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Movimentações'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_movProvider(id)),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          message: 'Erro ao carregar',
          onRetry: () => ref.invalidate(_movProvider(id)),
        ),
        data: (data) {
          final item = data['item'] as Map<String, dynamic>;
          final movs = data['movimentacoes'] as List<Map<String, dynamic>>;

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // Item summary — no financial fields
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFE5E7EB)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item['nome'] as String? ?? '—',
                      style: const TextStyle(
                          fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        _StatChip(
                          label: 'Disponível',
                          value: fmtNum(
                            ((item['quantidadeAtual'] as num? ?? 0) -
                                (item['quantidadeReservada'] as num? ?? 0)),
                          ),
                          color: const Color(0xFF2D5016),
                        ),
                        const SizedBox(width: 8),
                        _StatChip(
                          label: 'Total',
                          value: fmtNum(item['quantidadeAtual'] as num?),
                          color: const Color(0xFF1D4ED8),
                        ),
                        const SizedBox(width: 8),
                        _StatChip(
                          label: 'Reservado',
                          value: fmtNum(item['quantidadeReservada'] as num?),
                          color: const Color(0xFF9333EA),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              const Text(
                'MOVIMENTAÇÕES',
                style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF6B7280),
                    letterSpacing: 0.5),
              ),
              const SizedBox(height: 8),
              if (movs.isEmpty)
                const EmptyView(
                    message: 'Nenhuma movimentação',
                    icon: Icons.swap_horiz_outlined)
              else
                ...movs.reversed.take(50).map((m) => _MovItem(m: m, unidade: item['unidade'] as String? ?? '')),
            ],
          );
        },
      ),
    );
  }
}

class _StatChip extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _StatChip({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: color.withOpacity(0.08),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        children: [
          Text(value,
              style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: color)),
          Text(label,
              style: const TextStyle(
                  fontSize: 10, color: Color(0xFF6B7280))),
        ],
      ),
    );
  }
}

class _MovItem extends StatelessWidget {
  final Map<String, dynamic> m;
  final String unidade;
  const _MovItem({required this.m, required this.unidade});

  static const _tipoConfig = {
    'entrada': (icon: Icons.arrow_downward, color: Color(0xFF16A34A), label: 'Entrada'),
    'saida': (icon: Icons.arrow_upward, color: Color(0xFFDC2626), label: 'Saída'),
    'reserva': (icon: Icons.lock_outline, color: Color(0xFF9333EA), label: 'Reserva'),
    'liberacao_reserva': (icon: Icons.lock_open_outlined, color: Color(0xFF0EA5E9), label: 'Lib. Reserva'),
    'ajuste': (icon: Icons.tune, color: Color(0xFFEA580C), label: 'Ajuste'),
  };

  @override
  Widget build(BuildContext context) {
    final tipo = m['tipoMovimentacao'] as String? ?? '';
    final config = _tipoConfig[tipo] ??
        (icon: Icons.swap_horiz, color: const Color(0xFF6B7280), label: tipo);
    final qtd = m['quantidade'] as num? ?? 0;
    final saldo = m['saldoApos'] as num?;
    final isEntrada =
        tipo == 'entrada' || tipo == 'liberacao_reserva';

    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFFE5E7EB)),
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: config.color.withOpacity(0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(config.icon, size: 18, color: config.color),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(config.label,
                    style: const TextStyle(
                        fontSize: 13, fontWeight: FontWeight.w500)),
                Text(
                  fmtDate(m['criadoEm'] as String? ?? m['createdAt'] as String?),
                  style: const TextStyle(
                      fontSize: 11, color: Color(0xFF9CA3AF)),
                ),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                '${isEntrada ? '+' : '-'}${fmtNum(qtd)} $unidade',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: config.color,
                ),
              ),
              if (saldo != null)
                Text(
                  'Saldo: ${fmtNum(saldo)}',
                  style: const TextStyle(
                      fontSize: 10, color: Color(0xFF9CA3AF)),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
