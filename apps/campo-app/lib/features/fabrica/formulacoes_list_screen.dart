import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/agro_dio.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';

final _formulacoesProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/fabrica/formulacoes');
  final data = res.data;
  final items = data is List ? data : (data['docs'] ?? data['formulacoes'] ?? []);
  return List<Map<String, dynamic>>.from(items as List);
});

class FormulacoesListScreen extends ConsumerWidget {
  const FormulacoesListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_formulacoesProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Formulações'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_formulacoesProvider),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          message: 'Erro ao carregar formulações',
          onRetry: () => ref.invalidate(_formulacoesProvider),
        ),
        data: (formulacoes) {
          if (formulacoes.isEmpty) {
            return const EmptyView(
                message: 'Nenhuma formulação cadastrada',
                icon: Icons.blender_outlined);
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: formulacoes.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (_, i) => _FormulacaoCard(f: formulacoes[i]),
          );
        },
      ),
    );
  }
}

class _FormulacaoCard extends StatefulWidget {
  final Map<String, dynamic> f;
  const _FormulacaoCard({required this.f});

  @override
  State<_FormulacaoCard> createState() => _FormulacaoCardState();
}

class _FormulacaoCardState extends State<_FormulacaoCard> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final ingredientes =
        (widget.f['ingredientes'] as List?)?.cast<Map<String, dynamic>>() ?? [];
    final perfil = widget.f['perfilNutricional'] as Map<String, dynamic>?;

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE5E7EB)),
      ),
      child: Column(
        children: [
          InkWell(
            onTap: () => setState(() => _expanded = !_expanded),
            borderRadius: BorderRadius.circular(12),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: const Color(0xFF7B1FA2).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(Icons.blender,
                        color: Color(0xFF7B1FA2), size: 20),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.f['nome'] as String? ?? '—',
                          style: const TextStyle(
                              fontWeight: FontWeight.w600, fontSize: 14),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${ingredientes.length} ingredientes',
                          style: const TextStyle(
                              fontSize: 12, color: Color(0xFF6B7280)),
                        ),
                      ],
                    ),
                  ),
                  Icon(
                    _expanded
                        ? Icons.keyboard_arrow_up
                        : Icons.keyboard_arrow_down,
                    color: const Color(0xFF9CA3AF),
                  ),
                ],
              ),
            ),
          ),
          if (_expanded) ...[
            const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Ingredients
                  ...ingredientes.map((ing) {
                    final nome = (ing['estoqueItemId'] as Map<String, dynamic>?)?['nome']
                            as String? ??
                        ing['nome'] as String? ??
                        '—';
                    final pct = ing['percentual'] as num? ?? 0;
                    final qtyPer100 = ing['quantidadePor100kg'] as num?;
                    return Padding(
                      padding: const EdgeInsets.symmetric(vertical: 3),
                      child: Row(
                        children: [
                          Expanded(
                              child: Text(nome,
                                  style: const TextStyle(fontSize: 13))),
                          Text(
                            '${fmtNum(pct)}%${qtyPer100 != null ? ' (${fmtNum(qtyPer100)} kg/100kg)' : ''}',
                            style: const TextStyle(
                                fontSize: 12,
                                color: Color(0xFF6B7280)),
                          ),
                        ],
                      ),
                    );
                  }),
                  if (perfil != null) ...[
                    const SizedBox(height: 10),
                    const Divider(height: 1),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      children: [
                        if (perfil['pb'] != null)
                          _NutChip('PB', '${fmtNum(perfil['pb'])}%'),
                        if (perfil['ndt'] != null)
                          _NutChip('NDT', '${fmtNum(perfil['ndt'])}%'),
                        if (perfil['em'] != null)
                          _NutChip('EM', '${fmtNum(perfil['em'])} Mcal'),
                        if (perfil['ms'] != null)
                          _NutChip('MS', '${fmtNum(perfil['ms'])}%'),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _NutChip extends StatelessWidget {
  final String label;
  final String value;
  const _NutChip(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: const Color(0xFFF3E8FF),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        '$label: $value',
        style: const TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w500,
            color: Color(0xFF7B1FA2)),
      ),
    );
  }
}
