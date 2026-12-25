import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../core/time/school_time.dart';
import '../../../shared/attendance.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/panel.dart';
import '../../../shared/widgets/state_views.dart';
import '../data/coach_repository.dart';
import 'coach_shared.dart';

class CoachEventActionScreen extends StatelessWidget {
  const CoachEventActionScreen({
    super.key,
    required this.session,
    required this.repository,
    required this.schoolId,
    required this.kind,
    required this.eventId,
    required this.resource,
  });

  final SessionController session;
  final CoachRepository repository;
  final String schoolId;
  final CoachEventKind kind;
  final String eventId;
  final String resource;

  @override
  Widget build(BuildContext context) {
    final title = switch (resource) {
      'attendance' => 'Pase de lista',
      'callups' => 'Convocatoria',
      'result' => 'Resultado',
      _ => throw ArgumentError.value(resource),
    };
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: SafeArea(
        child: CoachLoad<Json>(
          session: session,
          load: () => repository.eventData(schoolId, kind, eventId, resource),
          builder:
              (context, data, reload) => _EventActionForm(
                session: session,
                resource: resource,
                data: data,
                reload: reload,
                save:
                    (body) => repository.saveEventData(
                      schoolId,
                      kind,
                      eventId,
                      resource,
                      body,
                    ),
              ),
        ),
      ),
    );
  }
}

class _EventActionForm extends StatefulWidget {
  const _EventActionForm({
    required this.session,
    required this.resource,
    required this.data,
    required this.reload,
    required this.save,
  });

  final SessionController session;
  final String resource;
  final Json data;
  final Future<void> Function() reload;
  final Future<void> Function(Json body) save;

  @override
  State<_EventActionForm> createState() => _EventActionFormState();
}

class _EventActionFormState extends State<_EventActionForm> {
  late final _players = coachRows(widget.data, 'players').map(Json.of).toList();
  late final Set<String> _called =
      _players
          .where((p) => p['rsvp'] != null)
          .map((p) => p['studentId'] as String)
          .toSet();
  late final Json _score = {
    'ourScore': widget.data['ourScore'],
    'opponentScore': widget.data['opponentScore'],
  };

  Future<bool> _save() async {
    switch (widget.resource) {
      case 'attendance':
        await widget.save({
          'version': widget.data['version'],
          'players': [
            for (final p in _players)
              {
                'studentId': p['studentId'],
                'status': p['status'],
                'note': p['note'],
              },
          ],
        });
      case 'callups':
        await widget.save({'studentIds': _called.toList()});
      case 'result':
        await widget.save({
          ..._score,
          'players': [
            for (final p in _players)
              {
                'studentId': p['studentId'],
                for (final key in _statLabels.keys) key: p[key],
              },
          ],
        });
    }
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final resource = widget.resource;
    return CoachForm(
      session: widget.session,
      label: switch (resource) {
        'attendance' => 'Guardar pase de lista',
        'callups' => 'Guardar convocatoria',
        _ => 'Guardar resultado',
      },
      save: _save,
      onConflict: widget.reload,
      onMissing: () => context.pop(true),
      enabled: resource != 'attendance' || _players.isNotEmpty,
      children: [
        if (resource == 'attendance' && _players.isNotEmpty)
          _AttendanceSummary(players: _players),
        if (_players.isEmpty && resource != 'result')
          const EmptyStateView(
            icon: Icons.groups_outlined,
            title: 'Plantel vacío',
            description: 'Este equipo todavía no tiene alumnos activos.',
          ),
        if (resource == 'result')
          Panel(
            child: Column(
              children: [
                _scoreField(
                  _score,
                  'ourScore',
                  'Goles de tu equipo',
                  required: true,
                ),
                const SizedBox(height: 12),
                _scoreField(
                  _score,
                  'opponentScore',
                  'Goles del rival',
                  required: true,
                ),
              ],
            ),
          ),
        for (final p in _players)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Panel(
              child: switch (resource) {
                'attendance' => _attendancePlayer(p),
                'callups' => _callupPlayer(p),
                _ => ExpansionTile(
                  title: Text(p['displayName'] as String),
                  childrenPadding: const EdgeInsets.all(8),
                  children: [
                    for (final entry in _statLabels.entries)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: _scoreField(p, entry.key, entry.value),
                      ),
                  ],
                ),
              },
            ),
          ),
      ],
    );
  }

  Widget _attendancePlayer(Json p) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text(
        p['displayName'] as String,
        style: const TextStyle(fontWeight: FontWeight.w700),
      ),
      const SizedBox(height: 8),
      DropdownButtonFormField<AttendanceMark>(
        key: Key('attendance-${p['studentId']}'),
        value: AttendanceMark.values.byName(p['status'] as String),
        isExpanded: true,
        decoration: const InputDecoration(labelText: 'Asistencia'),
        items: [
          for (final mark in AttendanceMark.values)
            DropdownMenuItem(value: mark, child: Text(mark.label)),
        ],
        onChanged: (mark) {
          if (mark != null) setState(() => p['status'] = mark.name);
        },
      ),
      const SizedBox(height: 8),
      TextFormField(
        initialValue: p['note'] as String?,
        decoration: const InputDecoration(labelText: 'Nota interna (opcional)'),
        onChanged:
            (value) => p['note'] = value.trim().isEmpty ? null : value.trim(),
      ),
    ],
  );

  Widget _callupPlayer(Json p) {
    final id = p['studentId'] as String;
    final status = switch (p['rsvp']) {
      'yes' => 'Asistirá',
      'no' => 'No asistirá',
      'pending' => 'Sin respuesta',
      _ => 'Sin convocatoria',
    };
    return CheckboxListTile(
      contentPadding: EdgeInsets.zero,
      value: _called.contains(id),
      title: Text(p['displayName'] as String),
      subtitle: Text(status),
      onChanged:
          (checked) => setState(() {
            if (checked == true) {
              _called.add(id);
            } else {
              _called.remove(id);
            }
          }),
    );
  }
}

