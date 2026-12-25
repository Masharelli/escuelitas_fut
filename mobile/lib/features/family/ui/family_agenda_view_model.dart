import 'package:flutter/foundation.dart';

import '../../../app/session_controller.dart';
import '../../../core/network/api_error.dart';
import '../../../core/time/school_time.dart';
import '../../auth/data/auth_models.dart';
import '../data/family_agenda_models.dart';
import '../data/family_agenda_repository.dart';

enum AgendaTypeFilter {
  all,
  matches,
  trainings;

  String get label {
    switch (this) {
      case AgendaTypeFilter.all:
        return 'Todos';
      case AgendaTypeFilter.matches:
        return 'Partidos';
      case AgendaTypeFilter.trainings:
        return 'Entrenamientos';
    }
  }
}

enum AgendaScheduleFilter {
  all,
  morning,
  afternoon;

  String get label {
    switch (this) {
      case AgendaScheduleFilter.all:
        return 'Todo horario';
      case AgendaScheduleFilter.morning:
        return 'Mañana';
      case AgendaScheduleFilter.afternoon:
        return 'Tarde';
    }
  }
}

class ChildFilterOption {
  const ChildFilterOption({required this.studentId, required this.displayName});

  final String studentId;
  final String displayName;
}

class FamilyAgendaViewModel extends ChangeNotifier {
  FamilyAgendaViewModel({
    required this.session,
    required FamilyAgendaRepository repository,
    SchoolDateWindow? initialWindow,
  }) : _repository = repository,
       _defaultWindow = SchoolDateWindow.aroundNow(),
       _window = initialWindow ?? SchoolDateWindow.aroundNow() {
    _observedEpoch = session.contextEpoch;
    session.addListener(_onSessionChanged);
  }

  final SessionController session;
  final FamilyAgendaRepository _repository;
  final SchoolDateWindow _defaultWindow;

  int _observedEpoch = -1;
  int _requestGeneration = 0;

  SchoolDateWindow _window;
  List<FamilyAgendaEvent> _events = const <FamilyAgendaEvent>[];
  String? _nextCursor;
  bool _isLoading = false;
  bool _isLoadingMore = false;
  String? _errorMessage;
  String? _feedbackMessage;
  bool _feedbackIsError = false;

  AgendaTypeFilter _typeFilter = AgendaTypeFilter.all;
  AgendaScheduleFilter _scheduleFilter = AgendaScheduleFilter.all;
  String? _selectedTeam;
  String? _selectedLocation;
  String? _selectedChildId;

  final Set<String> _submittingCallupIds = <String>{};

  SchoolDateWindow get window => _window;
  bool get isLoading => _isLoading;
  bool get isLoadingMore => _isLoadingMore;
  String? get errorMessage => _errorMessage;
  String? get feedbackMessage => _feedbackMessage;
  bool get feedbackIsError => _feedbackIsError;
  bool get hasMore => _nextCursor != null;

  AgendaTypeFilter get typeFilter => _typeFilter;
  AgendaScheduleFilter get scheduleFilter => _scheduleFilter;
  String? get selectedTeam => _selectedTeam;
  String? get selectedLocation => _selectedLocation;
  String? get selectedChildId => _selectedChildId;

  List<FamilyAgendaEvent> get allLoadedEvents => _events;

  bool isSubmittingCallup(String callupId) =>
      _submittingCallupIds.contains(callupId);

  List<String> get availableTeams {
    final set = <String>{};
    for (final event in _events) {
      set.add(event.teamName);
    }
    final list = set.toList()..sort();
    return list;
  }

  List<String> get availableLocations {
    final set = <String>{};
    for (final event in _events) {
      final loc = event.location?.trim();
      if (loc != null && loc.isNotEmpty) {
        set.add(loc);
      }
    }
    final list = set.toList()..sort();
    return list;
  }

  List<ChildFilterOption> get availableChildren {
    final byId = <String, String>{};
    for (final event in _events) {
      for (final child in event.children) {
        byId.putIfAbsent(child.studentId, () => child.displayName);
      }
    }
    final list =
        byId.entries
            .map(
              (entry) => ChildFilterOption(
                studentId: entry.key,
                displayName: entry.value,
              ),
            )
            .toList()
          ..sort((a, b) => a.displayName.compareTo(b.displayName));
    return list;
  }

