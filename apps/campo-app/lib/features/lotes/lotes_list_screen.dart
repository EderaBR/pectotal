import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/api/agro_dio.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';

final _lotesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/lotes', queryParameters: {'limit': 200});
  final data = res.data;
  final items = data is List ? data : (data['docs'] ?? data['lotes'] ?? []);
  return List<Map<String, dynamic>>.from(items as List);
});

class LotesListScreen extends ConsumerWidget {
  const LotesListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_lotesProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Lotes'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_lotesProvider),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          message: 'Erro ao carregar lotes',
          onRetry: () => ref.invalidate(_lotesProvider),
        ),
        data: (lotes) {
          if (lotes.isEmpty) {
            return const EmptyView(message: 'Nenhum lote encontrado', icon: Icons.groups_outlined);
          }
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(_lotesProvider),
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: lotes.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, i) => _LoteCard(lote: lotes[i]),
            ),
          );
        },
      ),
    );
  }
}

class _LoteCard extends StatelessWidget {
  final Map<String, dynamic> lote;
  const _LoteCard({required this.lote});

  @override
  Widget build(BuildContext context) {
    final fase = lote['fase'] as String? ?? '';
    final qtd = lote['quantidadeAtual'] as num? ?? 0;
    final pesoMedio = lote['pesoMedioAtualKg'] as num?;

    return InkWell(
      onTap: () => context.push('/lotes/${lote['_id']}'),
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFE5E7EB)),
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: const Color(0xFF2D5016).withOpacity(0.1),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.groups, color: Color(0xFF2D5016), size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    lote['nome'] as String? ?? 'Lote',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '$qtd animais${pesoMedio != null ? ' · ${fmtKg(pesoMedio)} médio' : ''}',
                    style: const TextStyle(fontSize: 12, color: Color(0xFF6B7280)),
                  ),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                _FaseChip(fase),
                const SizedBox(height: 4),
                const Icon(Icons.chevron_right, color: Color(0xFFD1D5DB), size: 18),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _FaseChip extends StatelessWidget {
  final String fase;
  const _FaseChip(this.fase);

  @override
  Widget build(BuildContext context) {
    const colors = {
      'cria': (bg: Color(0xFFDCFCE7), fg: Color(0xFF166534)),
      'recria': (bg: Color(0xFFDBEAFE), fg: Color(0xFF1D4ED8)),
      'engorda': (bg: Color(0xFFFEF9C3), fg: Color(0xFF854D0E)),
      'terminacao': (bg: Color(0xFFFFEDD5), fg: Color(0xFFC2410C)),
    };
    final c = colors[fase] ?? (bg: const Color(0xFFF3F4F6), fg: const Color(0xFF374151));

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: c.bg,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        fase,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: c.fg),
      ),
    );
  }
}
