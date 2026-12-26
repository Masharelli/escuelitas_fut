import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../config/api_config.dart';
import '../storage/secure_token_store.dart';
import 'api_error.dart';

class SessionTokenPair {
  const SessionTokenPair({
    required this.accessToken,
    required this.refreshToken,
    required this.accessExpiresAt,
    required this.refreshExpiresAt,
  });

  final String accessToken;
  final String refreshToken;
  final DateTime accessExpiresAt;
  final DateTime refreshExpiresAt;

  factory SessionTokenPair.fromJson(Map<String, dynamic> json) {
    final access = json['accessToken'];
    final refresh = json['refreshToken'];
    final accessExp = json['accessExpiresAt'];
    final refreshExp = json['refreshExpiresAt'];
    if (access is! String ||
        access.isEmpty ||
        refresh is! String ||
        refresh.isEmpty ||
        accessExp is! String ||
        refreshExp is! String) {
      throw const FormatException('Respuesta de sesión inválida.');
    }
    return SessionTokenPair(
      accessToken: access,
      refreshToken: refresh,
      accessExpiresAt: DateTime.parse(accessExp).toUtc(),
      refreshExpiresAt: DateTime.parse(refreshExp).toUtc(),
    );
  }
}

/// Cliente HTTP común para `/api/mobile/v1`:
/// - Mantiene `accessToken` solo en memoria y `refreshToken` en `TokenStore` seguro.
/// - Serializa las renovaciones concurrentes para no disparar falsa reutilización.
/// - Ante un 401 en lectura (`GET`), renueva una sola vez y reintenta la lectura.
/// - Nunca repite a ciegas una escritura (`POST`/`PUT`) tras recibir un 401.
class MobileApiClient {
  MobileApiClient({
    required this.config,
    required TokenStore tokenStore,
    http.Client? httpClient,
    DateTime Function()? clock,
    this.onSessionInvalidated,
  }) : _tokenStore = tokenStore,
       _http = httpClient ?? http.Client(),
       _clock = clock ?? (() => DateTime.now().toUtc());

  final ApiConfig config;
  final TokenStore _tokenStore;
  final http.Client _http;
  final DateTime Function() _clock;
  final VoidCallback? onSessionInvalidated;

  String? _accessToken;
  DateTime? _accessExpiresAt;
  int _authEpoch = 0;
  Future<bool>? _inFlightRefresh;

  bool get hasAccessToken => _accessToken != null;
  int get authEpoch => _authEpoch;

  Future<void> saveSession(SessionTokenPair pair) async {
    _accessToken = pair.accessToken;
    _accessExpiresAt = pair.accessExpiresAt;
    await _tokenStore.writeRefreshToken(pair.refreshToken);
  }

  /// Limpia memoria y almacenamiento seguro incrementando la época de sesión
  /// para descartar renovaciones o respuestas en curso de la cuenta previa.
  Future<void> clearLocalSession() async {
    _authEpoch++;
    _accessToken = null;
    _accessExpiresAt = null;
    _inFlightRefresh = null;
    await _tokenStore.clearRefreshToken();
  }

  /// Restaura la sesión consumiendo la renovación almacenada si existe.
  /// Devuelve `false` solo si no hay sesión; si el servidor no respondió y la
  /// renovación sigue guardada, lanza un error de red para poder reintentar.
  Future<bool> restoreSession() async {
    final storedRefresh = await _tokenStore.readRefreshToken();
    if (storedRefresh == null || storedRefresh.isEmpty) {
      return false;
    }
    if (await refreshOnce(notifyInvalidation: false)) return true;
    if (await _tokenStore.readRefreshToken() != null) {
      throw ApiException.network();
    }
    return false;
  }

  /// Serializa todas las solicitudes simultáneas de renovación en una sola llamada HTTP.
  Future<bool> refreshOnce({bool notifyInvalidation = true}) {
    final active = _inFlightRefresh;
    if (active != null) return active;

    final capturedEpoch = _authEpoch;
    final future = _performRefresh(
      capturedEpoch: capturedEpoch,
      notifyInvalidation: notifyInvalidation,
    );
    _inFlightRefresh = future;
    future.whenComplete(() {
      if (identical(_inFlightRefresh, future)) {
        _inFlightRefresh = null;
      }
    });
    return future;
  }

