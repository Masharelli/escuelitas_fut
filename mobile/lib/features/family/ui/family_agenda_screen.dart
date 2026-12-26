import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../core/time/school_time.dart';
import '../../../shared/open_external.dart';
import '../../../shared/widgets/panel.dart';
import '../../../shared/widgets/state_views.dart';
import '../data/family_agenda_models.dart';
import '../data/family_agenda_repository.dart';
import 'family_agenda_view_model.dart';

class FamilyAgendaScreen extends StatefulWidget {
  const FamilyAgendaScreen({
    super.key,
    required this.session,
    required this.repository,
    this.initialDate,
    this.liveCaptureEnabled = false,
  });

  final SessionController session;
  final FamilyAgendaRepository repository;

  /// Fecha `YYYY-MM-DD` a mostrar al abrir desde Inicio.
  final String? initialDate;
  final bool liveCaptureEnabled;

  @override
  State<FamilyAgendaScreen> createState() => _FamilyAgendaScreenState();
}

class _FamilyAgendaScreenState extends State<FamilyAgendaScreen>
    with WidgetsBindingObserver {
  late final FamilyAgendaViewModel _viewModel;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final date = DateTime.tryParse('${widget.initialDate}T12:00:00Z');
    _viewModel = FamilyAgendaViewModel(
      session: widget.session,
      repository: widget.repository,
      initialWindow:
          date == null ? null : SchoolDateWindow.aroundNow(nowUtc: date),
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _viewModel.loadAgenda();
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      _viewModel.loadAgenda();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _viewModel.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _viewModel,
      builder: (context, _) {
        return Column(
          children: <Widget>[
            if (_viewModel.feedbackMessage != null)
              _FeedbackBanner(
                message: _viewModel.feedbackMessage!,
                isError: _viewModel.feedbackIsError,
                onDismiss: _viewModel.clearFeedback,
              ),
            Expanded(child: _buildBody()),
          ],
        );
      },
    );
  }

  Widget _buildBody() {
    if (_viewModel.isLoading && _viewModel.allLoadedEvents.isEmpty) {
      return const LoadingStateView(label: 'Consultando agenda familiar…');
    }

    if (_viewModel.errorMessage != null && _viewModel.allLoadedEvents.isEmpty) {
      return ErrorStateView(
        title: 'No pudimos abrir la agenda',
        message: _viewModel.errorMessage!,
        onRetry: _viewModel.loadAgenda,
      );
    }

    final visibleEvents = _viewModel.filteredEvents;
    final showSchoolTag = widget.session.activeSchoolId == kAllFamilySchoolsId;

    return RefreshIndicator(
      color: EscuelitasColors.pitch,
      onRefresh: _viewModel.loadAgenda,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
        children: <Widget>[
          _AgendaHeaderBlock(
            windowLabel: _viewModel.window.humanLabel,
            isRefreshing: _viewModel.isLoading,
            onPreviousPeriod: () => _viewModel.shiftWindow(-14),
            onNextPeriod: () => _viewModel.shiftWindow(14),
            onCurrentPeriod: _viewModel.resetWindowToCurrent,
            onRefresh: _viewModel.loadAgenda,
          ),
          const SizedBox(height: 14),
          _FiltersSection(viewModel: _viewModel),
          const SizedBox(height: 16),
          if (visibleEvents.isEmpty)
            EmptyStateView(
              icon: Icons.event_note_rounded,
              title:
                  _viewModel.allLoadedEvents.isEmpty
                      ? 'Sin eventos en este periodo'
                      : 'Ningún evento coincide con este filtro',
              description:
                  _viewModel.allLoadedEvents.isEmpty
                      ? 'Aquí aparecerán los partidos y entrenamientos que programe la escuela.'
                      : 'Prueba quitando alguno de los filtros activos para ver toda la jornada.',
              action:
                  _viewModel.hasActiveSecondaryFilters
                      ? OutlinedButton(
                        key: const Key('clear-filters-button'),
                        onPressed: _viewModel.resetSecondaryFilters,
                        child: const Text('Mostrar todos los eventos'),
                      )
                      : null,
            )
          else ...<Widget>[
            for (final event in visibleEvents) ...<Widget>[
              _MatchSheetEventCard(
                key: Key('event-card-${event.id}'),
                event: event,
                schoolName:
                    showSchoolTag
                        ? _viewModel.schoolNameFor(event.schoolId)
                        : null,
                onCapture:
                    widget.liveCaptureEnabled && event.canCapture
                        ? () => context.push(
                          '/padres/en-vivo/${Uri.encodeComponent(event.id)}',
                        )
                        : null,
                isSubmittingCallup: _viewModel.isSubmittingCallup,
                onRespond: (child, decision) {
                  _viewModel.respondToCallup(
                    event: event,
                    child: child,
                    decision: decision,
                  );
                },
              ),
              const SizedBox(height: 12),
            ],
            if (_viewModel.hasMore)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: OutlinedButton(
                  key: const Key('load-more-events-button'),
                  onPressed:
                      _viewModel.isLoadingMore ? null : _viewModel.loadMore,
                  child: Text(
                    _viewModel.isLoadingMore
                        ? 'Cargando más eventos…'
                        : 'Cargar más eventos',
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }
}

class _FeedbackBanner extends StatelessWidget {
  const _FeedbackBanner({
    required this.message,
    required this.isError,
    required this.onDismiss,
  });

  final String message;
  final bool isError;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    final bg =
        isError
            ? EscuelitasColors.dangerContainer
            : EscuelitasColors.primaryContainer;
    final fg =
        isError
            ? EscuelitasColors.onDangerContainer
            : EscuelitasColors.onPrimaryContainer;

    return Semantics(
      liveRegion: true,
      child: Container(
        key: const Key('agenda-feedback-banner'),
        width: double.infinity,
        color: bg,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Row(
          children: <Widget>[
            Icon(
              isError
                  ? Icons.error_outline_rounded
                  : Icons.check_circle_outline_rounded,
              size: 18,
              color: fg,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: TextStyle(
                  color: fg,
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            IconButton(
              visualDensity: VisualDensity.compact,
              tooltip: 'Cerrar mensaje',
              onPressed: onDismiss,
              icon: Icon(Icons.close_rounded, size: 18, color: fg),
            ),
          ],
        ),
      ),
    );
  }
}

class _AgendaHeaderBlock extends StatelessWidget {
  const _AgendaHeaderBlock({
    required this.windowLabel,
    required this.isRefreshing,
    required this.onPreviousPeriod,
    required this.onNextPeriod,
    required this.onCurrentPeriod,
    required this.onRefresh,
  });

  final String windowLabel;
  final bool isRefreshing;
  final VoidCallback onPreviousPeriod;
  final VoidCallback onNextPeriod;
  final VoidCallback onCurrentPeriod;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        SizedBox(
          width: double.infinity,
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: <Widget>[
              Semantics(
                header: true,
                child: Text(
                  'Agenda',
                  style: EscuelitasTheme.display(fontSize: 28),
                ),
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  TextButton.icon(
                    key: const Key('standings-button'),
                    onPressed: () => context.go('/padres/agenda/posiciones'),
                    icon: const Icon(Icons.emoji_events_outlined, size: 20),
                    label: const Text('Posiciones'),
                  ),
                  IconButton(
                    key: const Key('agenda-refresh-button'),
                    tooltip: 'Actualizar agenda',
                    onPressed: isRefreshing ? null : onRefresh,
                    icon:
                        isRefreshing
                            ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2.2,
                                color: EscuelitasColors.pitch,
                              ),
                            )
                            : const Icon(
                              Icons.refresh_rounded,
                              color: EscuelitasColors.pitch,
                            ),
                  ),
                ],
              ),
            ],
          ),
        ),
        Row(
          children: <Widget>[
            Expanded(
              child: Text(
                windowLabel,
                style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 15,
                ),
              ),
            ),
            IconButton(
              key: const Key('period-prev-button'),
              tooltip: 'Periodo anterior',
              onPressed: onPreviousPeriod,
              icon: const Icon(Icons.chevron_left_rounded),
            ),
            TextButton(
              key: const Key('period-today-button'),
              onPressed: onCurrentPeriod,
              child: const Text('Hoy'),
            ),
            IconButton(
              key: const Key('period-next-button'),
              tooltip: 'Periodo siguiente',
              onPressed: onNextPeriod,
              icon: const Icon(Icons.chevron_right_rounded),
            ),
          ],
        ),
      ],
    );
  }
}

