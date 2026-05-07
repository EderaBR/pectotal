import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/agro_dio.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';

final _loteDetailProvider =
    FutureProvider.autoDispose.family<Map<String, dynamic>, String>((ref, id) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/lotes/$id');
  return Map<String, dynamic>.from(res.data as Map);
});

class LoteDetailScreen extends ConsumerWidget {
  final String id;
  const LoteDetailScreen({super.key, required this.id});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_loteDetailProvider(id));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Detalhe do Lote'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_loteDetailProvider(id)),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          message: 'Erro ao carregar lote',
          onRetry: () => ref.invalidate(_loteDetailProvider(id)),
        ),
        data: (lote) => _LoteDetailBody(lote: lote),
      ),
    );
  }
}

class _LoteDetailBody extends StatelessWidget {
  final Map<String, dynamic> lote;
  const _LoteDetailBody({required this.lote});

  @override
  Widget build(BuildContext context) {
    final historico = (lote['historicoPosicao'] as List?)?.cast<Map<String, dynamic>>() ?? [];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _InfoCard(children: [
          _InfoRow('Nome', lote['nome'] as String? ?? '—'),
          _InfoRow('Fase', lote['fase'] as String? ?? '—'),
          _InfoRow('Categoria', lote['categoria'] as String? ?? '—'),
          _InfoRow('Qtd animais', '${lote['quantidadeAtual'] ?? 0}'),
          _InfoRow('Peso médio', fmtKg(lote['pesoMedioAtualKg'] as num?)),
          _InfoRow('Status', lote['status'] as String? ?? '—'),
        ]),
        const SizedBox(height: 12),
        if (historico.isNotEmpty) ...[
          const _SectionTitle('Histórico de posição'),
          const SizedBox(height: 8),
          ...historico.reversed.take(10).map((h) => _HistoricoItem(h: h)),
        ],
      ],
    );
  }
}

class _InfoCard extends StatelessWidget {
  final List<Widget> children;
  const _InfoCard({required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE5E7EB)),
      ),
      child: Column(children: children),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final String label;
  final String value;
  const _InfoRow(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Expanded(
            flex: 2,
            child: Text(label,
                style: const TextStyle(fontSize: 13, color: Color(0xFF6B7280))),
          ),
          Expanded(
            flex: 3,
            child: Text(value,
                style:
                    const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
          ),
        ],
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String text;
  const _SectionTitle(this.text);

  @override
  Widget build(BuildContext context) {
    return Text(text,
        style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: Color(0xFF6B7280),
            letterSpacing: 0.4));
  }
}

class _HistoricoItem extends StatelessWidget {
  final Map<String, dynamic> h;
  const _HistoricoItem({required this.h});

  @override
  Widget build(BuildContext context) {
    final area = h['area'] as Map<String, dynamic>?;
    final nomeArea = area?['nome'] as String? ?? 'Área desconhecida';
    final entrada = fmtDate(h['dataEntrada'] as String?);
    final saida = h['dataSaida'] != null ? fmtDate(h['dataSaida'] as String) : 'atual';

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFFE5E7EB)),
      ),
      child: Row(
        children: [
          const Icon(Icons.place_outlined, size: 18, color: Color(0xFF6B7280)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(nomeArea,
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
                Text('$entrada → $saida',
                    style: const TextStyle(fontSize: 11, color: Color(0xFF9CA3AF))),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
