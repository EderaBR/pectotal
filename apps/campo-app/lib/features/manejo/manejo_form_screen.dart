import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/api/agro_dio.dart';
import '../../shared/utils/formatters.dart';
import 'manejo_labels.dart';

// Providers for form dependencies
final _lotesSelectProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/lotes', queryParameters: {'limit': 200, 'status': 'ativo'});
  final data = res.data;
  final items = data is List ? data : (data['docs'] ?? data['lotes'] ?? []);
  return List<Map<String, dynamic>>.from(items as List);
});

final _insumosSelectProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final dio = ref.watch(agroDioProvider);
  final res = await dio.get('/estoque-agro', queryParameters: {'limit': 200});
  final data = res.data;
  final items = data is List ? data : (data['docs'] ?? data['itens'] ?? []);
  return List<Map<String, dynamic>>.from(items as List);
});

class ManejoFormScreen extends ConsumerStatefulWidget {
  const ManejoFormScreen({super.key});

  @override
  ConsumerState<ManejoFormScreen> createState() => _ManejoFormScreenState();
}

class _ManejoFormScreenState extends ConsumerState<ManejoFormScreen> {
  final _formKey = GlobalKey<FormState>();

  String _tipoManejo = 'vacinacao';
  String? _loteId;
  final _dataCtrl = TextEditingController();
  final _responsavelCtrl = TextEditingController();
  final _obsCtrl = TextEditingController();

  // Pesagem fields
  final _pesoMedioCtrl = TextEditingController();

  // Insumos
  final List<Map<String, dynamic>> _insumos = [];

  // Venda/Entrada
  final _qtdAnimaisCtrl = TextEditingController();
  final _pesoTotalCtrl = TextEditingController();

  bool _submitting = false;

  @override
  void dispose() {
    _dataCtrl.dispose();
    _responsavelCtrl.dispose();
    _obsCtrl.dispose();
    _pesoMedioCtrl.dispose();
    _qtdAnimaisCtrl.dispose();
    _pesoTotalCtrl.dispose();
    super.dispose();
  }

