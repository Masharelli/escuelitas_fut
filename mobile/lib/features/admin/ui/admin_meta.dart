import '../../../shared/widgets/panel.dart';
import '../data/admin_repository.dart';

/// Fecha que el servidor escribe dentro del subtítulo de un evento.
typedef EventDate = ({String weekday, String day, String month, String time});

typedef StatusLabel = ({String label, TagTone tone});

/// Partes de un subtítulo `Equipo · sáb 9 de ene, 06:00 p.m. · 3–1`.
///
/// ponytail: interpreta el texto que ya envía la API. Lo que no reconoce se
/// conserva como texto; si cambian los formatos, conviene enviar campos propios.
class AdminMeta {
  AdminMeta._(this.text, this.statuses, this.date, this.score);

  factory AdminMeta.parse(String? raw) {
    final text = <String>[];
    final statuses = <StatusLabel>[];
    EventDate? date;
    String? score;
    for (final part in (raw ?? '').split(' · ')) {
      final segment = part.trim();
      if (segment.isEmpty) continue;
      final status = _statusPattern.firstMatch(segment);
      final tone = _tones[status?.group(1)];
      if (tone != null) {
        final label = status!.group(1)!;
        statuses.add((label: label, tone: tone));
        if (status.group(2) case final String note) {
          text.add(
            label == 'Vencido' ? note.replaceFirst('vence', 'venció') : note,
          );
        }
      } else if (date == null && _datePattern.hasMatch(segment)) {
        final match = _datePattern.firstMatch(segment)!;
        date = (
          weekday: match.group(1)!,
          day: match.group(2)!,
          month: match.group(3)!,
          time: _clock(match),
        );
      } else if (score == null && _scorePattern.hasMatch(segment)) {
        score = segment.replaceAll(RegExp(r'\s*–\s*'), ' – ');
      } else {
        text.add(segment);
      }
    }
    return AdminMeta._(text, statuses, date, score);
  }

  final List<String> text;
  final List<StatusLabel> statuses;
  final EventDate? date;
  final String? score;
}

final _statusPattern = RegExp(r'^([^()]+?)(?: \((.+)\))?$');
final _scorePattern = RegExp(r'^\d+\s*–\s*\d+$');
final _datePattern = RegExp(
  r'^(\p{L}+)\.?,?\s(\d{1,2})\s(?:de\s)?(\p{L}+)\.?,?\s(\d{1,2}):(\d{2})(?:\s?([ap])\.?\s?m\.?)?$',
  unicode: true,
);

/// Reloj de 24 horas, como en el portal de familias.
String _clock(RegExpMatch match) {
  var hour = int.parse(match.group(4)!);
  if (match.group(6) != null) {
    hour = hour % 12 + (match.group(6) == 'p' ? 12 : 0);
  }
  return '${hour.toString().padLeft(2, '0')}:${match.group(5)}';
}

const _tones = <String, TagTone>{
  'Vencido': TagTone.danger,
  'Fallido': TagTone.danger,
  'Fallida': TagTone.danger,
  'Rechazada': TagTone.danger,
  'Pendiente': TagTone.warning,
  'Sin leer': TagTone.warning,
  'Configuración pendiente': TagTone.warning,
  'Pendiente de activación': TagTone.warning,
  'Periodo de prueba': TagTone.warning,
  'Pagado': TagTone.positive,
  'Asistirá': TagTone.positive,
  'Aceptada': TagTone.positive,
  'Activa': TagTone.positive,
  'En curso': TagTone.positive,
  'Stripe conectado': TagTone.positive,
  'No asistirá': TagTone.neutral,
  'Cancelado': TagTone.neutral,
  'Reembolsado': TagTone.neutral,
  'Inactivo': TagTone.neutral,
  'Inactiva': TagTone.neutral,
  'Archivada': TagTone.neutral,
  'Revocada': TagTone.neutral,
  'Vencida': TagTone.neutral,
  'Programado': TagTone.neutral,
  'Jugado': TagTone.neutral,
  'Próxima': TagTone.neutral,
  'Terminada': TagTone.neutral,
};

/// Título del grupo al que pertenece una fila; `null` si va suelta al inicio.
String? adminGroup(String section, AdminRow row) => switch (section) {
  'equipos' => row.destination == 'equipo' ? 'Equipos' : 'Categorías',
  'equipo' => row.destination == 'alumno' ? 'Plantel' : 'Entrenadores',
  'alumno' when row.id == 'ficha' => null,
  'alumno' when row.amount != null => 'Cargos recientes',
  'alumno' when row.actions.contains('unassignDiscount') => 'Becas',
  'alumno' => 'Invitaciones de tutores',
  'sesion' => 'Plantel',
  'partido' => row.destination == 'live' ? null : 'Plantel',
  'torneo' when row.image != null => null,
  'torneo' => row.destination == 'partido' ? 'Partidos' : 'Posiciones',
  'finanzas' => row.destination != null ? 'Consultar' : 'Por categoría',
  'cuenta' => 'Movimientos',
  'cuotas' => row.id == 'stripe' ? null : 'Planes',
  'becas' =>
    row.values.containsKey('studentId') ? 'Alumnos con beca' : 'Catálogo',
  'usuarios' =>
    row.actions.contains('revokeUserInvitation')
        ? 'Invitaciones'
        : 'Equipo de trabajo',
  'temporada' when row.destination == 'partido-liga' => 'Calendario',
  'temporada' when row.actions.contains('unregisterTeam') =>
    'Equipos inscritos',
  'mas' || 'inicio' => _moduleGroups[row.id] ?? 'Escuela',
  _ => null,
};

const _moduleGroups = {
  'alumnos': 'Deportivo',
  'equipos': 'Deportivo',
  'calendario': 'Deportivo',
  'sesiones': 'Deportivo',
  'partidos': 'Deportivo',
  'torneos': 'Deportivo',
  'equipos-liga': 'Deportivo',
  'temporadas': 'Deportivo',
  'pagos': 'Cobros y gastos',
  'gastos': 'Cobros y gastos',
  'cuotas': 'Cobros y gastos',
  'becas': 'Cobros y gastos',
  'finanzas': 'Cobros y gastos',
};

/// Acciones que borran o revierten algo: van al menú, nunca como botón.
bool isDestructive(String action) => RegExp(
  '^(delete|remove|cancel|revoke|unassign|unregister|undo|clear)',
).hasMatch(action);

/// El servidor nombra la operación al guardar; aquí se nombra lo que se abre.
String adminActionLabel(String action, AdminForm form, {bool onRow = false}) =>
    switch (action) {
      'saveAttendance' => 'Pasar lista',
      'saveCallups' => 'Convocatoria',
      'saveResult' => 'Resultado y estadísticas',
      'updateSchool' => 'Editar perfil',
      'setPaymentSchedule' => 'Calendario de cobro',
      'createPlan' => onRow ? 'Editar plan' : 'Nuevo plan',
      'createDiscount' => onRow ? 'Editar beca' : 'Nueva beca',
      _ => form.label,
    };
