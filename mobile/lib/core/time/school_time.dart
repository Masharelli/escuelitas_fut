/// Representa una fecha y hora civil de la escuela (`America/Mexico_City`)
/// tal como viaja en `startsAtLocal` (sin sufijo `Z`). Nunca se convierte a la
/// zona horaria local del dispositivo para que un partido a las 18:00 siga
/// mostrándose a las 18:00 aunque el teléfono viaje.
class SchoolLocalDateTime implements Comparable<SchoolLocalDateTime> {
  const SchoolLocalDateTime({
    required this.year,
    required this.month,
    required this.day,
    required this.hour,
    required this.minute,
    required this.second,
  });

  final int year;
  final int month;
  final int day;
  final int hour;
  final int minute;
  final int second;

  static final RegExp _isoLocalPattern = RegExp(
    r'^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$',
  );

  static const List<String> _weekdaysShort = <String>[
    'lun',
    'mar',
    'mié',
    'jue',
    'vie',
    'sáb',
    'dom',
  ];

  static const List<String> _monthsShort = <String>[
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];

  factory SchoolLocalDateTime.parse(String raw) {
    final match = _isoLocalPattern.firstMatch(raw);
    if (match == null) {
      throw FormatException('Formato startsAtLocal inválido: $raw');
    }
    final year = int.parse(match.group(1)!);
    final month = int.parse(match.group(2)!);
    final day = int.parse(match.group(3)!);
    final hour = int.parse(match.group(4)!);
    final minute = int.parse(match.group(5)!);
    final second = int.parse(match.group(6)!);

    if (month < 1 || month > 12 || day < 1 || day > 31) {
      throw FormatException('Fecha fuera de rango en startsAtLocal');
    }
    return SchoolLocalDateTime(
      year: year,
      month: month,
      day: day,
      hour: hour,
      minute: minute,
      second: second,
    );
  }

  /// Día de la semana (1 = lunes .. 7 = domingo) independiente de la zona del teléfono.
  int get weekday => DateTime.utc(year, month, day).weekday;

  String get weekdayShort => _weekdaysShort[weekday - 1];

  String get monthShort => _monthsShort[month - 1];

  String get dayNumber => day.toString();

  String get timeLabel =>
      '${hour.toString().padLeft(2, '0')}:${minute.toString().padLeft(2, '0')}';

  String get dateKey =>
      '${year.toString().padLeft(4, '0')}-${month.toString().padLeft(2, '0')}-${day.toString().padLeft(2, '0')}';

  String get fullSummaryLabel => '$weekdayShort $day $monthShort · $timeLabel';

  @override
  int compareTo(SchoolLocalDateTime other) {
    return year.compareTo(other.year) != 0
        ? year.compareTo(other.year)
        : month.compareTo(other.month) != 0
        ? month.compareTo(other.month)
        : day.compareTo(other.day) != 0
        ? day.compareTo(other.day)
        : hour.compareTo(other.hour) != 0
        ? hour.compareTo(other.hour)
        : minute.compareTo(other.minute) != 0
        ? minute.compareTo(other.minute)
        : second.compareTo(other.second);
  }
}

/// Ventana `[from, until)` de fechas escolares `YYYY-MM-DD` (1 a 31 días).
class SchoolDateWindow {
  const SchoolDateWindow({
    required this.fromUtcDate,
    required this.untilUtcDate,
  });

  final DateTime fromUtcDate;
  final DateTime untilUtcDate;

  factory SchoolDateWindow.aroundNow({DateTime? nowUtc, int days = 21}) {
    final anchor = (nowUtc ?? DateTime.now().toUtc()).subtract(
      const Duration(hours: 6),
    );
    final start = DateTime.utc(anchor.year, anchor.month, anchor.day - 2);
    final clampedDays = days.clamp(1, 31);
    final end = DateTime.utc(start.year, start.month, start.day + clampedDays);
    return SchoolDateWindow(fromUtcDate: start, untilUtcDate: end);
  }

  int get spanDays => untilUtcDate.difference(fromUtcDate).inDays;

  String get fromYmd => _formatYmd(fromUtcDate);
  String get untilYmd => _formatYmd(untilUtcDate);

  String get humanLabel {
    final inclusiveEnd = DateTime.utc(
      untilUtcDate.year,
      untilUtcDate.month,
      untilUtcDate.day - 1,
    );
    const months = <String>[
      'ene',
      'feb',
      'mar',
      'abr',
      'may',
      'jun',
      'jul',
      'ago',
      'sep',
      'oct',
      'nov',
      'dic',
    ];
    final m1 = months[fromUtcDate.month - 1];
    final m2 = months[inclusiveEnd.month - 1];
    if (fromUtcDate.year == inclusiveEnd.year &&
        fromUtcDate.month == inclusiveEnd.month) {
      return '${fromUtcDate.day} – ${inclusiveEnd.day} $m2 ${inclusiveEnd.year}';
    }
    return '${fromUtcDate.day} $m1 – ${inclusiveEnd.day} $m2 ${inclusiveEnd.year}';
  }

  SchoolDateWindow shiftDays(int deltaDays) {
    return SchoolDateWindow(
      fromUtcDate: DateTime.utc(
        fromUtcDate.year,
        fromUtcDate.month,
        fromUtcDate.day + deltaDays,
      ),
      untilUtcDate: DateTime.utc(
        untilUtcDate.year,
        untilUtcDate.month,
        untilUtcDate.day + deltaDays,
      ),
    );
  }

  static String _formatYmd(DateTime d) {
    return '${d.year.toString().padLeft(4, '0')}-'
        '${d.month.toString().padLeft(2, '0')}-'
        '${d.day.toString().padLeft(2, '0')}';
  }
}
