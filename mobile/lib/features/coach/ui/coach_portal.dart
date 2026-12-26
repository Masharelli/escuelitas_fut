import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../core/time/school_time.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/panel.dart';
import '../../../shared/widgets/portal_header.dart';
import '../../../shared/widgets/state_views.dart';
import '../../family/data/family_portal_models.dart' show FamilyNotices;
import '../data/coach_repository.dart';
import 'coach_shared.dart';

class CoachHome extends StatelessWidget {
  const CoachHome({super.key, required this.session, required this.repository});

  final SessionController session;
  final CoachRepository repository;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: session,
    builder: (context, _) {
      final school = session.activeSchoolId;
      if (school == null) return const SizedBox.shrink();
      return Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              PortalHeader(
                session: session,
                onOpenNotices: () => context.push('/coach/avisos'),
              ),
              Expanded(
                child: CoachLoad<List<Json>>(
                  key: ValueKey(session.contextEpoch),
                  session: session,
                  load: () => repository.teams(school),
                  builder:
                      (context, teams, reload) => RefreshIndicator(
                        onRefresh: reload,
                        child: ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.all(16),
                          children: [
                            const ScreenTitle('Mis equipos'),
                            const SizedBox(height: 12),
                            if (teams.isEmpty)
                              const EmptyStateView(
                                icon: Icons.sports_soccer,
                                title: 'Aún no tienes equipos asignados',
                                description:
                                    'Pídele a la escuela que te asigne un equipo o abre tu invitación desde Mi cuenta.',
                              ),
                            for (final team in teams)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: Panel(
                                  onTap:
                                      () => context.push(
                                        '/coach/equipos/${Uri.encodeComponent(team['id'] as String)}',
                                      ),
                                  child: ListTile(
                                    contentPadding: EdgeInsets.zero,
                                    leading: const Icon(Icons.sports_soccer),
                                    title: Text(
                                      team['name'] as String,
                                      style: EscuelitasTheme.display(
                                        fontSize: 18,
                                      ),
                                    ),
                                    subtitle:
                                        team['categoryName'] == null
                                            ? null
                                            : Text(
                                              team['categoryName'] as String,
                                            ),
                                    trailing: const Icon(Icons.chevron_right),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                ),
              ),
            ],
          ),
        ),
      );
    },
  );
}

class CoachTeamScreen extends StatelessWidget {
  const CoachTeamScreen({
    super.key,
    required this.session,
    required this.repository,
    required this.schoolId,
    required this.teamId,
  });

  final SessionController session;
  final CoachRepository repository;
  final String schoolId;
  final String teamId;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Equipo')),
    body: SafeArea(
      child: CoachLoad<Json>(
        session: session,
        load: () => repository.team(schoolId, teamId),
        builder: (context, data, reload) {
          final team = data['team'] as Json;
          final players = coachRows(data, 'players');
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              ScreenTitle(team['name'] as String),
              if (team['categoryName'] is String)
                Text(team['categoryName'] as String),
              const SizedBox(height: 14),
              for (final kind in CoachEventKind.values)
                ListTile(
                  leading: Icon(
                    kind == CoachEventKind.match
                        ? Icons.sports_soccer
                        : Icons.event_outlined,
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  title: Text(kind.label),
                  onTap:
                      () => context.push(
                        '/coach/equipos/${Uri.encodeComponent(teamId)}/${kind.resource}',
                      ),
                ),
              ListTile(
                leading: const Icon(Icons.campaign_outlined),
                title: const Text('Avisar al equipo'),
                onTap:
                    players.any((p) => p['hasGuardians'] == true)
                        ? () => _notice(context, team, null)
                        : null,
              ),
              const SizedBox(height: 16),
              const ScreenTitle('Plantel'),
              const SizedBox(height: 8),
              if (players.isEmpty)
                const EmptyStateView(
                  icon: Icons.groups_outlined,
                  title: 'Plantel vacío',
                  description: 'Aquí verás a los alumnos activos del equipo.',
                ),
              for (final player in players)
                _PlayerTile(
                  player: player,
                  onNotice: () => _notice(context, team, player),
                ),
              TextButton.icon(
                onPressed: reload,
                icon: const Icon(Icons.refresh),
                label: const Text('Actualizar plantel'),
              ),
            ],
          );
        },
      ),
    ),
  );

  Future<void> _notice(BuildContext context, Json team, Json? player) async {
    final title = player?['displayName'] as String? ?? team['name'] as String;
    final draft = <String, dynamic>{'studentId': player?['studentId']};
    final sent = await context.push<bool>(
      '/coach/aviso',
      extra: _NoticeDestination(
        title,
        player == null,
        draft,
        (body) => repository.sendNotice(schoolId, teamId, body),
      ),
    );
    if (context.mounted && sent == true) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Aviso enviado')));
    }
  }
}

class _PlayerTile extends StatelessWidget {
  const _PlayerTile({required this.player, required this.onNotice});

  final Json player;
  final VoidCallback onNotice;

