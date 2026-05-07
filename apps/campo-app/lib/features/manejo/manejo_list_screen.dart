import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/api/agro_dio.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';
import 'manejo_labels.dart';

final _manejoProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/manejo-agro', queryParameters: {'limit': 100});
  final data = res.data;
  final items = data is List ? data : (data['docs'] ?? data['manejos'] ?? []);
  return List<Map<String, dynamic>>.from(items as List);
});

class ManejoListScreen extends ConsumerWidget {
  const ManejoListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_manejoProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Manejos'),
        actions: [
          IconButton(
            icon: const Icon(Icons.add),
            tooltip: 'Registrar manejo',
            onPressed: () => context.push('/manejo/novo'),
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_manejoProvider),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          message: 'Erro ao carregar manejos',
          onRetry: () => ref.invalidate(_manejoProvider),
        ),
        data: (manejos) {
          if (manejos.isEmpty) {
            return const EmptyView(
              message: 'Nenhum manejo registrado',
              icon: Icons.assignment_outlined,
            );
          }
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(_manejoProvider),
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: manejos.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, i) => _ManejoCard(m: manejos[i]),
            ),
          );
        },
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.push('/manejo/novo'),
        backgroundColor: const Color(0xFF2D5016),
        icon: const Icon(Icons.add, color: Colors.white),
        label: const Text('Registrar', style: TextStyle(color: Colors.white)),
      ),
    );
  }
}

class _ManejoCard extends StatelessWidget {
  final Map<String, dynamic> m;
  const _ManejoCard({required this.m});

  @override
  Widget build(BuildContext context) {
    final tipo = m['tipoManejo'] as String? ?? '';
    final label = ManejoLabels.label(tipo);
    final lote = m['loteId'] as Map<String, dynamic>?;
    final loteName = lote?['nome'] as String? ?? '—';
    final data = m['data'] as String?;
    final insumos = (m['insumosUsados'] as List?)?.length ?? 0;

    return Container(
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
              color: const Color(0xFF2D5016).withOpacity(0.08),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(Icons.assignment,
                color: Color(0xFF2D5016), size: 22),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label,
                    style: const TextStyle(
                        fontWeight: FontWeight.w600, fontSize: 14)),
                const SizedBox(height: 2),
                Text(
                  'Lote: $loteName · ${fmtDate(data)}',
                  style:
                      const TextStyle(fontSize: 12, color: Color(0xFF6B7280)),
                ),
              ],
            ),
          ),
          if (insumos > 0)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              decoration: BoxDecoration(
                color: const Color(0xFFEFF6FF),
                borderRadius: BorderRadius.circular(6),
              ),
              child: Text(
                '$insumos insumo${insumos > 1 ? 's' : ''}',
                style: const TextStyle(
                    fontSize: 10,
                    color: Color(0xFF1D4ED8),
                    fontWeight: FontWeight.w500),
              ),
            ),
        ],
      ),
    );
  }
}