class _FiltersSection extends StatelessWidget {
  const _FiltersSection({required this.viewModel});

  final FamilyAgendaViewModel viewModel;

  int get _sheetFilterCount =>
      <bool>[
        viewModel.scheduleFilter != AgendaScheduleFilter.all,
        viewModel.selectedChildId != null,
        viewModel.selectedTeam != null,
        viewModel.selectedLocation != null,
      ].where((active) => active).length;

  @override
  Widget build(BuildContext context) {
    final active = _sheetFilterCount;
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: <Widget>[
        for (final filter in AgendaTypeFilter.values)
          FilterPill(
            pillKey: Key('filter-type-${filter.name}'),
            label: filter.label,
            selected: viewModel.typeFilter == filter,
            onTap: () => viewModel.setTypeFilter(filter),
          ),
        FilterPill(
          pillKey: const Key('more-filters-button'),
          label: active == 0 ? '' : '$active',
          semanticLabel:
              active == 0 ? 'Más filtros' : 'Más filtros, $active activos',
          icon: Icons.tune_rounded,
          selected: active > 0,
          onTap: () => _openSheet(context),
        ),
      ],
    );
  }

  Future<void> _openSheet(BuildContext context) => showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useRootNavigator: true,
    useSafeArea: true,
    builder:
        (sheetContext) => SafeArea(
          child: ListenableBuilder(
            listenable: viewModel,
            builder:
                (context, _) => SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      const ScreenTitle('Filtros'),
                      ..._sheetGroups(),
                      const SizedBox(height: 28),
                      FilledButton(
                        key: const Key('apply-filters-button'),
                        onPressed: () => Navigator.of(sheetContext).pop(),
                        child: Text(switch (viewModel.filteredEvents.length) {
                          1 => 'Ver 1 evento',
                          final count => 'Ver $count eventos',
                        }),
                      ),
                      if (viewModel.hasActiveSecondaryFilters)
                        TextButton(
                          onPressed: viewModel.resetSecondaryFilters,
                          child: const Text('Quitar filtros'),
                        ),
                    ],
                  ),
                ),
          ),
        ),
  );

  List<Widget> _sheetGroups() {
    final children = viewModel.availableChildren;
    final teams = viewModel.availableTeams;
    final locations = viewModel.availableLocations;
    return <Widget>[
      if (children.length > 1)
        ..._group('Hijo', <Widget>[
          FilterPill(
            pillKey: const Key('filter-child-all'),
            label: 'Todos',
            selected: viewModel.selectedChildId == null,
            onTap: () => viewModel.setChildFilter(null),
          ),
          for (final child in children)
            FilterPill(
              pillKey: Key('filter-child-${child.studentId}'),
              label: child.displayName,
              selected: viewModel.selectedChildId == child.studentId,
              onTap: () => viewModel.setChildFilter(child.studentId),
            ),
        ]),
      ..._group('Horario', <Widget>[
        for (final schedule in <AgendaScheduleFilter>[
          AgendaScheduleFilter.morning,
          AgendaScheduleFilter.afternoon,
        ])
          FilterPill(
            pillKey: Key('filter-schedule-${schedule.name}'),
            label: schedule.label,
            selected: viewModel.scheduleFilter == schedule,
            onTap:
                () => viewModel.setScheduleFilter(
                  viewModel.scheduleFilter == schedule
                      ? AgendaScheduleFilter.all
                      : schedule,
                ),
          ),
      ]),
      if (teams.length > 1)
        ..._group('Equipo', <Widget>[
          for (final team in teams)
            FilterPill(
              pillKey: Key('filter-team-$team'),
              label: team,
              selected: viewModel.selectedTeam == team,
              onTap:
                  () => viewModel.setTeamFilter(
                    viewModel.selectedTeam == team ? null : team,
                  ),
            ),
        ]),
      if (locations.length > 1)
        ..._group('Sede', <Widget>[
          for (final location in locations)
            FilterPill(
              pillKey: Key('filter-location-$location'),
              label: location,
              selected: viewModel.selectedLocation == location,
              onTap:
                  () => viewModel.setLocationFilter(
                    viewModel.selectedLocation == location ? null : location,
                  ),
            ),
        ]),
    ];
  }

  List<Widget> _group(String title, List<Widget> pills) => <Widget>[
    const SizedBox(height: 20),
    Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
    const SizedBox(height: 10),
    Wrap(spacing: 8, runSpacing: 8, children: pills),
  ];
}

