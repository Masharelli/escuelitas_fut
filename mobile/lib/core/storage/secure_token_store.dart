import 'package:flutter_secure_storage/flutter_secure_storage.dart';

abstract interface class TokenStore {
  Future<String?> readRefreshToken();
  Future<void> writeRefreshToken(String refreshToken);
  Future<void> clearRefreshToken();
}

/// Respaldado por Keychain en iOS (`first_unlock_this_device`) y Android Keystore.
/// El `accessToken` nunca toca este almacenamiento; vive únicamente en memoria.
class FlutterSecureTokenStore implements TokenStore {
  FlutterSecureTokenStore({FlutterSecureStorage? storage})
    : _storage =
          storage ??
          const FlutterSecureStorage(
            aOptions: AndroidOptions(encryptedSharedPreferences: true),
            iOptions: IOSOptions(
              accessibility: KeychainAccessibility.first_unlock_this_device,
            ),
          );

  static const String _refreshKey = 'escuelitas_fut.mobile.refresh_token.v1';

  final FlutterSecureStorage _storage;

  @override
  Future<String?> readRefreshToken() async {
    final value = await _storage.read(key: _refreshKey);
    if (value == null || value.trim().isEmpty) return null;
    return value;
  }

  @override
  Future<void> writeRefreshToken(String refreshToken) async {
    await _storage.write(key: _refreshKey, value: refreshToken);
  }

  @override
  Future<void> clearRefreshToken() async {
    await _storage.delete(key: _refreshKey);
  }
}

class InMemoryTokenStore implements TokenStore {
  InMemoryTokenStore([this._refreshToken]);

  String? _refreshToken;

  @override
  Future<String?> readRefreshToken() async => _refreshToken;

  @override
  Future<void> writeRefreshToken(String refreshToken) async {
    _refreshToken = refreshToken;
  }

  @override
  Future<void> clearRefreshToken() async {
    _refreshToken = null;
  }
}