const _statLabels = {
  'goals': 'Goles',
  'assists': 'Asistencias',
  'yellowCards': 'Tarjetas amarillas',
  'redCards': 'Tarjetas rojas',
  'minutesPlayed': 'Minutos jugados',
};

Widget _scoreField(
  Json data,
  String key,
  String label, {
  bool required = false,
}) => TextFormField(
  initialValue: data[key]?.toString(),
  decoration: InputDecoration(labelText: label),
  keyboardType: TextInputType.number,
  inputFormatters: [
    FilteringTextInputFormatter.digitsOnly,
    LengthLimitingTextInputFormatter(9),
  ],
  onChanged: (text) => data[key] = int.tryParse(text) ?? (required ? null : 0),
  validator:
      (text) =>
          required && int.tryParse(text ?? '') == null
              ? 'Escribe el marcador'
              : null,
);

class _AttendanceSummary extends StatelessWidget {
  const _AttendanceSummary({required this.players});
  final List<Json> players;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: EscuelitasColors.pitchDeep,
      borderRadius: BorderRadius.circular(18),
      border: Border.all(color: EscuelitasColors.pitch),
    ),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        spacing: 12,
        runSpacing: 12,
        children: [
          for (final mark in AttendanceMark.values)
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  '${players.where((p) => p['status'] == mark.name).length}',
                  style: EscuelitasTheme.display(
                    color: Colors.white,
                    tabularFigures: true,
                  ),
                ),
                Text(mark.label, style: const TextStyle(color: Colors.white)),
              ],
            ),
        ],
      ),
    ),
  );
}

class CoachEventEditor extends StatefulWidget {
  const CoachEventEditor({
    super.key,
    required this.session,
    required this.kind,
    required this.startsAtLocal,
    required this.onSave,
    this.event,
  });

  final SessionController session;
  final CoachEventKind kind;
  final String startsAtLocal;
  final Json? event;
  final Future<void> Function(Json body) onSave;

  @override
  State<CoachEventEditor> createState() => _CoachEventEditorState();
}

class _CoachEventEditorState extends State<CoachEventEditor> {
  late final Json _fields = Json.of(widget.event ?? {});
  late DateTime _day;
  late TimeOfDay _time;

