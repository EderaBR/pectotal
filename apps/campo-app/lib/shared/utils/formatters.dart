import 'package:intl/intl.dart';

final _dateFmt = DateFormat('dd/MM/yyyy', 'pt_BR');
final _dateTimeFmt = DateFormat('dd/MM/yyyy HH:mm', 'pt_BR');
final _numFmt = NumberFormat('#,##0.##', 'pt_BR');

String fmtDate(String? iso) {
  if (iso == null || iso.isEmpty) return '—';
  try {
    return _dateFmt.format(DateTime.parse(iso).toLocal());
  } catch (_) {
    return iso;
  }
}

String fmtDateTime(String? iso) {
  if (iso == null || iso.isEmpty) return '—';
  try {
    return _dateTimeFmt.format(DateTime.parse(iso).toLocal());
  } catch (_) {
    return iso;
  }
}

String fmtNum(num? v, {String suffix = ''}) {
  if (v == null) return '—';
  return '${_numFmt.format(v)}$suffix';
}

String fmtKg(num? v) => fmtNum(v, suffix: ' kg');
String fmtArroba(num? v) => fmtNum(v, suffix: ' @');
