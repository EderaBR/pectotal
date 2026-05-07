import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/agro_dio.dart';
import '../../core/auth/auth_provider.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';

final _ordensProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/fabrica/ordens', queryParameters: {'limit': 100});
  final data = res.data;
  final items = data is List ? data : (data['docs'] ?? data['ordens'] ?? []);
  return List<Map<String, dynamic>>.from(items as List);
});

class OrdensListScreen extends ConsumerWidget {
  const OrdensListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_ordensProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Ordens de Produção'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_ordensProvider),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          message: 'Erro ao carregar ordens',
          onRetry: () => ref.invalidate(_ordensProvider),
        ),
        data: (ordens) {
          if (ordens.isEmpty) {
            return const EmptyView(
                message: 'Nenhuma ordem de produção',
                icon: Icons.factory_outlined);
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: ordens.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (_, i) => _OrdemCard(ordem: ordens[i]),
          );
        },
      ),
    );
  }
}

class _OrdemCard extends ConsumerStatefulWidget {
  final Map<String, dynamic> ordem;
  const _OrdemCard({required this.ordem});

  @override
  ConsumerState<_OrdemCard> createState() => _OrdemCardState();
}

class _OrdemCardState extends ConsumerState<_OrdemCard> {
  bool _loading = false;

  static const _statusConfig = {
    'rascunho': (label: 'Rascunho', color: Color(0xFF6B7280)),
    'confirmada': (label: 'Confirmada', color: Color(0xFF1D4ED8)),
    'em_producao': (label: 'Em Produção', color: Color(0xFFD97706)),
    'concluida': (label: 'Concluída', color: Color(0xFF16A34A)),
    'cancelada': (label: 'Cancelada', color: Color(0xFFDC2626)),
  };

  Future<void> _action(String endpoint, {Map<String, dynamic>? body}) async {
    setState(() => _loading = true);
    try {
      final dio = ref.read(agroDioProvider);
      await dio.post(
          '/fabrica/ordens/${widget.ordem['_id']}/$endpoint',
          data: body);
      if (mounted) {
        ref.invalidate(_ordensProvider);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ordem ${endpoint.replaceAll('_', ' ')} com sucesso!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Erro: ${e.toString()}')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _concluirDialog() async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Concluir Ordem'),
        content: TextField(
          controller: ctrl,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: const InputDecoration(
            labelText: 'Qtd produzida (kg)',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancelar')),
          ElevatedButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Confirmar')),
        ],
      ),
    );
    if (ok == true && ctrl.text.isNotEmpty) {
      final qtd = double.tryParse(ctrl.text.replaceAll(',', '.'));
      if (qtd != null) {
        await _action('concluir', body: {'quantidadeProduzidaKg': qtd});
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final status = widget.ordem['status'] as String? ?? '';
    final config = _statusConfig[status] ??
        (label: status, color: const Color(0xFF6B7280));
    final numero = widget.ordem['numero'] as String? ?? widget.ordem['_id'];
    final formulacao = widget.ordem['formulacaoId'] as Map<String, dynamic>?;
    final nomeForm = formulacao?['nome'] as String? ?? '—';
    final qtd = widget.ordem['quantidadeKg'] as num? ?? 0;
    final userAsync = ref.watch(currentUserProvider);
    final perfil = userAsync.valueOrNull?['perfil'] as String? ?? '';

    final canIniciar = status == 'confirmada' &&
        ['operacional', 'gestor', 'proprietario'].contains(perfil);
    final canConcluir = status == 'em_producao' &&
        ['operacional', 'gestor', 'proprietario'].contains(perfil);
    final canConfirmar = status == 'rascunho' &&
        ['gestor', 'proprietario'].contains(perfil);
    final canCancelar = ['rascunho', 'confirmada'].contains(status) &&
        ['gestor', 'proprietario'].contains(perfil);

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE5E7EB)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(numero,
                        style: const TextStyle(
                            fontWeight: FontWeight.w700, fontSize: 15)),
                    const SizedBox(height: 2),
                    Text(nomeForm,
                        style: const TextStyle(
                            fontSize: 13, color: Color(0xFF6B7280))),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: config.color.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  config.label,
                  style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: config.color),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '${fmtNum(qtd)} kg · ${fmtDate(widget.ordem['criadoEm'] as String? ?? widget.ordem['createdAt'] as String?)}',
            style: const TextStyle(fontSize: 12, color: Color(0xFF9CA3AF)),
          ),
          if (_loading) ...[
            const SizedBox(height: 10),
            const LinearProgressIndicator(),
          ] else if (canConfirmar || canIniciar || canConcluir || canCancelar) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              children: [
                if (canConfirmar)
                  _ActionBtn(
                      label: 'Confirmar',
                      color: const Color(0xFF1D4ED8),
                      onTap: () => _action('confirmar')),
                if (canIniciar)
                  _ActionBtn(
                      label: 'Iniciar',
                      color: const Color(0xFFD97706),
                      onTap: () => _action('iniciar')),
                if (canConcluir)
                  _ActionBtn(
                      label: 'Concluir',
                      color: const Color(0xFF16A34A),
                      onTap: _concluirDialog),
                if (canCancelar)
                  _ActionBtn(
                      label: 'Cancelar',
                      color: const Color(0xFFDC2626),
                      onTap: () => _action('cancelar')),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _ActionBtn extends StatelessWidget {
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _ActionBtn({
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: onTap,
      style: OutlinedButton.styleFrom(
        foregroundColor: color,
        side: BorderSide(color: color),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        minimumSize: Size.zero,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        textStyle:
            const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
      ),
      child: Text(label),
    );
  }
}