  @override
  Widget build(BuildContext context) {
    final (label, icon, color) = switch (player['paymentStatus']) {
      'red' => (
        'Cuota vencida',
        Icons.error_outline,
        EscuelitasColors.onDangerContainer,
      ),
      'yellow' => (
        'Cuota pendiente',
        Icons.timelapse,
        EscuelitasColors.onTertiaryContainer,
      ),
      _ => (
        'Cuotas al corriente',
        Icons.check_circle_outline,
        EscuelitasColors.pitch,
      ),
    };
    final name = player['displayName'] as String;
    return ListTile(
      title: Text(name),
      subtitle: Wrap(
        spacing: 6,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [Icon(icon, size: 16, color: color), Text(label)],
      ),
      trailing:
          player['hasGuardians'] == true
              ? IconButton(
                tooltip: 'Avisar a tutores de $name',
                onPressed: onNotice,
                icon: const Icon(Icons.mail_outline),
              )
              : null,
    );
  }
}

class CoachEventsScreen extends StatefulWidget {
  const CoachEventsScreen({
    super.key,
    required this.session,
    required this.repository,
    required this.schoolId,
    required this.teamId,
    required this.kind,
    this.liveCaptureEnabled = false,
  });

  final SessionController session;
  final CoachRepository repository;
  final String schoolId;
  final String teamId;
  final CoachEventKind kind;
  final bool liveCaptureEnabled;

  @override
  State<CoachEventsScreen> createState() => _CoachEventsScreenState();
}

class _CoachEventsScreenState extends State<CoachEventsScreen> {
  SchoolDateWindow _window = SchoolDateWindow.aroundNow(days: 14);
  int _generation = 0;

  Future<List<Json>> _load() async {
    final window = _window;
    final epoch = widget.session.contextEpoch;
    final events = <Json>[];
    String? cursor;
    do {
      final response = await widget.repository.events(
        widget.schoolId,
        widget.teamId,
        widget.kind,
        window.fromYmd,
        window.untilYmd,
        cursor: cursor,
      );
      events.addAll(coachRows(response, 'events'));
      cursor = response['nextCursor'] as String?;
    } while (cursor != null &&
        mounted &&
        epoch == widget.session.contextEpoch &&
        identical(window, _window));
    return events;
  }

