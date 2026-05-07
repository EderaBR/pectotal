class ManejoLabels {
  static const _labels = {
    'vacinacao': 'Vacinação',
    'vermifugacao': 'Vermifugação',
    'pesagem': 'Pesagem',
    'manejo_sanitario': 'Manejo Sanitário',
    'suplementacao': 'Suplementação',
    'troca_pasto': 'Troca de Pasto',
    'desmama': 'Desmama',
    'castração': 'Castração',
    'identificacao': 'Identificação',
    'cio_inseminacao': 'Cio / Inseminação',
    'parto': 'Parto',
    'entrada_animais': 'Entrada de Animais',
    'saida_venda': 'Saída / Venda',
    'morte': 'Morte',
    'tratamento_veterinario': 'Tratamento Veterinário',
    'ordenha': 'Ordenha',
    'classificacao': 'Classificação',
    'transferencia_lote': 'Transferência de Lote',
    'avaliacao_corporal': 'Avaliação Corporal',
    'outro': 'Outro',
  };

  static String label(String tipo) => _labels[tipo] ?? tipo;

  static List<String> get all => _labels.keys.toList();
}
