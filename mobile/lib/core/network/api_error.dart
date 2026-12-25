import 'dart:convert';

import 'package:http/http.dart' as http;

class ApiException implements Exception {
  const ApiException({
    required this.statusCode,
    required this.code,
    required this.message,
    this.requestId,
    this.retryAfterSeconds,
  });

  final int statusCode;
  final String code;
  final String message;
  final String? requestId;
  final int? retryAfterSeconds;

  bool get isUnauthorized => statusCode == 401;
  bool get isForbidden => statusCode == 403;
  bool get isNotFound => statusCode == 404;
  bool get isRateLimited => statusCode == 429;

  factory ApiException.fromResponse(http.Response response) {
    final retryHeader = response.headers['retry-after'];
    final retryAfter = retryHeader != null ? int.tryParse(retryHeader) : null;

    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) {
        final code = decoded['code'];
        final message = decoded['message'];
        final requestId = decoded['requestId'];
        if (code is String && message is String) {
          return ApiException(
            statusCode: response.statusCode,
            code: code,
            message: message,
            requestId: requestId is String ? requestId : null,
            retryAfterSeconds: retryAfter,
          );
        }
      }
    } catch (_) {
      // Ignorar cuerpos no JSON sin registrar información sensible.
    }

    return ApiException(
      statusCode: response.statusCode,
      code: 'HTTP_${response.statusCode}',
      message: _fallbackMessage(response.statusCode),
      retryAfterSeconds: retryAfter,
    );
  }

  factory ApiException.network([String? detail]) {
    return ApiException(
      statusCode: 0,
      code: 'NETWORK_ERROR',
      message:
          detail ??
          'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
    );
  }

  static String _fallbackMessage(int status) {
    switch (status) {
      case 401:
        return 'Tu sesión expiró. Inicia sesión de nuevo.';
      case 403:
        return 'No tienes permiso para realizar esta acción.';
      case 404:
        return 'El recurso solicitado no está disponible.';
      case 422:
        return 'Verifica los datos enviados.';
      case 429:
        return 'Demasiados intentos. Espera un momento antes de reintentar.';
      default:
        return 'Ocurrió un problema en el servidor. Intenta nuevamente.';
    }
  }

  @override
  String toString() => 'ApiException($statusCode, $code)';
}
