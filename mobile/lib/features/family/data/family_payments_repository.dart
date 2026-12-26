import '../../../core/network/api_client.dart';

class FamilyPaymentsRepository {
  const FamilyPaymentsRepository(this.api);
  final MobileApiClient api;

  Future<Uri> checkout(String id, String schoolId) async {
    final result = await api.postJson(
      '/family/charges/${Uri.encodeComponent(id)}/checkout',
      body: {'schoolId': schoolId},
      authenticated: true,
    );
    return _https(result['url']);
  }

  Future<String> chargeStatus(String id, String schoolId) async {
    final result = await api.getJson(
      '/family/charges/${Uri.encodeComponent(id)}/status',
      queryParameters: {'schoolId': schoolId},
    );
    return result['awaitingConfirmation'] == true
        ? 'processing'
        : result['status'] as String;
  }

  Future<Uri> enableAutopay(String id, String schoolId) async {
    final result = await api.postJson(
      _autopayPath(id),
      body: {'schoolId': schoolId, 'consent': true},
      authenticated: true,
    );
    return _https(result['url']);
  }

  Future<String> autopayStatus(String id, String schoolId) async {
    final result = await api.getJson(
      _autopayPath(id),
      queryParameters: {'schoolId': schoolId},
    );
    return result['status'] as String;
  }

  Future<void> disableAutopay(String id, String schoolId) async {
    await api.deleteJson(_autopayPath(id), body: {'schoolId': schoolId});
  }

  String _autopayPath(String id) =>
      '/family/children/${Uri.encodeComponent(id)}/autopay';

  Uri _https(Object? value) {
    final uri = value is String ? Uri.tryParse(value) : null;
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      throw const FormatException('Enlace de pago inválido.');
    }
    return uri;
  }
}