  bool get _showPesagem => _tipoManejo == 'pesagem' || _tipoManejo == 'avaliacao_corporal';
  bool get _showVendaEntrada =>
      _tipoManejo == 'saida_venda' || _tipoManejo == 'entrada_animais';

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_loteId == null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Selecione um lote')));
      return;
    }

    setState(() => _submitting = true);
    try {
      final body = <String, dynamic>{
        'tipoManejo': _tipoManejo,
        'loteId': _loteId,
        if (_dataCtrl.text.isNotEmpty) 'data': _dataCtrl.text,
        if (_responsavelCtrl.text.isNotEmpty) 'responsavel': _responsavelCtrl.text,
        if (_obsCtrl.text.isNotEmpty) 'observacao': _obsCtrl.text,
        if (_insumos.isNotEmpty) 'insumosUsados': _insumos,
      };

      if (_showPesagem && _pesoMedioCtrl.text.isNotEmpty) {
        final peso = double.tryParse(_pesoMedioCtrl.text.replaceAll(',', '.'));
        if (peso != null) body['dadosPesagem'] = {'pesoMedioKg': peso};
      }

      if (_showVendaEntrada) {
        final qtd = int.tryParse(_qtdAnimaisCtrl.text);
        final pesoTotal = double.tryParse(_pesoTotalCtrl.text.replaceAll(',', '.'));
        if (qtd != null || pesoTotal != null) {
          final key = _tipoManejo == 'saida_venda' ? 'dadosVenda' : 'dadosEntrada';
          body[key] = {
            if (qtd != null) 'quantidadeAnimais': qtd,
            if (pesoTotal != null) 'pesoTotalKg': pesoTotal,
            // Omit valorTotal, valorPorArroba
          };
        }
      }

      final dio = ref.read(agroDioProvider);
      await dio.post('/manejo-agro', data: body);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Manejo registrado com sucesso!')),
        );
        context.pop();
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

  void _addInsumo(Map<String, dynamic> item, double qtd) {
    setState(() {
      _insumos.add({
        'estoqueItemId': item['_id'],
        'nome': item['nome'],
        'quantidade': qtd,
        'unidade': item['unidade'],
      });
    });
  }

  void _removeInsumo(int index) {
    setState(() => _insumos.removeAt(index));
  }

  Future<void> _showAddInsumoSheet() async {
    final insumosAsync = ref.read(_insumosSelectProvider);
    final insumos = insumosAsync.valueOrNull ?? [];
    if (insumos.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sem itens no estoque')));
      return;
    }

    Map<String, dynamic>? selected;
    final qtdCtrl = TextEditingController();

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: EdgeInsets.fromLTRB(
              16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Adicionar Insumo',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              DropdownButtonFormField<Map<String, dynamic>>(
                value: selected,
                decoration: const InputDecoration(
                    labelText: 'Item', border: OutlineInputBorder()),
                items: insumos
                    .map((i) => DropdownMenuItem(
                          value: i,
                          child: Text(
                            '${i['nome']} (disp: ${fmtNum(((i['quantidadeAtual'] as num? ?? 0) - (i['quantidadeReservada'] as num? ?? 0)))} ${i['unidade'] ?? ''})',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ))
                    .toList(),
                onChanged: (v) => setModal(() => selected = v),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: qtdCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(
                  labelText: selected != null
                      ? 'Quantidade (${selected!['unidade']})'
                      : 'Quantidade',
                  border: const OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () {
                    if (selected == null) return;
                    final qtd = double.tryParse(
                        qtdCtrl.text.replaceAll(',', '.'));
                    if (qtd == null || qtd <= 0) return;
                    _addInsumo(selected!, qtd);
                    Navigator.pop(ctx);
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF2D5016),
                    foregroundColor: Colors.white,
                  ),
                  child: const Text('Adicionar'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lotesAsync = ref.watch(_lotesSelectProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Registrar Manejo'),
      ),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Tipo Manejo
            _SectionLabel('Tipo de Manejo'),
            const SizedBox(height: 6),
            DropdownButtonFormField<String>(
              value: _tipoManejo,
              decoration: _inputDeco('Tipo'),
              items: ManejoLabels.all
                  .map((k) => DropdownMenuItem(
                        value: k,
                        child: Text(ManejoLabels.label(k)),
                      ))
                  .toList(),
              onChanged: (v) => setState(() => _tipoManejo = v!),
            ),
            const SizedBox(height: 12),

            // Lote
            _SectionLabel('Lote'),
            const SizedBox(height: 6),
            lotesAsync.when(
              loading: () => const LinearProgressIndicator(),
              error: (_, __) => const Text('Erro ao carregar lotes'),
              data: (lotes) => DropdownButtonFormField<String>(
                value: _loteId,
                decoration: _inputDeco('Lote'),
                items: lotes
                    .map((l) => DropdownMenuItem(
                          value: l['_id'] as String,
                          child: Text(l['nome'] as String? ?? '—'),
                        ))
                    .toList(),
                onChanged: (v) => setState(() => _loteId = v),
                validator: (v) => v == null ? 'Selecione o lote' : null,
              ),
            ),
            const SizedBox(height: 12),

            // Data e Responsável
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _SectionLabel('Data (opcional)'),
                      const SizedBox(height: 6),
                      TextFormField(
                        controller: _dataCtrl,
                        decoration: _inputDeco('AAAA-MM-DD'),
                        keyboardType: TextInputType.datetime,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _SectionLabel('Responsável'),
                      const SizedBox(height: 6),
                      TextFormField(
                        controller: _responsavelCtrl,
                        decoration: _inputDeco('Nome'),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),

            // Campos condicionais: Pesagem
            if (_showPesagem) ...[
              _SectionLabel('Pesagem'),
              const SizedBox(height: 6),
              TextFormField(
                controller: _pesoMedioCtrl,
                decoration: _inputDeco('Peso médio (kg)'),
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
              ),
              const SizedBox(height: 12),
            ],

            // Campos condicionais: Venda / Entrada
            if (_showVendaEntrada) ...[
              _SectionLabel(_tipoManejo == 'saida_venda' ? 'Dados da Venda' : 'Dados da Entrada'),
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _qtdAnimaisCtrl,
                      decoration: _inputDeco('Qtd animais'),
                      keyboardType: TextInputType.number,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextFormField(
                      controller: _pesoTotalCtrl,
                      decoration: _inputDeco('Peso total (kg)'),
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
            ],

            // Insumos
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _SectionLabel('Insumos usados'),
                TextButton.icon(
                  onPressed: _showAddInsumoSheet,
                  icon: const Icon(Icons.add, size: 16),
                  label: const Text('Adicionar'),
                  style: TextButton.styleFrom(
                    foregroundColor: const Color(0xFF2D5016),
                    visualDensity: VisualDensity.compact,
                  ),
                ),
              ],
            ),
            if (_insumos.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 8),
                child: Text('Nenhum insumo adicionado',
                    style: TextStyle(
                        fontSize: 13, color: Color(0xFF9CA3AF))),
              )
            else
              ...List.generate(
                _insumos.length,
                (i) => _InsumoItem(
                  insumo: _insumos[i],
                  onRemove: () => _removeInsumo(i),
                ),
              ),
            const SizedBox(height: 12),

            // Observação
            _SectionLabel('Observação'),
            const SizedBox(height: 6),
            TextFormField(
              controller: _obsCtrl,
              decoration: _inputDeco('Observações sobre o manejo...'),
              maxLines: 3,
            ),
            const SizedBox(height: 24),

            // Submit
            SizedBox(
              height: 48,
              child: ElevatedButton(
                onPressed: _submitting ? null : _submit,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF2D5016),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10)),
                  elevation: 0,
                ),
                child: _submitting
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                            strokeWidth: 2, color: Colors.white))
                    : const Text('Registrar Manejo',
                        style: TextStyle(
                            fontSize: 15, fontWeight: FontWeight.w600)),
              ),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  InputDecoration _inputDeco(String hint) => InputDecoration(
        hintText: hint,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: Color(0xFFE5E7EB)),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: Color(0xFF2D5016), width: 1.5),
        ),
        filled: true,
        fillColor: Colors.white,
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
      );
}

class _SectionLabel extends StatelessWidget {
  final String text;
  const _SectionLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Text(text,
        style: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: Color(0xFF374151)));
  }
}

class _InsumoItem extends StatelessWidget {
  final Map<String, dynamic> insumo;
  final VoidCallback onRemove;
  const _InsumoItem({required this.insumo, required this.onRemove});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0xFFEFF6FF),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: const Color(0xFFBFDBFE)),
      ),
      child: Row(
        children: [
          const Icon(Icons.inventory_2_outlined,
              size: 16, color: Color(0xFF1D4ED8)),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              insumo['nome'] as String? ?? '—',
              style: const TextStyle(fontSize: 13),
            ),
          ),
          Text(
            '${fmtNum(insumo['quantidade'] as num?)} ${insumo['unidade'] ?? ''}',
            style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: Color(0xFF1D4ED8)),
          ),
          IconButton(
            icon: const Icon(Icons.close, size: 16, color: Color(0xFFDC2626)),
            onPressed: onRemove,
            visualDensity: VisualDensity.compact,
            padding: EdgeInsets.zero,
          ),
        ],
      ),
    );
  }
}
