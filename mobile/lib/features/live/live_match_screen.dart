import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

import '../../app/theme.dart';
import '../../core/network/api_client.dart';
import '../../core/network/api_error.dart';
import '../../shared/widgets/auth_form.dart';
import '../../shared/widgets/panel.dart';
import '../../shared/widgets/state_views.dart';
import '../admin/data/admin_repository.dart';

class LiveMatchScreen extends StatefulWidget {
  const LiveMatchScreen({super.key, required this.api, required this.matchId});

  final MobileApiClient api;
  final String matchId;

  @override
  State<LiveMatchScreen> createState() => _LiveMatchScreenState();
}

const _phases = {
  'kick_off': 'Inicio',
  'half_time': 'Medio tiempo',
  'second_half': 'Segundo tiempo',
  'full_time': 'Finalizar',
};
const _plays = {
  'goal': 'Gol propio',
  'goal_opponent': 'Gol rival',
  'yellow': 'Amarilla',
  'red': 'Roja',
};

class _LiveMatchScreenState extends State<LiveMatchScreen> {
  Json? _match;
  String? _error;
  bool _busy = false;
  String get _path => '/matches/${Uri.encodeComponent(widget.matchId)}/events';

  @override
  void initState() {
    super.initState();
    _fetch(() => widget.api.getJson(_path));
  }

  Future<void> _fetch(Future<Json> Function() request) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final match = await request();
      if (mounted) setState(() => _match = match);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        if (error is ApiException &&
            (error.isForbidden || error.isNotFound || error.isUnauthorized)) {
          _match = null;
        }
        _error =
            error is ApiException
                ? error.message
                : 'No pudimos actualizar el partido.';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _capture(String type) async {
    final roster =
        objects(_match?['roster']).map(AdminOption.fromJson).toList();
    final body = await showDialog<Json>(
      context: context,
      builder: (_) => _CaptureDialog(type: type, roster: roster),
    );
    if (!mounted || body == null) return;
    await _fetch(
      () => widget.api.postJson(
        _path,
        body: {...body, 'type': type, 'eventId': const Uuid().v4()},
        authenticated: true,
      ),
    );
  }

