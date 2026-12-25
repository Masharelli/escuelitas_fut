import '../../../core/network/api_client.dart';
import 'family_portal_models.dart';

abstract interface class FamilyPortalRepository {
  Future<FamilyHome> fetchHome(String schoolId);
  Future<ChildDetail> fetchChild(String studentId);
  Future<FamilyCharges> fetchCharges(String schoolId);
  Future<List<Competition>> fetchStandings(String schoolId);
  Future<FamilyNotices> fetchNotices(String schoolId);
  Future<void> markNoticesRead(String schoolId);
  Future<String> fetchImageUrl(String filename);
  Future<InvitationPreview> previewInvitation(String token);
  Future<({String studentId, String schoolId})> acceptInvitation(String token);
}

class HttpFamilyPortalRepository implements FamilyPortalRepository {
  const HttpFamilyPortalRepository(this._api);

  final MobileApiClient _api;

  Future<Json> _get(String path, String schoolId) => _api.getJson(
    path,
    queryParameters: <String, String>{'schoolId': schoolId},
  );

  @override
  Future<FamilyHome> fetchHome(String schoolId) async =>
      FamilyHome.fromJson(await _get('/family/home', schoolId));

  @override
  Future<ChildDetail> fetchChild(String studentId) async =>
      ChildDetail.fromJson(
        await _api.getJson(
          '/family/children/${Uri.encodeComponent(studentId)}',
        ),
      );

  @override
  Future<FamilyCharges> fetchCharges(String schoolId) async =>
      FamilyCharges.fromJson(await _get('/family/charges', schoolId));

  @override
  Future<List<Competition>> fetchStandings(String schoolId) async =>
      Competition.listFromJson(await _get('/family/standings', schoolId));

  @override
  Future<FamilyNotices> fetchNotices(String schoolId) async =>
      FamilyNotices.fromJson(await _get('/notifications', schoolId));

  @override
  Future<void> markNoticesRead(String schoolId) => _api.postJson(
    '/notifications/read',
    authenticated: true,
    body: <String, dynamic>{'schoolId': schoolId},
  );

  @override
  Future<String> fetchImageUrl(String filename) async =>
      (await _api.getJson('/images/${Uri.encodeComponent(filename)}'))['url']
          as String;

  @override
  Future<InvitationPreview> previewInvitation(String token) async =>
      InvitationPreview.fromJson(
        await _api.postJson(
          '/family/invitations/preview',
          body: <String, dynamic>{'token': token},
        ),
      );

  @override
  Future<({String studentId, String schoolId})> acceptInvitation(
    String token,
  ) async {
    final json = await _api.postJson(
      '/family/invitations/accept',
      authenticated: true,
      body: <String, dynamic>{'token': token},
    );
    return (
      studentId: json['studentId'] as String,
      schoolId: json['schoolId'] as String,
    );
  }
}
