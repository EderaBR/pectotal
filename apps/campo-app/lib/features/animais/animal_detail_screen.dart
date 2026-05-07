import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/agro_dio.dart';
import '../../core/auth/auth_provider.dart';
import '../../shared/widgets/error_view.dart';
import '../../shared/utils/formatters.dart';

final _animalDetailProvider =
    FutureProvider.autoDispose.family<Map<String, dynamic>, String>((ref, id) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/animais-agro/$id');
  return Map<String, dynamic>.from(res.data as Map);
});

class AnimalDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const AnimalDetailScreen({super.key, required this.id});

  @override
  ConsumerState<AnimalDetailScreen> createState() => _AnimalDetailScreenState();
}

class _AnimalDetailScreenState extends ConsumerState<AnimalDetailScreen> {
  bool _showPesagemForm = false;
  final _pesoCtrl = TextEditingController();
  final _dataCtrl = TextEditingController();
  bool _submitting = false;

  @override
  void dispose() {
    _pesoCtrl.dispose();
    _dataCtrl.dispose();
    super.dispose();
  }

  Future<void> _addPesagem() async {
    final peso = double.tryParse(_pesoCtrl.text.replaceAll(',', '.'));
    if (peso == null || peso <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Informe um peso válido')),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      final dio = ref.read(agroDioProvider);
      await dio.post('/animais-agro/${widget.id}/pesagem', data: {
        'pesoKg': peso,
        'data': _dataCtrl.text.isNotEmpty ? _dataCtrl.text : null,
      });
      if (mounted) {
        setState(() {
          _showPesagemForm = false;
          _pesoCtrl.clear();
          _dataCtrl.clear();
        });
        ref.invalidate(_animalDetailProvider(widget.id));
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Pesagem registrada!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Erro: ${e.toString()}')),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(_animalDetailProvider(widget.id));
    final userAsync = ref.watch(currentUserProvider);
    final perfil = userAsync.valueOrNull?['perfil'] as String? ?? '';
    final canPesar = ['operacional', 'tecnico', 'gestor', 'proprietario'].contains(perfil);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Animal'),
        actions: [
          if (canPesar)
            IconButton(
              icon: const Icon(Icons.monitor_weight_outlined),
              tooltip: 'Adicionar pesagem',
              onPressed: () => setState(() => _showPesagemForm = !_showPesagemForm),
            ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(_animalDetailProvider(widget.id)),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          message: 'Erro ao carregar animal',
          onRetry: () => ref.invalidate(_animalDetailProvider(widget.id)),
        ),
        data: (animal) => _AnimalBody(
          animal: animal,
          showPesagemForm: _showPesagemForm,
          pesoCtrl: _pesoCtrl,
          dataCtrl: _dataCtrl,
          submitting: _submitting,
          onSubmitPesagem: _addPesagem,
          onCancelPesagem: () => setState(() => _showPesagemForm = false),
        ),
      ),
    );
  }
}

class _AnimalBody extends StatelessWidget {
  final Map<String, dynamic> animal;
  final bool showPesagemForm;
  final TextEditingController pesoCtrl;
  final TextEditingController dataCtrl;
  final bool submitting;
  final VoidCallback onSubmitPesagem;
  final VoidCallback onCancelPesagem;

  const _AnimalBody({
    required this.animal,
    required this.showPesagemForm,
    required this.pesoCtrl,
    required this.dataCtrl,
    required this.submitting,
    required this.onSubmitPesagem,
    required this.onCancelPesagem,
  });

  @override
  Widget build(BuildContext context) {
    final pesagens =
        (animal['pesagens'] as List?)?.cast<Map<String, dynamic>>() ?? [];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // Info card
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0xFFE5E7EB)),
          ),
          child: Column(
            children: [
              _Row('Brinco', animal['brinco'] as String? ?? '—'),
              _Row('Sexo', animal['sexo'] == 'M' ? 'Macho' : animal['sexo'] == 'F' ? 'Fêmea' : '—'),
              _Row('Raça', animal['raca'] as String? ?? '—'),
              _Row('Categoria', animal['categoria'] as String? ?? '—'),
              _Row('Peso entrada', fmtKg(animal['pesoEntradaKg'] as num?)),
              _Row('Status', animal['status'] as String? ?? '—'),
            ],
          ),
        ),

        if (showPesagemForm) ...[
          const SizedBox(height: 12),
          _PesagemForm(
            pesoCtrl: pesoCtrl,
            dataCtrl: dataCtrl,
            submitting: submitting,
            onSubmit: onSubmitPesagem,
            onCancel: onCancelPesagem,
          ),
        ],

        if (pesagens.isNotEmpty) ...[
          const SizedBox(height: 16),
          const Text(
            'PESAGENS',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: Color(0xFF6B7280),
              letterSpacing: 0.5,
            ),
          ),
          const SizedBox(height: 8),
          ...pesagens.reversed.take(20).map((p) => _PesagemItem(p: p)),
        ],
      ],
    );
  }
}

class _Row extends StatelessWidget {
  final String label;
  final String value;
  const _Row(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Expanded(
              flex: 2,
              child: Text(label,
                  style: const TextStyle(fontSize: 13, color: Color(0xFF6B7280)))),
          Expanded(
              flex: 3,
              child: Text(value,
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500))),
        ],
      ),
    );
  }
}

class _PesagemForm extends StatelessWidget {
  final TextEditingController pesoCtrl;
  final TextEditingController dataCtrl;
  final bool submitting;
  final VoidCallback onSubmit;
  final VoidCallback onCancel;

  const _PesagemForm({
    required this.pesoCtrl,
    required this.dataCtrl,
    required this.submitting,
    required this.onSubmit,
    required this.onCancel,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFFF0FDF4),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFBBF7D0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Nova pesagem',
              style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: pesoCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Peso (kg)',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  controller: dataCtrl,
                  keyboardType: TextInputType.datetime,
                  decoration: const InputDecoration(
                    labelText: 'Data (opcional)',
                    hintText: 'AAAA-MM-DD',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              TextButton(onPressed: onCancel, child: const Text('Cancelar')),
              const SizedBox(width: 8),
              ElevatedButton(
                onPressed: submitting ? null : onSubmit,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF2D5016),
                  foregroundColor: Colors.white,
                ),
                child: submitting
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                            strokeWidth: 2, color: Colors.white))
                    : const Text('Salvar'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _PesagemItem extends StatelessWidget {
  final Map<String, dynamic> p;
  const _PesagemItem({required this.p});

  @override
  Widget build(BuildContext context) {
    final gmd = p['gmdKg'] as num?;
    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: const Color(0xFFE5E7EB)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(fmtDate(p['data'] as String?),
                style: const TextStyle(fontSize: 12, color: Color(0xFF6B7280))),
          ),
          Text(fmtKg(p['pesoKg'] as num?),
              style: const TextStyle(
                  fontSize: 13, fontWeight: FontWeight.w600)),
          if (gmd != null) ...[
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                color: gmd >= 0
                    ? const Color(0xFFDCFCE7)
                    : const Color(0xFFFEF2F2),
                borderRadius: BorderRadius.circular(4),
              ),
              child: Text(
                '${gmd >= 0 ? '+' : ''}${fmtNum(gmd)} kg/d',
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w600,
                  color: gmd >= 0
                      ? const Color(0xFF166534)
                      : const Color(0xFFDC2626),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
