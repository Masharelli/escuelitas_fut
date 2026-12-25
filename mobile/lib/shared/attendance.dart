enum AttendanceMark {
  present('Presente'),
  absent('Ausente'),
  late('Retardo'),
  excused('Justificado');

  const AttendanceMark(this.label);
  final String label;

  static AttendanceMark? tryParse(Object? value) {
    for (final mark in values) {
      if (mark.name == value) return mark;
    }
    return null;
  }
}
