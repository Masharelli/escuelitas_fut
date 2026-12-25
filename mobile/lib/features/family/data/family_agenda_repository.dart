import '../../../core/network/api_client.dart';
import 'family_agenda_models.dart';

abstract interface class FamilyAgendaRepository {
  Future<FamilyAgendaPage> fetchAgenda({
    required String schoolId,
    required String from,
    required String until,
    String? cursor,
  });

  Future<CallupResponseConfirmation> respondToCallup({
    required String callupId,
    required String schoolId,
    required RsvpDecision decision,
  });
}

class HttpFamilyAgendaRepository implements FamilyAgendaRepository {
  const HttpFamilyAgendaRepository(this._apiClient);

  final MobileApiClient _apiClient;

  @override
  Future<FamilyAgendaPage> fetchAgenda({
    required String schoolId,
    required String from,
    required String until,
    String? cursor,
  }) async {
    final params = <String, String>{
      'schoolId': schoolId,
      'from': from,
      'until': until,
      if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
    };
    final json = await _apiClient.getJson(
      '/family/agenda',
      queryParameters: params,
      authenticated: true,
    );
    return FamilyAgendaPage.fromJson(json);
  }

  @override
  Future<CallupResponseConfirmation> respondToCallup({
    required String callupId,
    required String schoolId,
    required RsvpDecision decision,
  }) async {
    final encodedId = Uri.encodeComponent(callupId);
    final json = await _apiClient.putJson(
      '/family/callups/$encodedId/response',
      authenticated: true,
      body: <String, dynamic>{'schoolId': schoolId, 'rsvp': decision.apiValue},
    );
    return CallupResponseConfirmation.fromJson(json);
  }
}
