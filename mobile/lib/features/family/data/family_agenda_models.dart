import '../../../shared/attendance.dart';
import '../../../core/time/school_time.dart';

enum EventKind {
  match,
  training,
  event;

  static EventKind parse(String raw) {
    switch (raw) {
      case 'match':
        return EventKind.match;
      case 'event':
        return EventKind.event;
      case 'training':
      default:
        return EventKind.training;
    }
  }

  String get badgeLabel {
    switch (this) {
      case EventKind.match:
        return 'Partido';
      case EventKind.training:
        return 'Entrenamiento';
      case EventKind.event:
        return 'Evento';
    }
  }
}

enum EventStatus {
  scheduled,
  played,
  canceled,
  postponed;

  static EventStatus parse(String? raw) => EventStatus.values.firstWhere(
    (value) => value.name == raw,
    orElse: () => EventStatus.scheduled,
  );

  String? get badgeLabel => switch (this) {
    EventStatus.scheduled => null,
    EventStatus.played => 'Jugado',
    EventStatus.canceled => 'Cancelado',
    EventStatus.postponed => 'Pospuesto',
  };
}

enum CallupRsvpStatus {
  pending,
  yes,
  no;

  static CallupRsvpStatus? tryParse(String? raw) {
    switch (raw) {
      case 'pending':
        return CallupRsvpStatus.pending;
      case 'yes':
        return CallupRsvpStatus.yes;
      case 'no':
        return CallupRsvpStatus.no;
      default:
        return null;
    }
  }

  String get statusLabel {
    switch (this) {
      case CallupRsvpStatus.pending:
        return 'Por confirmar';
      case CallupRsvpStatus.yes:
        return 'Asistencia confirmada';
      case CallupRsvpStatus.no:
        return 'No asistirá';
    }
  }
}

enum RsvpDecision {
  yes,
  no;

  String get apiValue => name;
}

class EventChildCallup {
  const EventChildCallup({
    required this.studentId,
    required this.displayName,
    required this.callupId,
    required this.rsvp,
    this.attendance,
  });

  final String studentId;
  final String displayName;
  final String? callupId;
  final CallupRsvpStatus? rsvp;
  final AttendanceMark? attendance;

  bool get hasCallup => callupId != null && rsvp != null;

  EventChildCallup copyWith({CallupRsvpStatus? rsvp}) {
    return EventChildCallup(
      studentId: studentId,
      displayName: displayName,
      callupId: callupId,
      rsvp: rsvp ?? this.rsvp,
      attendance: attendance,
    );
  }

  factory EventChildCallup.fromJson(Map<String, dynamic> json) {
    final studentId = json['studentId'];
    final displayName = json['displayName'];
    if (studentId is! String || displayName is! String) {
      throw const FormatException('Entrada de hijo inválida en agenda.');
    }
    final callupId =
        json['callupId'] is String ? json['callupId'] as String : null;
    final rsvp = CallupRsvpStatus.tryParse(
      json['rsvp'] is String ? json['rsvp'] as String : null,
    );

    return EventChildCallup(
      studentId: studentId,
      displayName: displayName,
      callupId: callupId,
      rsvp: callupId == null ? null : rsvp,
      attendance: AttendanceMark.tryParse(json['attendanceStatus']),
    );
  }
}

class FamilyAgendaEvent {
  const FamilyAgendaEvent({
    required this.id,
    required this.kind,
    required this.schoolId,
    required this.teamName,
    required this.title,
    required this.startsAtLocalRaw,
    required this.startsAt,
    required this.timeZone,
    required this.location,
    required this.children,
    this.mapUrl,
    this.requiredUniform,
    this.status = EventStatus.scheduled,
    this.scoreLabel,
    this.canCapture = false,
  });

  final String id;
  final EventKind kind;
  final String schoolId;
  final String teamName;
  final String title;
  final String startsAtLocalRaw;
  final SchoolLocalDateTime startsAt;
  final String timeZone;
  final String? location;
  final List<EventChildCallup> children;
  final String? mapUrl;
  final String? requiredUniform;
  final EventStatus status;
  final String? scoreLabel;
  final bool canCapture;