/// Ficha distintiva estilo cédula de jornada: talón de fecha/hora escolar a la
/// izquierda, rival y sede a la derecha, y franja individual de convocatoria
/// por cada hijo vinculado al pie.
class _MatchSheetEventCard extends StatelessWidget {
  const _MatchSheetEventCard({
    super.key,
    required this.event,
    required this.schoolName,
    required this.isSubmittingCallup,
    required this.onRespond,
    this.onCapture,
  });

  final FamilyAgendaEvent event;
  final VoidCallback? onCapture;
  final String? schoolName;
  final bool Function(String callupId) isSubmittingCallup;
  final void Function(EventChildCallup child, RsvpDecision decision) onRespond;

  @override
  Widget build(BuildContext context) {
    final hasAnyCallup = event.children.any((c) => c.hasCallup);
    final statusLabel = event.status.badgeLabel;
    final mapUri = Uri.tryParse(event.mapUrl ?? '');
    final time =
        event.status == EventStatus.postponed
            ? 'Sin nueva fecha'
            : event.startsAt.timeLabel;

    return Container(
      decoration: BoxDecoration(
        color: EscuelitasColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: EscuelitasColors.outlineVariant),
      ),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              DateStub(event.startsAt),
              const SizedBox(width: 13),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      event.title,
                      style: EscuelitasTheme.display(
                        fontSize: 20,
                        color:
                            event.status == EventStatus.canceled
                                ? EscuelitasColors.inkSoft
                                : EscuelitasColors.ink,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      event.location != null &&
                              event.location!.trim().isNotEmpty
                          ? '$time · ${event.location}'
                          : time,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 2),
                    SoftText(
                      <String>[
                        event.teamName,
                        if (schoolName != null && schoolName!.isNotEmpty)
                          schoolName!,
                      ].join(', '),
                    ),
                    if (event.requiredUniform != null)
                      SoftText('Uniforme: ${event.requiredUniform}'),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: <Widget>[
                        Tag(event.kind.badgeLabel),
                        if (statusLabel != null)
                          Tag(
                            statusLabel,
                            tone: switch (event.status) {
                              EventStatus.canceled => TagTone.danger,
                              EventStatus.postponed => TagTone.warning,
                              _ => TagTone.neutral,
                            },
                          ),
                      ],
                    ),
                    if (event.scoreLabel != null)
                      Text(
                        'Marcador ${event.scoreLabel}',
                        style: EscuelitasTheme.display(fontSize: 16),
                      ),
                    if (onCapture != null)
                      TextButton.icon(
                        style: TextButton.styleFrom(padding: EdgeInsets.zero),
                        onPressed: onCapture,
                        icon: const Icon(Icons.sports_score),
                        label: const Text('Captura en vivo'),
                      ),
                    if (mapUri != null && mapUri.isScheme('https'))
                      TextButton.icon(
                        key: Key('map-${event.id}'),
                        style: TextButton.styleFrom(padding: EdgeInsets.zero),
                        onPressed: () => openExternal(context, mapUri),
                        icon: const Icon(Icons.place_outlined, size: 18),
                        label: const Text('Cómo llegar'),
                      ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          const Divider(height: 1, color: EscuelitasColors.outlineVariant),
          const SizedBox(height: 10),
          // Un partido jugado, cancelado o pospuesto ya no admite respuestas.
          if (event.status != EventStatus.scheduled)
            SoftText(event.children.map((c) => c.displayName).join(' y '))
          else
            Column(
              children: <Widget>[
                for (var i = 0; i < event.children.length; i++) ...<Widget>[
                  if (i > 0) const SizedBox(height: 10),
                  _ChildCallupRow(
                    eventId: event.id,
                    eventKind: event.kind,
                    anySiblingConvoked: hasAnyCallup,
                    child: event.children[i],
                    submitting:
                        event.children[i].callupId != null &&
                        isSubmittingCallup(event.children[i].callupId!),
                    onRespond:
                        (decision) => onRespond(event.children[i], decision),
                  ),
                ],
              ],
            ),
        ],
      ),
    );
  }
}