  Future<bool> _performRefresh({
    required int capturedEpoch,
    required bool notifyInvalidation,
  }) async {
    final refreshToken = await _tokenStore.readRefreshToken();
    if (refreshToken == null || refreshToken.isEmpty) {
      await _invalidateIfSameEpoch(capturedEpoch, notifyInvalidation);
      return false;
    }

    http.Response response;
    try {
      response = await _http
          .post(
            config.resolve('/auth/refresh'),
            headers: const <String, String>{
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
            body: jsonEncode(<String, String>{'refreshToken': refreshToken}),
          )
          .timeout(const Duration(seconds: 15));
    } catch (_) {
      // Fallo de red temporal: conservar el refreshToken seguro para poder reintentar.
      return false;
    }

    if (capturedEpoch != _authEpoch) {
      return false;
    }

    if (response.statusCode == 200) {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) {
        final pair = SessionTokenPair.fromJson(decoded);
        await saveSession(pair);
        return true;
      }
    }

    if (response.statusCode == 401 || response.statusCode == 422) {
      await _invalidateIfSameEpoch(capturedEpoch, notifyInvalidation);
    }
    return false;
  }

  Future<void> _invalidateIfSameEpoch(int capturedEpoch, bool notify) async {
    if (capturedEpoch != _authEpoch) return;
    await clearLocalSession();
    if (notify) {
      onSessionInvalidated?.call();
    }
  }

  bool get _isAccessExpiredLocally {
    final expiresAt = _accessExpiresAt;
    if (_accessToken == null || expiresAt == null) return true;
    return !_clock().isBefore(expiresAt.subtract(const Duration(seconds: 10)));
  }

  Future<Map<String, dynamic>> getJson(
    String path, {
    Map<String, String>? queryParameters,
    bool authenticated = true,
  }) async {
    if (authenticated && _isAccessExpiredLocally) {
      final refreshed = await refreshOnce();
      if (!refreshed && _accessToken == null) {
        throw const ApiException(
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Tu sesión expiró. Inicia sesión de nuevo.',
        );
      }
    }

    final capturedEpoch = _authEpoch;
    var response = await _send(
      method: 'GET',
      uri: config.resolve(path, queryParameters),
      authenticated: authenticated,
    );

    if (authenticated && response.statusCode == 401) {
      final refreshed = await refreshOnce();
      if (refreshed && capturedEpoch == _authEpoch) {
        response = await _send(
          method: 'GET',
          uri: config.resolve(path, queryParameters),
          authenticated: true,
        );
        if (response.statusCode == 401) {
          await _invalidateIfSameEpoch(capturedEpoch, true);
        }
      }
    }

    return _decodeObject(response);
  }

  Future<Map<String, dynamic>> deleteJson(
    String path, {
    required Map<String, dynamic> body,
  }) => _sendWriteJson(
    method: 'DELETE',
    path: path,
    body: body,
    authenticated: true,
  );

  Future<Map<String, dynamic>> postJson(
    String path, {
    required Map<String, dynamic> body,
    bool authenticated = false,
    Map<String, String>? queryParameters,
  }) async {
    return _sendWriteJson(
      method: 'POST',
      path: path,
      queryParameters: queryParameters,
      body: body,
      authenticated: authenticated,
    );
  }

  Future<Map<String, dynamic>> patchJson(
    String path, {
    required Map<String, dynamic> body,
    bool authenticated = true,
  }) async {
    return _sendWriteJson(
      method: 'PATCH',
      path: path,
      body: body,
      authenticated: authenticated,
    );
  }

  Future<Map<String, dynamic>> putJson(
    String path, {
    required Map<String, dynamic> body,
    bool authenticated = true,
  }) async {
    return _sendWriteJson(
      method: 'PUT',
      path: path,
      body: body,
      authenticated: authenticated,
    );
  }