  List<FamilyAgendaEvent> get filteredEvents {
    return _events
        .where((event) {
          if (_typeFilter == AgendaTypeFilter.matches &&
              event.kind != EventKind.match) {
            return false;
          }
          if (_typeFilter == AgendaTypeFilter.trainings &&
              event.kind == EventKind.match) {
            return false;
          }
          if (_scheduleFilter == AgendaScheduleFilter.morning &&
              event.startsAt.hour >= 12) {
            return false;
          }
          if (_scheduleFilter == AgendaScheduleFilter.afternoon &&
              event.startsAt.hour < 12) {
            return false;
          }
          if (_selectedTeam != null && event.teamName != _selectedTeam) {
            return false;
          }
          if (_selectedLocation != null &&
              event.location?.trim() != _selectedLocation) {
            return false;
          }
          if (_selectedChildId != null &&
              !event.children.any((c) => c.studentId == _selectedChildId)) {
            return false;
          }
          return true;
        })
        .map((event) {
          if (_selectedChildId == null) return event;
          return event.withChildren(
            event.children
                .where((c) => c.studentId == _selectedChildId)
                .toList(growable: false),
          );
        })
        .toList(growable: false);
  }

  bool get hasActiveSecondaryFilters =>
      _typeFilter != AgendaTypeFilter.all ||
      _scheduleFilter != AgendaScheduleFilter.all ||
      _selectedTeam != null ||
      _selectedLocation != null ||
      _selectedChildId != null;

  void resetSecondaryFilters() {
    _typeFilter = AgendaTypeFilter.all;
    _scheduleFilter = AgendaScheduleFilter.all;
    _selectedTeam = null;
    _selectedLocation = null;
    _selectedChildId = null;
    notifyListeners();
  }

  void setTypeFilter(AgendaTypeFilter filter) {
    if (_typeFilter == filter) return;
    _typeFilter = filter;
    notifyListeners();
  }

  void setScheduleFilter(AgendaScheduleFilter filter) {
    if (_scheduleFilter == filter) return;
    _scheduleFilter = filter;
    notifyListeners();
  }

  void setTeamFilter(String? teamName) {
    if (_selectedTeam == teamName) return;
    _selectedTeam = teamName;
    notifyListeners();
  }

  void setLocationFilter(String? location) {
    if (_selectedLocation == location) return;
    _selectedLocation = location;
    notifyListeners();
  }

  void setChildFilter(String? studentId) {
    if (_selectedChildId == studentId) return;
    _selectedChildId = studentId;
    notifyListeners();
  }

  void clearFeedback() {
    if (_feedbackMessage == null) return;
    _feedbackMessage = null;
    notifyListeners();
  }

  Future<void> shiftWindow(int deltaDays) async {
    _window = _window.shiftDays(deltaDays);
    await loadAgenda();
  }

  Future<void> resetWindowToCurrent() async {
    _window = _defaultWindow;
    await loadAgenda();
  }

  String schoolNameFor(String schoolId) {
    final account = session.account;
    if (account == null) return '';
    for (final school in account.schools) {
      if (school.id == schoolId) return school.name;
    }
    return '';
  }

  Future<void> loadAgenda() async {
    final schoolId = session.activeSchoolId;
    if (!session.isAuthenticated ||
        session.activePortal != PortalKind.family ||
        schoolId == null) {
      return;
    }

    final capturedEpoch = session.contextEpoch;
    final requestToken = ++_requestGeneration;

    _isLoading = true;
    _isLoadingMore = false;
    _errorMessage = null;
    notifyListeners();

    try {
      final page = await _repository.fetchAgenda(
        schoolId: schoolId,
        from: _window.fromYmd,
        until: _window.untilYmd,
      );

      // Descartar respuestas tardías si cambió la escuela, portal o sesión (Caso B).
      if (capturedEpoch != session.contextEpoch ||
          requestToken != _requestGeneration) {
        return;
      }

      _events = page.events;
      _nextCursor = page.nextCursor;
      _reconcileFilterSelections();
      _isLoading = false;
      notifyListeners();
    } on ApiException catch (error) {
      if (capturedEpoch != session.contextEpoch ||
          requestToken != _requestGeneration) {
        return;
      }
      _isLoading = false;
      if (error.isForbidden) {
        await session.reloadAccount(
          bannerMessage:
              'Tus accesos cambiaron en esta escuela. Actualizamos tus portales disponibles.',
        );
        return;
      }
      _errorMessage = error.message;
      notifyListeners();
    } catch (_) {
      if (capturedEpoch != session.contextEpoch ||
          requestToken != _requestGeneration) {
        return;
      }
      _isLoading = false;
      _errorMessage =
          'No pudimos cargar la agenda. Verifica tu conexión e inténtalo de nuevo.';
      notifyListeners();
    }
  }

