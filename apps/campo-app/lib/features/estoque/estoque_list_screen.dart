import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/api/agro_dio.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';

final _estoqueProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/estoque-agro', queryParameters: {'limit': 200});
  final data = res.data;
  final items = data is List ? data : (data['docs'] ?? data['itens'] ?? []);
  return List<Map<String, dynamic>>.from(items as List);
});

class EstoqueListScreen extends ConsumerStatefulWidget {
  const EstoqueListScreen({super.key});

  @override
  ConsumerState<EstoqueListScreen> createState() => _EstoqueListScreenState();
}

class _EstoqueListScreenState extends ConsumerState<EstoqueListScreen> {
  String _searchText = '';

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(_estoqueProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Estoque'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_estoqueProvider),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: TextField(
              decoration: InputDecoration(
                hintText: 'Buscar item...',
                prefixIcon: const Icon(Icons.search, size: 20),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                filled: true,
                fillColor: Colors.white,
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              ),
              onChanged: (v) => setState(() => _searchText = v.toLowerCase()),
            ),
          ),
          Expanded(
            child: async.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ErrorView(
                message: 'Erro ao carregar estoque',
                onRetry: () => ref.invalidate(_estoqueProvider),
              ),
              data: (itens) {
                final filtered = _searchText.isEmpty
                    ? itens
                    : itens.where((i) =>
                        (i['nome'] as String? ?? '').toLowerCase().contains(_searchText) ||
                        '${i['codigoNumerico'] ?? ''}'.contains(_searchText)).toList();

                if (filtered.isEmpty) {
                  return const EmptyView(
                      message: 'Nenhum item encontrado',
                      icon: Icons.inventory_2_outlined);
                }

                return RefreshIndicator(
                  onRefresh: () async => ref.invalidate(_estoqueProvider),
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (_, i) => _EstoqueCard(item: filtered[i]),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _EstoqueCard extends StatelessWidget {
  final Map<String, dynamic> item;
  const _EstoqueCard({required this.item});

  @override
  Widget build(BuildContext context) {
    final qtdAtual = item['quantidadeAtual'] as num? ?? 0;
    final qtdMin = item['estoqueMinimo'] as num? ?? 0;
    final unidade = item['unidade'] as String? ?? '';
    final natureza = item['natureza'] as String? ?? '';
    final codigo = item['codigoNumerico'] as int?;
    final isBaixo = qtdMin > 0 && qtdAtual <= qtdMin;

    return InkWell(
      onTap: () => context.push('/estoque/${item['_id']}/movimentacoes'),
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isBaixo ? const Color(0xFFFCA5A5) : const Color(0xFFE5E7EB),
          ),
        ),
        child: Row(
          children: [
            // Status indicator
            Container(
              width: 6,
              height: 44,
              decoration: BoxDecoration(
                color: isBaixo
                    ? const Color(0xFFDC2626)
                    : const Color(0xFF2D5016),
                borderRadius: BorderRadius.circular(3),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      if (codigo != null)
                        Container(
                          margin: const EdgeInsets.only(right: 6),
                          padding: const EdgeInsets.symmetric(
                              horizontal: 5, vertical: 1),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF3F4F6),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            '#$codigo',
                            style: const TextStyle(
                                fontSize: 10, color: Color(0xFF9CA3AF)),
                          ),
                        ),
                      Expanded(
                        child: Text(
                          item['nome'] as String? ?? '—',
                          style: const TextStyle(
                              fontWeight: FontWeight.w600, fontSize: 14),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '$natureza · $unidade',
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
                  fmtNum(qtdAtual),
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: isBaixo
                        ? const Color(0xFFDC2626)
                        : const Color(0xFF1A3009),
                  ),
                ),
                if (isBaixo)
                  const Text(
                    'Estoque baixo',
                    style: TextStyle(fontSize: 10, color: Color(0xFFDC2626)),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