class _ChildCallupRow extends StatelessWidget {
  const _ChildCallupRow({
    required this.eventId,
    required this.eventKind,
    required this.anySiblingConvoked,
    required this.child,
    required this.submitting,
    required this.onRespond,
  });

  final String eventId;
  final EventKind eventKind;
  final bool anySiblingConvoked;
  final EventChildCallup child;
  final bool submitting;
  final ValueChanged<RsvpDecision> onRespond;

  @override
  Widget build(BuildContext context) {
    if (!child.hasCallup) {
      final unconvokedLabel =
          eventKind == EventKind.match || anySiblingConvoked
              ? 'Sin convocatoria'
              : 'Plantel del equipo';
      return Row(
        key: Key('child-row-$eventId-${child.studentId}'),
        children: <Widget>[
          const Icon(
            Icons.person_outline_rounded,
            size: 17,
            color: EscuelitasColors.inkSoft,
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              child.displayName,
              style: const TextStyle(
                fontWeight: FontWeight.w600,
                fontSize: 14,
                color: EscuelitasColors.ink,
              ),
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
            decoration: BoxDecoration(
              color: EscuelitasColors.surfaceContainer,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              child.attendance?.label ?? unconvokedLabel,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: EscuelitasColors.inkSoft,
              ),
            ),
          ),
        ],
      );
    }