  /// Cierra sesión de forma segura: intenta revocar remotamente con el refreshToken
  /// actual y SIEMPRE borra memoria y almacenamiento local, distinguiendo si el
  /// servidor confirmó la revocación o si fue un cierre local sin red.
  Future<bool> postLogout() async {
    final refreshToken = await _tokenStore.readRefreshToken();
    await clearLocalSession();
    if (refreshToken == null || refreshToken.isEmpty) {
      return true;
    }

    try {
      final response = await _http
          .post(
            config.resolve('/auth/logout'),
            headers: const <String, String>{
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
            body: jsonEncode(<String, String>{'refreshToken': refreshToken}),
          )
          .timeout(const Duration(seconds: 10));
      return response.statusCode == 204;
    } catch (_) {
      return false;
    }
  }

  Future<Map<String, dynamic>> _sendWriteJson({
    required String method,
    required String path,
    required Map<String, dynamic> body,
    required bool authenticated,
    Map<String, String>? queryParameters,
  }) async {
    if (authenticated && _isAccessExpiredLocally) {
      final refreshed = await refreshOnce();
      if (!refreshed && _accessToken == null) {
        throw const ApiException(
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Tu sesión expiró. Inicia sesión de nuevo.',
        );
      }
    }

    final capturedEpoch = _authEpoch;
    final response = await _send(
      method: method,
      uri: config.resolve(path, queryParameters),
      authenticated: authenticated,
      body: body,
    );

    // Nunca repetir a ciegas una escritura ante 401: renovar sesión una vez y pedir confirmación explícita.
    if (authenticated && response.statusCode == 401) {
      final refreshed = await refreshOnce();
      if (refreshed && capturedEpoch == _authEpoch) {
        throw const ApiException(
          statusCode: 401,
          code: 'SESSION_REFRESHED_RETRY',
          message:
              'Renovamos tu sesión. Vuelve a tocar para confirmar tu cambio.',
        );
      }
      throw ApiException.fromResponse(response);
    }

    return _decodeObject(response);
  }

  Future<http.Response> _send({
    required String method,
    required Uri uri,
    required bool authenticated,
    Map<String, dynamic>? body,
  }) async {
    final headers = <String, String>{'Accept': 'application/json'};
    if (body != null) {
      headers['Content-Type'] = 'application/json';
    }
    if (authenticated) {
      final token = _accessToken;
      if (token == null || token.isEmpty) {
        throw const ApiException(
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Inicia sesión para continuar.',
        );
      }
      headers['Authorization'] = 'Bearer $token';
    }

    try {
      final encoded = body != null ? jsonEncode(body) : null;
      switch (method) {
        case 'GET':
          return await _http
              .get(uri, headers: headers)
              .timeout(const Duration(seconds: 15));
        case 'POST':
          return await _http
              .post(uri, headers: headers, body: encoded)
              .timeout(const Duration(seconds: 15));
        case 'DELETE':
          return await _http
              .delete(uri, headers: headers, body: encoded)
              .timeout(const Duration(seconds: 15));
        case 'PATCH':
          return await _http
              .patch(uri, headers: headers, body: encoded)
              .timeout(const Duration(seconds: 15));
        case 'PUT':
          return await _http
              .put(uri, headers: headers, body: encoded)
              .timeout(const Duration(seconds: 15));
        default:
          throw UnsupportedError('Método HTTP no soportado: $method');
      }
    } on ApiException {
      rethrow;
    } catch (_) {
      throw ApiException.network();
    }
  }

  Map<String, dynamic> _decodeObject(http.Response response) {
    if (response.statusCode == 204) return const <String, dynamic>{};
    if (response.statusCode >= 200 && response.statusCode < 300) {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) {
        return decoded;
      }
      throw const ApiException(
        statusCode: 500,
        code: 'INVALID_SERVER_RESPONSE',
        message: 'Respuesta inesperada del servidor.',
      );
    }
    throw ApiException.fromResponse(response);
  }
}