  void _shift(int days) => setState(() {
    _window = _window.shiftDays(days);
    _generation++;
  });

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.kind.label)),
    body: SafeArea(
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Row(
              children: [
                IconButton(
                  tooltip: 'Periodo anterior',
                  onPressed: () => _shift(-_window.spanDays),
                  icon: const Icon(Icons.chevron_left),
                ),
                Expanded(
                  child: Text(_window.humanLabel, textAlign: TextAlign.center),
                ),
                IconButton(
                  tooltip: 'Periodo siguiente',
                  onPressed: () => _shift(_window.spanDays),
                  icon: const Icon(Icons.chevron_right),
                ),
              ],
            ),
          ),
          Expanded(
            child: CoachLoad<List<Json>>(
              key: ValueKey(_generation),
              session: widget.session,
              load: _load,
              builder:
                  (context, events, reload) => RefreshIndicator(
                    onRefresh: reload,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                      physics: const AlwaysScrollableScrollPhysics(),
                      children: [
                        Align(
                          alignment: Alignment.centerLeft,
                          child: OutlinedButton.icon(
                            onPressed: () => _editor(context, reload),
                            icon: const Icon(Icons.add),
                            label: Text('Programar ${widget.kind.singular}'),
                          ),
                        ),
                        const SizedBox(height: 12),
                        if (events.isEmpty)
                          const EmptyStateView(
                            icon: Icons.event_busy_outlined,
                            title: 'Sin eventos en estas fechas',
                            description:
                                'Cambia el periodo o programa un evento para el equipo.',
                          ),
                        for (final event in events)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: _eventPanel(context, event, reload),
                          ),
                      ],
                    ),
                  ),
            ),
          ),
        ],
      ),
    ),
  );

  Widget _eventPanel(
    BuildContext context,
    Json event,
    Future<void> Function() reload,
  ) {
    final date = SchoolLocalDateTime.parse(event['startsAtLocal'] as String);
    final match = widget.kind == CoachEventKind.match;
    final title =
        match
            ? '${event['isHome'] == true ? 'vs.' : 'Visita a'} ${event['opponentName']}'
            : event['title'] as String;
    final label = switch (event['status']) {
      'played' => '${event['ourScore']} – ${event['opponentScore']}',
      'canceled' => 'Cancelado',
      'postponed' => 'Pospuesto',
      _ => null,
    };
    return Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(date.fullSummaryLabel),
          const SizedBox(height: 4),
          Text(title, style: EscuelitasTheme.display(fontSize: 19)),
          if (label != null) Text(label),
          if (event['location'] is String) Text(event['location'] as String),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            children: [
              FilledButton.tonal(
                onPressed:
                    () => _action(
                      context,
                      event,
                      match ? 'result' : 'attendance',
                      reload,
                    ),
                child: Text(match ? 'Resultado' : 'Pase de lista'),
              ),
              TextButton(
                onPressed: () => _action(context, event, 'callups', reload),
                child: const Text('Convocatoria'),
              ),
              if (match && widget.liveCaptureEnabled)
                TextButton(
                  onPressed: () async {
                    final id = Uri.encodeComponent(event['id'] as String);
                    await context.push('/coach/en-vivo/$id');
                    if (mounted) await reload();
                  },
                  child: const Text('Captura en vivo'),
                ),
              TextButton(
                onPressed: () => _editor(context, reload, event: event),
                child: const Text('Editar'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _action(
    BuildContext context,
    Json event,
    String resource,
    Future<void> Function() reload,
  ) async {
    final kind = widget.kind.resource;
    final id = Uri.encodeComponent(event['id'] as String);
    final saved = await context.push<bool>(
      '/coach/eventos/$kind/$id/$resource',
    );
    if (saved == true && mounted) await reload();
  }

  Future<void> _editor(
    BuildContext context,
    Future<void> Function() reload, {
    Json? event,
  }) async {
    final today = SchoolDateWindow.aroundNow().shiftDays(2).fromYmd;
    final initial =
        today.compareTo(_window.fromYmd) < 0 ||
                today.compareTo(_window.untilYmd) >= 0
            ? _window.fromYmd
            : today;
    final saved = await context.push<bool>(
      '/coach/editar-evento',
      extra: EventEditorDestination(
        widget.kind,
        event?['startsAtLocal'] as String? ?? '${initial}T18:00:00',
        event,
        (body) => widget.repository.saveEvent(
          widget.schoolId,
          widget.teamId,
          widget.kind,
          event?['id'] as String?,
          body,
        ),
      ),
    );
    if (saved == true && mounted) await reload();
  }
}

class EventEditorDestination {
  const EventEditorDestination(this.kind, this.initial, this.event, this.save);

  final CoachEventKind kind;
  final String initial;
  final Json? event;
  final Future<void> Function(Json) save;
}

class _NoticeDestination {
  const _NoticeDestination(this.title, this.group, this.draft, this.send);

  final String title;
  final bool group;
  final Json draft;
  final Future<void> Function(Json) send;
}

class CoachNoticeEditor extends StatelessWidget {
  const CoachNoticeEditor({
    super.key,
    required this.session,
    required this.extra,
  });

  final SessionController session;
  final Object? extra;

  @override
  Widget build(BuildContext context) {
    final destination = extra;
    if (destination is! _NoticeDestination) return const SizedBox.shrink();
    return Scaffold(
      appBar: AppBar(title: const Text('Enviar aviso')),
      body: SafeArea(
        child: CoachForm(
          session: session,
          label: 'Enviar aviso',
          save: () async {
            await destination.send(destination.draft);
            return true;
          },
          children: [
            Text(
              destination.group
                  ? 'Todo el equipo · ${destination.title}'
                  : 'Tutores de ${destination.title}',
              style: EscuelitasTheme.display(fontSize: 18),
            ),
            const SizedBox(height: 12),
            for (final field in [
              ('title', 'Título', 120, 1),
              ('body', 'Mensaje', 2000, 5),
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: TextFormField(
                  key: Key('coach-notice-${field.$1}'),
                  maxLength: field.$3,
                  maxLines: field.$4,
                  decoration: InputDecoration(labelText: field.$2),
                  onChanged: (value) => destination.draft[field.$1] = value,
                  validator:
                      (value) =>
                          value == null || value.trim().isEmpty
                              ? 'Escribe el contenido del campo.'
                              : null,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class CoachInbox extends StatelessWidget {
  const CoachInbox({
    super.key,
    required this.session,
    required this.repository,
    required this.schoolId,
  });

  final SessionController session;
  final CoachRepository repository;
  final String schoolId;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Avisos')),
    body: SafeArea(
      child: CoachLoad<FamilyNotices>(
        session: session,
        load: () => repository.notices(schoolId),
        builder:
            (context, data, reload) => RefreshIndicator(
              onRefresh: reload,
              child: ListView(
                padding: const EdgeInsets.all(16),
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  if (data.unreadCount > 0)
                    TextButton(
                      onPressed: () async {
                        try {
                          await repository.readNotices(schoolId);
                          await reload();
                        } catch (error) {
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text(coachError(error))),
                            );
                          }
                        }
                      },
                      child: const Text('Marcar todos como leídos'),
                    ),
                  if (data.items.isEmpty)
                    const EmptyStateView(
                      icon: Icons.notifications_none,
                      title: 'Sin avisos',
                      description:
                          'Aquí aparecerán tus avisos de esta escuela.',
                    ),
                  for (final item in data.items)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Panel(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              item.title,
                              style: EscuelitasTheme.display(fontSize: 17),
                            ),
                            Text(item.body),
                            Text(
                              item.read
                                  ? formatTimeAgo(item.createdAt)
                                  : 'Sin leer · ${formatTimeAgo(item.createdAt)}',
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
      ),
    ),
  );
}
