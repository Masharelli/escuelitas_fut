import 'package:flutter/foundation.dart';

class ApiConfig {
  ApiConfig._({required this.baseUri, required this.isRelease});

  final Uri baseUri;
  final bool isRelease;

  static const String _definedBaseUrl = String.fromEnvironment('API_BASE_URL');

  factory ApiConfig.fromEnvironment({
    String? overrideUrl,
    bool? releaseModeOverride,
    TargetPlatform? platformOverride,
  }) {
    final isRelease = releaseModeOverride ?? kReleaseMode;
    final platform = platformOverride ?? defaultTargetPlatform;
    final raw = (overrideUrl ?? _definedBaseUrl).trim();

    if (raw.isEmpty) {
      if (isRelease) {
        throw StateError(
          'Debes definir API_BASE_URL con una URL HTTPS para compilar en modo release.',
        );
      }
      final defaultHost =
          platform == TargetPlatform.android ? '10.0.2.2' : '127.0.0.1';
      return ApiConfig._(
        baseUri: Uri.parse('http://$defaultHost:3000/api/mobile/v1'),
        isRelease: false,
      );
    }

    final normalized =
        raw.endsWith('/') ? raw.substring(0, raw.length - 1) : raw;
    final parsed = Uri.tryParse(normalized);
    if (parsed == null || !parsed.hasScheme || parsed.host.isEmpty) {
      throw ArgumentError('API_BASE_URL no es una URL válida.');
    }

    if (isRelease && parsed.scheme != 'https') {
      throw StateError(
        'API_BASE_URL debe utilizar HTTPS fuera del modo de depuración.',
      );
    }

    if (parsed.scheme != 'https' && parsed.scheme != 'http') {
      throw ArgumentError('Esquema no admitido en API_BASE_URL.');
    }

    return ApiConfig._(baseUri: parsed, isRelease: isRelease);
  }

  Uri resolve(String relativePath, [Map<String, String>? queryParameters]) {
    final cleanRel =
        relativePath.startsWith('/') ? relativePath.substring(1) : relativePath;
    final combinedPath =
        baseUri.path.endsWith('/')
            ? '${baseUri.path}$cleanRel'
            : '${baseUri.path}/$cleanRel';
    return baseUri.replace(
      path: combinedPath,
      queryParameters:
          (queryParameters == null || queryParameters.isEmpty)
              ? null
              : queryParameters,
    );
  }
}