  @override
  void initState() {
    super.initState();
    final at = SchoolLocalDateTime.parse(widget.startsAtLocal);
    _day = DateTime(at.year, at.month, at.day);
    _time = TimeOfDay(hour: at.hour, minute: at.minute);
    _fields['isHome'] ??= true;
    _fields['kind'] ??= 'training';
  }

  String _two(int n) => n.toString().padLeft(2, '0');
  String get _date => '${_day.year}-${_two(_day.month)}-${_two(_day.day)}';

  Future<bool> _save() async {
    final isMatch = widget.kind == CoachEventKind.match;
    final startsAt = '${_date}T${_two(_time.hour)}:${_two(_time.minute)}:00';
    await widget.onSave({
      'startsAtLocal': startsAt,
      'location': _fields['location'],
      if (isMatch) ...{
        'opponentName': _fields['opponentName'],
        'isHome': _fields['isHome'],
        'mapUrl': _fields['mapUrl'],
        'requiredUniform': _fields['requiredUniform'],
      } else ...{
        'kind': _fields['kind'],
        'title': _fields['title'] ?? '',
      },
    });
    return true;
  }

  Widget _field(
    String key,
    String label,
    int max, {
    bool required = false,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: TextFormField(
      initialValue: _fields[key] as String?,
      maxLength: max,
      decoration: InputDecoration(labelText: label, counterText: ''),
      onChanged:
          (value) => _fields[key] = value.trim().isEmpty ? null : value.trim(),
      validator: (value) {
        final text = value?.trim() ?? '';
        if (required && text.isEmpty) return 'Escribe $label';
        if (key == 'mapUrl' &&
            text.isNotEmpty &&
            !(Uri.tryParse(text)?.hasScheme == true &&
                (text.startsWith('https://') || text.startsWith('http://')))) {
          return 'Usa un enlace http o https.';
        }
        return null;
      },
    ),
  );

  @override
  Widget build(BuildContext context) {
    final kind = widget.kind;
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.event == null
              ? 'Programar ${kind.singular}'
              : 'Editar ${kind.singular}',
        ),
      ),
      body: SafeArea(
        child: CoachForm(
          session: widget.session,
          label: 'Guardar ${kind.singular}',
          save: _save,
          children: [
            if (kind == CoachEventKind.match) ...[
              _field('opponentName', 'Rival', 120, required: true),
              SwitchListTile(
                title: const Text('Jugamos de local'),
                value: _fields['isHome'] as bool,
                onChanged: (value) => setState(() => _fields['isHome'] = value),
              ),
            ] else ...[
              DropdownButtonFormField<String>(
                value: _fields['kind'] as String,
                decoration: const InputDecoration(labelText: 'Tipo de sesión'),
                items: const [
                  DropdownMenuItem(
                    value: 'training',
                    child: Text('Entrenamiento'),
                  ),
                  DropdownMenuItem(value: 'event', child: Text('Evento')),
                ],
                onChanged: (value) => _fields['kind'] = value ?? 'training',
              ),
              const SizedBox(height: 12),
              _field('title', 'Título (opcional)', 120),
            ],
            ListTile(
              leading: const Icon(Icons.calendar_today_outlined),
              title: Text(formatDay(_date)),
              subtitle: const Text('Fecha escolar'),
              onTap: () async {
                final value = await showDatePicker(
                  context: context,
                  initialDate: _day,
                  firstDate: DateTime(2000),
                  lastDate: DateTime(2100),
                );
                if (mounted && value != null) setState(() => _day = value);
              },
            ),
            ListTile(
              leading: const Icon(Icons.schedule),
              title: Text('${_two(_time.hour)}:${_two(_time.minute)}'),
              subtitle: const Text('Hora de Ciudad de México'),
              onTap: () async {
                final value = await showTimePicker(
                  context: context,
                  initialTime: _time,
                );
                if (mounted && value != null) setState(() => _time = value);
              },
            ),
            _field('location', 'Cancha o sede', 200),
            if (kind == CoachEventKind.match) ...[
              _field('mapUrl', 'Enlace al mapa', 500),
              _field('requiredUniform', 'Uniforme', 120),
            ],
          ],
        ),
      ),
    );
  }
}
