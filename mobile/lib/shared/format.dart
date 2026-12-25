import 'package:intl/intl.dart';

const List<String> _months = <String>[
  'ene', 'feb', 'mar', 'abr', 'may', 'jun', //
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

/// Centavos a importe. Fuera de MXN muestra el código para no confundir monedas.
String formatMoney(int cents, String currency) {
  final amount = NumberFormat.currency(
    locale: 'es_MX',
    symbol: r'$',
  ).format(cents / 100);
  return currency == 'MXN' ? amount : '$amount $currency';
}

/// `2026-06-05` a `5 jun 2026` y `2026-06` a `jun 2026`, sin pasar por la zona horaria del teléfono.
String formatDay(String ymd) {
  final parts = ymd.split('-').map(int.tryParse).toList();
  if (parts.length < 2 || parts.length > 3 || parts.contains(null)) return ymd;
  final month = '${_months[(parts[1]! - 1).clamp(0, 11)]} ${parts[0]}';
  return parts.length == 3 ? '${parts[2]} $month' : month;
}

String formatTimeAgo(DateTime instant, {DateTime? now}) {
  final elapsed = (now ?? DateTime.now()).difference(instant);
  if (elapsed.inMinutes < 1) return 'hace un momento';
  if (elapsed.inHours < 1) return 'hace ${elapsed.inMinutes} min';
  if (elapsed.inDays < 1) return 'hace ${elapsed.inHours} h';
  if (elapsed.inDays <= 7) {
    return 'hace ${elapsed.inDays} día${elapsed.inDays == 1 ? '' : 's'}';
  }
  final local = instant.toLocal();
  return '${local.day} ${_months[local.month - 1]}';
}

/// Token de un enlace `/invitacion/{token}` o pegado solo. `null` si no lo es.
String? parseInvitationToken(String input) {
  final text = input.trim();
  final fromLink = RegExp(
    r'/invitacion(?:-coach)?/([\w-]{8,200})(?:[/?#]|$)',
  ).firstMatch(text)?.group(1);
  if (fromLink != null) return fromLink;
  return RegExp(r'^[\w-]{8,200}$').hasMatch(text) ? text : null;
}

/// Ruta de la app equivalente al enlace web de un aviso, si existe.
String? appPathForLink(String? link) {
  final path = link == null ? null : Uri.tryParse(link)?.path;
  if (path == null) return null;
  if (path.startsWith('/padres/pagos')) return '/padres/pagos';
  if (path.startsWith('/padres/hijos')) return path;
  for (final agenda in <String>['agenda', 'partidos', 'entrenamientos']) {
    if (path.startsWith('/padres/$agenda')) return '/padres/agenda';
  }
  return null;
}
