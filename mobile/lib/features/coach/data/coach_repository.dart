import '../../../core/network/api_client.dart';
import '../../family/data/family_portal_models.dart';

typedef Json = Map<String, dynamic>;

List<Json> coachRows(Json json, String key) => (json[key] as List).cast<Json>();

enum CoachEventKind {
  session('sessions', 'Entrenamientos', 'entrenamiento'),
  match('matches', 'Partidos', 'partido');

  const CoachEventKind(this.resource, this.label, this.singular);
  final String resource;
  final String label;
  final String singular;
}

class CoachRepository {
  const CoachRepository(this.api);
  final MobileApiClient api;

  String _school(String id) => '/schools/${Uri.encodeComponent(id)}';
  String _event(String school, CoachEventKind kind, String id) =>
      '${_school(school)}/${kind.resource}/${Uri.encodeComponent(id)}';

  Future<List<Json>> teams(String school) async =>
      coachRows(await api.getJson('${_school(school)}/coach/teams'), 'teams');

  Future<Json> team(String school, String team) => api.getJson(
    '${_school(school)}/coach/teams/${Uri.encodeComponent(team)}',
  );

  Future<Json> events(
    String school,
    String team,
    CoachEventKind kind,
    String from,
    String until, {
    String? cursor,
  }) => api.getJson(
    '${_school(school)}/${kind.resource}',
    queryParameters: {
      'teamId': team,
      'from': from,
      'until': until,
      if (cursor != null) 'cursor': cursor,
    },
  );

  Future<void> saveEvent(
    String school,
    String team,
    CoachEventKind kind,
    String? id,
    Json body,
  ) async {
    if (id != null) {
      await api.patchJson(_event(school, kind, id), body: body);
    } else {
      await api.postJson(
        '${_school(school)}/${kind.resource}',
        body: body,
        authenticated: true,
        queryParameters: {'teamId': team},
      );
    }
  }

  Future<Json> eventData(
    String school,
    CoachEventKind kind,
    String id,
    String resource,
  ) => api.getJson('${_event(school, kind, id)}/$resource');

  Future<void> saveEventData(
    String school,
    CoachEventKind kind,
    String id,
    String resource,
    Json body,
  ) async {
    await api.putJson('${_event(school, kind, id)}/$resource', body: body);
  }

  Future<void> sendNotice(String school, String team, Json body) async {
    await api.postJson(
      '${_school(school)}/teams/${Uri.encodeComponent(team)}/notices',
      body: body,
      authenticated: true,
    );
  }

  Future<FamilyNotices> notices(String school) async => FamilyNotices.fromJson(
    await api.getJson('${_school(school)}/coach/notices'),
  );

  Future<void> readNotices(String school) async {
    await api.postJson(
      '${_school(school)}/coach/notices/read',
      body: {},
      authenticated: true,
    );
  }

  Future<Json> previewInvitation(String token) => api.postJson(
    '/staff/invitations/preview',
    body: {'token': token},
    authenticated: true,
  );

  Future<Json> acceptInvitation(String token) => api.postJson(
    '/staff/invitations/accept',
    body: {'token': token},
    authenticated: true,
  );
}