    final rsvp = child.rsvp!;
    final callupId = child.callupId!;

    return Column(
      key: Key('child-callup-$callupId'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        if (child.attendance != null)
          Text('Asistencia · ${child.attendance!.label}'),
        Row(
          children: <Widget>[
            Expanded(
              child: Wrap(
                spacing: 8,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: <Widget>[
                  Text(
                    child.displayName,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14.5,
                      color: EscuelitasColors.ink,
                    ),
                  ),
                  _RsvpStatusBadge(
                    badgeKey: Key('rsvp-status-$callupId'),
                    status: rsvp,
                  ),
                ],
              ),
            ),
            if (submitting)
              const SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(
                  strokeWidth: 2.2,
                  color: EscuelitasColors.pitch,
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: <Widget>[
            Expanded(
              child: _RsvpActionButton(
                buttonKey: Key('rsvp-yes-$callupId'),
                label: 'Asistirá',
                semanticLabel: 'Confirmar que ${child.displayName} sí asistirá',
                icon: Icons.check_rounded,
                selected: rsvp == CallupRsvpStatus.yes,
                positiveTone: true,
                enabled: !submitting,
                onTap: () => onRespond(RsvpDecision.yes),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _RsvpActionButton(
                buttonKey: Key('rsvp-no-$callupId'),
                label: 'No asistirá',
                semanticLabel: 'Indicar que ${child.displayName} no asistirá',
                icon: Icons.close_rounded,
                selected: rsvp == CallupRsvpStatus.no,
                positiveTone: false,
                enabled: !submitting,
                onTap: () => onRespond(RsvpDecision.no),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _RsvpStatusBadge extends StatelessWidget {
  const _RsvpStatusBadge({required this.badgeKey, required this.status});

  final Key badgeKey;
  final CallupRsvpStatus status;

  @override
  Widget build(BuildContext context) {
    final (Color bg, Color fg, IconData icon) = switch (status) {
      CallupRsvpStatus.pending => (
        EscuelitasColors.tertiaryContainer,
        EscuelitasColors.onTertiaryContainer,
        Icons.hourglass_bottom_rounded,
      ),
      CallupRsvpStatus.yes => (
        EscuelitasColors.primaryContainer,
        EscuelitasColors.onPrimaryContainer,
        Icons.check_circle_rounded,
      ),
      CallupRsvpStatus.no => (
        EscuelitasColors.surfaceContainer,
        EscuelitasColors.ink,
        Icons.cancel_outlined,
      ),
    };

    return Container(
      key: badgeKey,
      padding: const EdgeInsets.symmetric(horizontal: 8.5, vertical: 3.5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 13.5, color: fg),
          const SizedBox(width: 4),
          Text(
            status.statusLabel,
            style: TextStyle(
              color: fg,
              fontSize: 12,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

class _RsvpActionButton extends StatelessWidget {
  const _RsvpActionButton({
    required this.buttonKey,
    required this.label,
    required this.semanticLabel,
    required this.icon,
    required this.selected,
    required this.positiveTone,
    required this.enabled,
    required this.onTap,
  });

  final Key buttonKey;
  final String label;
  final String semanticLabel;
  final IconData icon;
  final bool selected;
  final bool positiveTone;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fill =
        positiveTone ? EscuelitasColors.pitch : EscuelitasColors.inkSoft;
    final bg = selected ? fill : EscuelitasColors.surface;
    final border = selected ? fill : EscuelitasColors.outline;
    final fg = selected ? Colors.white : EscuelitasColors.ink;

    return Semantics(
      button: true,
      selected: selected,
      enabled: enabled,
      label: semanticLabel,
      child: Material(
        color: bg,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: border),
        ),
        child: InkWell(
          key: buttonKey,
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(12),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: <Widget>[
                  Icon(icon, size: 17, color: fg),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      label,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: fg,
                        fontSize: 13.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
