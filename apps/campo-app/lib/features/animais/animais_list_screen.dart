import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/api/agro_dio.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';

final _animaisProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/animais-agro', queryParameters: {'limit': 200});
  final data = res.data;
  final items = data is List ? data : (data['docs'] ?? data['animais'] ?? []);
  return List<Map<String, dynamic>>.from(items as List);
});

class AnimaisListScreen extends ConsumerWidget {
  const AnimaisListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_animaisProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Animais'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_animaisProvider),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          message: 'Erro ao carregar animais',
          onRetry: () => ref.invalidate(_animaisProvider),
        ),
        data: (animais) {
          if (animais.isEmpty) {
            return const EmptyView(
                message: 'Nenhum animal encontrado', icon: Icons.pets_outlined);
          }
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(_animaisProvider),
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: animais.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, i) => _AnimalCard(animal: animais[i]),
            ),
          );
        },
      ),
    );
  }
}

class _AnimalCard extends StatelessWidget {
  final Map<String, dynamic> animal;
  const _AnimalCard({required this.animal});

  @override
  Widget build(BuildContext context) {
    final brinco = animal['brinco'] as String? ?? '—';
    final sexo = animal['sexo'] as String? ?? '';
    final categoria = animal['categoria'] as String? ?? '';
    final pesoEntrada = animal['pesoEntradaKg'] as num?;

    final sexoIcon = sexo == 'M' ? '♂' : sexo == 'F' ? '♀' : '';

    return InkWell(
      onTap: () => context.push('/animais/${animal['_id']}'),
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
                color: const Color(0xFF8B4513).withOpacity(0.1),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Center(
                child: Text(
                  sexoIcon,
                  style: const TextStyle(fontSize: 20, color: Color(0xFF8B4513)),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Brinco $brinco',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '$categoria${pesoEntrada != null ? ' · Entrada: ${fmtKg(pesoEntrada)}' : ''}',
                    style: const TextStyle(fontSize: 12, color: Color(0xFF6B7280)),
                  ),
                ],
              ),
            ),
            const Icon(Icons.chevron_right, color: Color(0xFFD1D5DB), size: 18),
          ],
        ),
      ),
    );
  }
}
