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
  });

  final SessionController session;
  final FamilyAgendaRepository repository;

  /// Fecha `YYYY-MM-DD` a mostrar al abrir desde Inicio.
  final String? initialDate;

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
        Row(
          children: <Widget>[
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text('Agenda', style: EscuelitasTheme.display(fontSize: 28)),
                  const SizedBox(height: 3),
                  const Text(
                    'Partidos y entrenamientos en hora de la escuela (CDMX).',
                    style: TextStyle(
                      color: EscuelitasColors.inkSoft,
                      fontSize: 13.5,
                    ),
                  ),
                ],
              ),
            ),
            IconButton(
              key: const Key('standings-button'),
              tooltip: 'Tabla de posiciones',
              onPressed: () => context.go('/padres/agenda/posiciones'),
              icon: const Icon(
                Icons.emoji_events_outlined,
                color: EscuelitasColors.pitch,
              ),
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
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          decoration: BoxDecoration(
            color: EscuelitasColors.surface,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: EscuelitasColors.outlineVariant),
          ),
          child: Row(
            children: <Widget>[
              IconButton(
                key: const Key('period-prev-button'),
                tooltip: 'Periodo anterior',
                onPressed: onPreviousPeriod,
                icon: const Icon(Icons.chevron_left_rounded),
              ),
              Expanded(
                child: Text(
                  windowLabel,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 13.5,
                    color: EscuelitasColors.ink,
                  ),
                ),
              ),
              TextButton(
                key: const Key('period-today-button'),
                onPressed: onCurrentPeriod,
                child: const Text('Actual'),
              ),
              IconButton(
                key: const Key('period-next-button'),
                tooltip: 'Periodo siguiente',
                onPressed: onNextPeriod,
                icon: const Icon(Icons.chevron_right_rounded),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _FiltersSection extends StatelessWidget {
  const _FiltersSection({required this.viewModel});

  final FamilyAgendaViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final children = viewModel.availableChildren;
    final teams = viewModel.availableTeams;
    final locations = viewModel.availableLocations;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: <Widget>[
            for (final filter in AgendaTypeFilter.values)
              _FilterPill(
                pillKey: Key('filter-type-${filter.name}'),
                label: filter.label,
                selected: viewModel.typeFilter == filter,
                onTap: () => viewModel.setTypeFilter(filter),
              ),
            for (final schedule in <AgendaScheduleFilter>[
              AgendaScheduleFilter.morning,
              AgendaScheduleFilter.afternoon,
            ])
              _FilterPill(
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
          ],
        ),
        if (children.length > 1) ...<Widget>[
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: <Widget>[
              _FilterPill(
                pillKey: const Key('filter-child-all'),
                label: 'Todos los hijos',
                selected: viewModel.selectedChildId == null,
                onTap: () => viewModel.setChildFilter(null),
              ),
              for (final child in children)
                _FilterPill(
                  pillKey: Key('filter-child-${child.studentId}'),
                  label: child.displayName,
                  selected: viewModel.selectedChildId == child.studentId,
                  onTap: () => viewModel.setChildFilter(child.studentId),
                ),
            ],
          ),
        ],
        if (teams.length > 1 || locations.length > 1) ...<Widget>[
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: <Widget>[
              if (teams.length > 1)
                for (final team in teams)
                  _FilterPill(
                    pillKey: Key('filter-team-$team'),
                    label: 'Equipo: $team',
                    selected: viewModel.selectedTeam == team,
                    onTap:
                        () => viewModel.setTeamFilter(
                          viewModel.selectedTeam == team ? null : team,
                        ),
                  ),
              if (locations.length > 1)
                for (final loc in locations)
                  _FilterPill(
                    pillKey: Key('filter-location-$loc'),
                    label: 'Sede: $loc',
                    selected: viewModel.selectedLocation == loc,
                    onTap:
                        () => viewModel.setLocationFilter(
                          viewModel.selectedLocation == loc ? null : loc,
                        ),
                  ),
            ],
          ),
        ],
      ],
    );
  }
}

class _FilterPill extends StatelessWidget {
  const _FilterPill({
    required this.pillKey,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final Key pillKey;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: Material(
        color:
            selected
                ? EscuelitasColors.primaryContainer
                : EscuelitasColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color:
                selected
                    ? EscuelitasColors.pitch.withValues(alpha: 0.45)
                    : EscuelitasColors.outlineVariant,
          ),
        ),
        child: InkWell(
          key: pillKey,
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 42),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
              child: Text(
                label,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color:
                      selected
                          ? EscuelitasColors.onPrimaryContainer
                          : EscuelitasColors.inkSoft,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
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
  });