  Future<void> loadMore() async {
    final cursor = _nextCursor;
    final schoolId = session.activeSchoolId;
    if (_isLoading ||
        _isLoadingMore ||
        cursor == null ||
        schoolId == null ||
        session.activePortal != PortalKind.family) {
      return;
    }

    final capturedEpoch = session.contextEpoch;
    final capturedGeneration = _requestGeneration;
    _isLoadingMore = true;
    notifyListeners();

    try {
      final page = await _repository.fetchAgenda(
        schoolId: schoolId,
        from: _window.fromYmd,
        until: _window.untilYmd,
        cursor: cursor,
      );

      if (capturedEpoch != session.contextEpoch ||
          capturedGeneration != _requestGeneration) {
        return;
      }

      _events = List<FamilyAgendaEvent>.unmodifiable(<FamilyAgendaEvent>[
        ..._events,
        ...page.events,
      ]);
      _nextCursor = page.nextCursor;
      _isLoadingMore = false;
      notifyListeners();
    } on ApiException catch (error) {
      if (capturedEpoch != session.contextEpoch ||
          capturedGeneration != _requestGeneration) {
        return;
      }
      _isLoadingMore = false;
      _feedbackIsError = true;
      _feedbackMessage = error.message;
      notifyListeners();
    } catch (_) {
      if (capturedEpoch != session.contextEpoch ||
          capturedGeneration != _requestGeneration) {
        return;
      }
      _isLoadingMore = false;
      _feedbackIsError = true;
      _feedbackMessage = 'No pudimos cargar más eventos.';
      notifyListeners();
    }
  }

  /// Envía la respuesta de convocatoria al servidor y actualiza el estado
  /// ÚNICAMENTE tras recibir confirmación `200 OK` (sin escritura optimista).
  Future<bool> respondToCallup({
    required FamilyAgendaEvent event,
    required EventChildCallup child,
    required RsvpDecision decision,
  }) async {
    final callupId = child.callupId;
    if (callupId == null || _submittingCallupIds.contains(callupId)) {
      return false;
    }

    final capturedEpoch = session.contextEpoch;
    _submittingCallupIds.add(callupId);
    _feedbackMessage = null;
    notifyListeners();

    try {
      final confirmation = await _repository.respondToCallup(
        callupId: callupId,
        schoolId: event.schoolId,
        decision: decision,
      );

      _submittingCallupIds.remove(callupId);
      if (capturedEpoch != session.contextEpoch) {
        return false;
      }

      _events = List<FamilyAgendaEvent>.unmodifiable(
        _events.map(
          (item) => item.updateCallupResponse(
            callupId: confirmation.callupId,
            nextRsvp: confirmation.rsvp,
          ),
        ),
      );
      _feedbackIsError = false;
      _feedbackMessage =
          'Guardado: ${child.displayName} · ${confirmation.rsvp.statusLabel}';
      notifyListeners();
      return true;
    } on ApiException catch (error) {
      _submittingCallupIds.remove(callupId);
      if (capturedEpoch != session.contextEpoch) {
        return false;
      }
      if (error.isForbidden) {
        await session.reloadAccount(
          bannerMessage: 'Tu permiso sobre esta escuela fue actualizado.',
        );
        return false;
      }
      _feedbackIsError = true;
      _feedbackMessage = error.message;
      notifyListeners();
      return false;
    } catch (_) {
      _submittingCallupIds.remove(callupId);
      if (capturedEpoch != session.contextEpoch) {
        return false;
      }
      _feedbackIsError = true;
      _feedbackMessage =
          'No se pudo guardar la respuesta. Revisa tu conexión e inténtalo de nuevo.';
      notifyListeners();
      return false;
    }
  }

  void _reconcileFilterSelections() {
    if (_selectedTeam != null && !availableTeams.contains(_selectedTeam)) {
      _selectedTeam = null;
    }
    if (_selectedLocation != null &&
        !availableLocations.contains(_selectedLocation)) {
      _selectedLocation = null;
    }
    if (_selectedChildId != null &&
        !availableChildren.any((c) => c.studentId == _selectedChildId)) {
      _selectedChildId = null;
    }
  }

  void _onSessionChanged() {
    if (_observedEpoch == session.contextEpoch) return;
    _observedEpoch = session.contextEpoch;

    // Limpiar inmediatamente en memoria todos los datos de la escuela/cuenta anterior.
    _requestGeneration++;
    _events = const <FamilyAgendaEvent>[];
    _nextCursor = null;
    _errorMessage = null;
    _feedbackMessage = null;
    _submittingCallupIds.clear();
    resetSecondaryFilters();

    if (session.isAuthenticated && session.activePortal == PortalKind.family) {
      loadAgenda();
    } else {
      notifyListeners();
    }
  }

  @override
  void dispose() {
    session.removeListener(_onSessionChanged);
    super.dispose();
  }
}