  FamilyAgendaEvent withChildren(List<EventChildCallup> next) {
    return FamilyAgendaEvent(
      id: id,
      kind: kind,
      schoolId: schoolId,
      teamName: teamName,
      title: title,
      startsAtLocalRaw: startsAtLocalRaw,
      startsAt: startsAt,
      timeZone: timeZone,
      location: location,
      children: List<EventChildCallup>.unmodifiable(next),
      mapUrl: mapUrl,
      requiredUniform: requiredUniform,
      status: status,
      scoreLabel: scoreLabel,
      canCapture: canCapture,
    );
  }

  FamilyAgendaEvent updateCallupResponse({
    required String callupId,
    required CallupRsvpStatus nextRsvp,
  }) {
    var changed = false;
    final updatedChildren = children
        .map((child) {
          if (child.callupId == callupId) {
            changed = true;
            return child.copyWith(rsvp: nextRsvp);
          }
          return child;
        })
        .toList(growable: false);
    if (!changed) return this;
    return withChildren(updatedChildren);
  }

  factory FamilyAgendaEvent.fromJson(Map<String, dynamic> json) {
    final id = json['id'];
    final kindRaw = json['kind'];
    final schoolId = json['schoolId'];
    final teamName = json['teamName'];
    final title = json['title'];
    final startsAtRaw = json['startsAtLocal'];
    final timeZone = json['timeZone'];
    final rawChildren = json['children'];

    if (id is! String ||
        kindRaw is! String ||
        schoolId is! String ||
        teamName is! String ||
        title is! String ||
        startsAtRaw is! String ||
        timeZone is! String ||
        rawChildren is! List) {
      throw const FormatException('Evento inválido en /family/agenda.');
    }

    final parsedChildren = rawChildren
        .whereType<Map<String, dynamic>>()
        .map(EventChildCallup.fromJson)
        .toList(growable: false);

    return FamilyAgendaEvent(
      id: id,
      kind: EventKind.parse(kindRaw),
      schoolId: schoolId,
      teamName: teamName,
      title: title,
      startsAtLocalRaw: startsAtRaw,
      startsAt: SchoolLocalDateTime.parse(startsAtRaw),
      timeZone: timeZone,
      location: json['location'] is String ? json['location'] as String : null,
      children: List<EventChildCallup>.unmodifiable(parsedChildren),
      mapUrl: json['mapUrl'] as String?,
      requiredUniform: json['requiredUniform'] as String?,
      status: EventStatus.parse(json['status'] as String?),
      canCapture: json['canCapture'] == true,
      scoreLabel: switch (json['score']) {
        {'ours': final int ours, 'opponent': final int opponent} =>
          '$ours - $opponent',
        _ => null,
      },
    );
  }
}

class FamilyAgendaPage {
  const FamilyAgendaPage({required this.events, required this.nextCursor});

  final List<FamilyAgendaEvent> events;
  final String? nextCursor;

  factory FamilyAgendaPage.fromJson(Map<String, dynamic> json) {
    final rawEvents = json['events'];
    if (rawEvents is! List) {
      throw const FormatException('Lista de eventos inválida.');
    }
    final parsedEvents = rawEvents
        .whereType<Map<String, dynamic>>()
        .map(FamilyAgendaEvent.fromJson)
        .toList(growable: false);

    return FamilyAgendaPage(
      events: List<FamilyAgendaEvent>.unmodifiable(parsedEvents),
      nextCursor:
          json['nextCursor'] is String ? json['nextCursor'] as String : null,
    );
  }
}

class CallupResponseConfirmation {
  const CallupResponseConfirmation({
    required this.callupId,
    required this.rsvp,
    required this.respondedAt,
  });

  final String callupId;
  final CallupRsvpStatus rsvp;
  final DateTime respondedAt;

  factory CallupResponseConfirmation.fromJson(Map<String, dynamic> json) {
    final id = json['callupId'];
    final rsvpRaw = json['rsvp'];
    final respondedAtRaw = json['respondedAt'];
    final parsedRsvp = CallupRsvpStatus.tryParse(
      rsvpRaw is String ? rsvpRaw : null,
    );
    if (id is! String || parsedRsvp == null || respondedAtRaw is! String) {
      throw const FormatException('Confirmación de convocatoria inválida.');
    }
    return CallupResponseConfirmation(
      callupId: id,
      rsvp: parsedRsvp,
      respondedAt: DateTime.parse(respondedAtRaw).toUtc(),
    );
  }
}