  final FamilyAgendaEvent event;
  final String? schoolName;
  final bool Function(String callupId) isSubmittingCallup;
  final void Function(EventChildCallup child, RsvpDecision decision) onRespond;

  @override
  Widget build(BuildContext context) {
    final isMatch = event.kind == EventKind.match;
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
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              _CanchaDateStub(event: event),
              const SizedBox(width: 13),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: <Widget>[
                        Text(
                          event.teamName,
                          style: const TextStyle(
                            color: EscuelitasColors.pitch,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2.5,
                          ),
                          decoration: BoxDecoration(
                            color:
                                isMatch
                                    ? EscuelitasColors.primaryContainer
                                    : EscuelitasColors.surfaceContainer,
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            event.kind.badgeLabel,
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color:
                                  isMatch
                                      ? EscuelitasColors.onPrimaryContainer
                                      : EscuelitasColors.inkSoft,
                            ),
                          ),
                        ),
                        if (statusLabel != null)
                          Tag(
                            statusLabel,
                            tone: switch (event.status) {
                              EventStatus.canceled => TagTone.danger,
                              EventStatus.postponed => TagTone.warning,
                              _ => TagTone.neutral,
                            },
                          ),
                        if (schoolName != null && schoolName!.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2.5,
                            ),
                            decoration: BoxDecoration(
                              color: EscuelitasColors.surfaceContainer,
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              schoolName!,
                              style: const TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                                color: EscuelitasColors.inkSoft,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Text(
                      event.title,
                      style: EscuelitasTheme.display(fontSize: 19),
                    ),
                    const SizedBox(height: 5),
                    Row(
                      children: <Widget>[
                        const Icon(
                          Icons.schedule_rounded,
                          size: 15,
                          color: EscuelitasColors.inkSoft,
                        ),
                        const SizedBox(width: 4),
                        Expanded(
                          child: Text(
                            event.location != null &&
                                    event.location!.trim().isNotEmpty
                                ? '$time · ${event.location}'
                                : time,
                            style: const TextStyle(
                              color: EscuelitasColors.inkSoft,
                              fontSize: 13.5,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (event.scoreLabel != null)
                      Text(
                        'Marcador ${event.scoreLabel}',
                        style: EscuelitasTheme.display(fontSize: 16),
                      ),
                    if (event.requiredUniform != null)
                      SoftText('Uniforme: ${event.requiredUniform}'),
                    if (mapUri != null && mapUri.isScheme('https'))
                      TextButton.icon(
                        key: Key('map-${event.id}'),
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

class _CanchaDateStub extends StatelessWidget {
  const _CanchaDateStub({required this.event});

  final FamilyAgendaEvent event;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: event.startsAt.fullSummaryLabel,
      child: Container(
        width: 60,
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 9),
        decoration: BoxDecoration(
          color: EscuelitasColors.surfaceContainer,
          borderRadius: BorderRadius.circular(13),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              event.startsAt.weekdayShort.toUpperCase(),
              style: const TextStyle(
                color: EscuelitasColors.pitch,
                fontSize: 10.5,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.6,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              event.startsAt.dayNumber,
              style: EscuelitasTheme.display(
                fontSize: 22,
                color: EscuelitasColors.pitch,
                tabularFigures: true,
              ),
            ),
            Text(
              event.startsAt.monthShort,
              style: const TextStyle(
                color: EscuelitasColors.inkSoft,
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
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
    final bg =
        selected
            ? (positiveTone
                ? EscuelitasColors.primaryContainer
                : EscuelitasColors.surfaceContainer)
            : EscuelitasColors.surface;
    final border =
        selected
            ? (positiveTone ? EscuelitasColors.pitch : EscuelitasColors.outline)
            : EscuelitasColors.outlineVariant;
    final fg =
        selected
            ? (positiveTone
                ? EscuelitasColors.onPrimaryContainer
                : EscuelitasColors.ink)
            : EscuelitasColors.inkSoft;

    return Semantics(
      button: true,
      selected: selected,
      enabled: enabled,
      label: semanticLabel,
      child: Material(
        color: bg,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: border, width: selected ? 1.5 : 1),
        ),
        child: InkWell(
          key: buttonKey,
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(12),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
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
                      overflow: TextOverflow.ellipsis,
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
