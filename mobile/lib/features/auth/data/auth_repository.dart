import '../../../core/network/api_client.dart';
import 'auth_models.dart';

abstract interface class AuthRepository {
  Future<void> login({required String email, required String password});
  Future<void> register({
    required String name,
    required String email,
    required String password,
  });
  Future<void> requestPasswordReset(String email);
  Future<void> deleteAccount(String password);
  Uri? webPage(String path);
  Future<bool> restoreSession();
  Future<AccountProfile> fetchAccount();
  Future<LogoutResult> logout();
  Future<void> clearLocalSession();
}

class HttpAuthRepository implements AuthRepository {
  const HttpAuthRepository(this._apiClient);

  final MobileApiClient _apiClient;

  @override
  Future<void> login({required String email, required String password}) async {
    final json = await _apiClient.postJson(
      '/auth/login',
      authenticated: false,
      body: <String, dynamic>{'email': email.trim(), 'password': password},
    );
    final tokens = SessionTokenPair.fromJson(json);
    await _apiClient.saveSession(tokens);
  }

  @override
  Future<void> register({
    required String name,
    required String email,
    required String password,
  }) async {
    final json = await _apiClient.postJson(
      '/auth/register',
      body: <String, dynamic>{
        'name': name.trim(),
        'email': email.trim(),
        'password': password,
      },
    );
    await _apiClient.saveSession(SessionTokenPair.fromJson(json));
  }

  @override
  Future<void> requestPasswordReset(String email) => _apiClient.postJson(
    '/auth/password/forgot',
    body: <String, dynamic>{'email': email.trim()},
  );

  @override
  Future<void> deleteAccount(String password) => _apiClient.postJson(
    '/me/deletion-requests',
    authenticated: true,
    body: {'password': password, 'confirm': true},
  );

  @override
  Uri webPage(String path) => _apiClient.config.baseUri.resolve(path);

  @override
  Future<bool> restoreSession() {
    return _apiClient.restoreSession();
  }

  @override
  Future<AccountProfile> fetchAccount() async {
    final json = await _apiClient.getJson('/me', authenticated: true);
    return AccountProfile.fromJson(json);
  }

  @override
  Future<LogoutResult> logout() async {
    final confirmed = await _apiClient.postLogout();
    return LogoutResult(confirmedRemotely: confirmed);
  }

  @override
  Future<void> clearLocalSession() {
    return _apiClient.clearLocalSession();
  }
}