  Future<void> _remove(Json event) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder:
          (context) => AlertDialog(
            title: const Text('Eliminar evento'),
            content: Text(
              event['type'] == 'full_time'
                  ? 'El partido volverá a quedar abierto para capturas.'
                  : 'Se recalculará el marcador si este evento cuenta para el resultado.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Volver'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Eliminar'),
              ),
            ],
          ),
    );
    if (!mounted || confirmed != true) return;
    final id = Uri.encodeComponent(event['id'] as String);
    await _fetch(() => widget.api.deleteJson('$_path/$id', body: const {}));
  }

  @override
  Widget build(BuildContext context) {
    final match = _match;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Captura en vivo'),
        actions: [
          IconButton(
            tooltip: 'Actualizar partido',
            onPressed:
                _busy ? null : () => _fetch(() => widget.api.getJson(_path)),
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: SafeArea(
        child:
            match == null
                ? _error == null
                    ? const LoadingStateView()
                    : ErrorStateView(
                      title: 'Partido no disponible',
                      message: _error!,
                      onRetry: () => _fetch(() => widget.api.getJson(_path)),
                    )
                : _scoreboard(match),
      ),
    );
  }

  Widget _scoreboard(Json match) {
    final events = objects(match['events']);
    final recorded = events.map((event) => event['type']).toSet();
    final canCapture = match['finished'] != true;
    return RefreshIndicator(
      onRefresh: () => _fetch(() => widget.api.getJson(_path)),
      child: ListView(
        padding: const EdgeInsets.all(16),
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          PitchPanel(
            centered: true,
            child: Column(
              children: [
                Text(
                  '${match['ownScore']} – ${match['opponentScore']}',
                  style: EscuelitasTheme.display(
                    fontSize: 60,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    for (final name in [match['teamName'], match['opponent']])
                      Expanded(
                        child: Text(
                          '$name',
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  canCapture ? 'Captura abierta' : 'Captura cerrada',
                  style: const TextStyle(
                    color: EscuelitasColors.primaryContainer,
                    fontSize: 13,
                  ),
                ),
              ],
            ),
          ),
          if (_busy) const LinearProgressIndicator(minHeight: 2),
          if (_error case final String message) ...[
            const SizedBox(height: 12),
            AlertBanner(message: message, isError: true),
          ],
          if (canCapture) ...[
            const SizedBox(height: 16),
            for (final pair in const [
              ['goal', 'goal_opponent'],
              ['yellow', 'red'],
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Row(
                  children: [
                    for (final (index, type) in pair.indexed) ...[
                      if (index > 0) const SizedBox(width: 10),
                      Expanded(child: _playButton(type)),
                    ],
                  ],
                ),
              ),
            const SizedBox(height: 4),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final entry in _phases.entries)
                  if (!recorded.contains(entry.key))
                    OutlinedButton(
                      onPressed: _busy ? null : () => _capture(entry.key),
                      child: Text(entry.value),
                    ),
              ],
            ),
          ],
          const SectionTitle('Eventos'),
          if (events.isEmpty)
            const Panel(child: SoftText('Sin eventos registrados.'))
          else
            PanelGroup(
              children: [
                for (final event in events.reversed)
                  ListTile(
                    contentPadding: const EdgeInsets.only(left: 16, right: 4),
                    leading: _eventIcon(event['type'] as String),
                    title: Text(
                      _plays[event['type']] ??
                          _phases[event['type']] ??
                          'Evento',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    subtitle:
                        event['minute'] == null && event['studentName'] == null
                            ? null
                            : SoftText(
                              [
                                if (event['minute'] != null)
                                  'Min ${event['minute']}',
                                if (event['studentName'] != null)
                                  event['studentName'],
                              ].join(' · '),
                            ),
                    trailing: IconButton(
                      tooltip: 'Eliminar evento',
                      onPressed: _busy ? null : () => _remove(event),
                      icon: const Icon(Icons.undo_outlined),
                    ),
                  ),
              ],
            ),
        ],
      ),
    );
  }

  /// Botones grandes: se usan de pie, a la orilla de la cancha.
  Widget _playButton(String type) {
    final own = type == 'goal';
    return FilledButton(
      style: FilledButton.styleFrom(
        backgroundColor:
            own ? EscuelitasColors.pitch : EscuelitasColors.surfaceContainer,
        foregroundColor: own ? Colors.white : EscuelitasColors.ink,
        minimumSize: const Size.fromHeight(76),
        padding: const EdgeInsets.all(12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      ),
      onPressed: _busy ? null : () => _capture(type),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _eventIcon(type, onDark: own),
          const SizedBox(height: 4),
          Text(_plays[type]!, textAlign: TextAlign.center),
        ],
      ),
    );
  }

  Widget _eventIcon(String type, {bool onDark = false}) => switch (type) {
    'yellow' => const Icon(Icons.rectangle_rounded, color: Color(0xFFF2B705)),
    'red' => const Icon(Icons.rectangle_rounded, color: Color(0xFFC62828)),
    'goal' => Icon(
      Icons.sports_soccer,
      color: onDark ? Colors.white : EscuelitasColors.pitch,
    ),
    'goal_opponent' => const Icon(
      Icons.sports_soccer,
      color: EscuelitasColors.inkSoft,
    ),
    _ => const Icon(Icons.timer_outlined, color: EscuelitasColors.inkSoft),
  };
}

class _CaptureDialog extends StatefulWidget {
  const _CaptureDialog({required this.type, required this.roster});
  final String type;
  final List<AdminOption> roster;

  @override
  State<_CaptureDialog> createState() => _CaptureDialogState();
}

class _CaptureDialogState extends State<_CaptureDialog> {
  final _form = GlobalKey<FormState>();
  final _minute = TextEditingController();
  String? _student;

  @override
  void dispose() {
    _minute.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final play = _plays.containsKey(widget.type);
    return AlertDialog(
      title: Text(_plays[widget.type] ?? _phases[widget.type]!),
      content: Form(
        key: _form,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (widget.type == 'full_time')
                const Text(
                  'Se guardarán el marcador, las estadísticas y la tabla del torneo.',
                ),
              if (play)
                TextFormField(
                  controller: _minute,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Minuto (opcional)',
                  ),
                  validator: (value) {
                    if (value == null || value.trim().isEmpty) return null;
                    final minute = int.tryParse(value.trim());
                    return minute == null || minute < 0 || minute > 300
                        ? 'Escribe un minuto válido.'
                        : null;
                  },
                ),
              if (play && widget.type != 'goal_opponent') ...[
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Jugador (opcional)',
                  ),
                  isExpanded: true,
                  value: '',
                  items: [
                    const DropdownMenuItem(
                      value: '',
                      child: Text('Sin jugador'),
                    ),
                    for (final player in widget.roster)
                      DropdownMenuItem(
                        value: player.value,
                        child: Text(
                          player.label,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: (value) => _student = value,
                ),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Volver'),
        ),
        FilledButton(
          onPressed: () {
            if (!_form.currentState!.validate()) return;
            Navigator.pop(context, <String, dynamic>{
              if (_student?.isNotEmpty == true) 'studentId': _student,
              if (int.tryParse(_minute.text.trim()) case final int minute)
                'minute': minute,
            });
          },
          child: const Text('Confirmar'),
        ),
      ],
    );
  }
}
