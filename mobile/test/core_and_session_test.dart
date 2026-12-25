import 'dart:convert';

import 'package:escuelitas_fut/core/config/api_config.dart';
import 'package:escuelitas_fut/core/network/api_client.dart';
import 'package:escuelitas_fut/core/network/api_error.dart';
import 'package:escuelitas_fut/core/storage/secure_token_store.dart';
import 'package:escuelitas_fut/core/time/school_time.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('ApiConfig', () {
    test('usa 10.0.2.2 en Android debug y 127.0.0.1 en iOS debug', () {
      final androidCfg = ApiConfig.fromEnvironment(
        overrideUrl: '',
        releaseModeOverride: false,
        platformOverride: TargetPlatform.android,
      );
      expect(
        androidCfg.baseUri.toString(),
        'http://10.0.2.2:3000/api/mobile/v1',
      );

      final iosCfg = ApiConfig.fromEnvironment(
        overrideUrl: '',
        releaseModeOverride: false,
        platformOverride: TargetPlatform.iOS,
      );
      expect(iosCfg.baseUri.toString(), 'http://127.0.0.1:3000/api/mobile/v1');
    });

    test('rechaza HTTP sin cifrar y URL vacía en modo release', () {
      expect(
        () => ApiConfig.fromEnvironment(
          overrideUrl: '',
          releaseModeOverride: true,
        ),
        throwsStateError,
      );
      expect(
        () => ApiConfig.fromEnvironment(
          overrideUrl: 'http://127.0.0.1:3000/api/mobile/v1',
          releaseModeOverride: true,
        ),
        throwsStateError,
      );

      final prodCfg = ApiConfig.fromEnvironment(
        overrideUrl: 'https://pruebas.escuelitas.example/api/mobile/v1/',
        releaseModeOverride: true,
      );
      expect(
        prodCfg.resolve('/me').toString(),
        'https://pruebas.escuelitas.example/api/mobile/v1/me',
      );
    });
  });

  group('SchoolLocalDateTime', () {
    test(
      'preserva hora civil de la escuela (18:00) sin conversión de zona',
      () {
        final dt = SchoolLocalDateTime.parse('2027-01-09T18:00:00');
        expect(dt.year, 2027);
        expect(dt.month, 1);
        expect(dt.day, 9);
        expect(dt.hour, 18);
        expect(dt.minute, 0);
        expect(dt.timeLabel, '18:00');
        expect(dt.weekdayShort, 'sáb');
        expect(dt.monthShort, 'ene');
        expect(dt.fullSummaryLabel, 'sáb 9 ene · 18:00');
      },
    );
  });

  group('MobileApiClient', () {
    test(
      'serializa renovaciones simultáneas ante múltiples 401 y guarda solo refreshToken',
      () async {
        var refreshCalls = 0;
        var currentAccess = 'expired-access';
        final store = InMemoryTokenStore('refresh-1');
        final now = DateTime.utc(2027, 1, 9, 12);

        final mockHttp = MockClient((request) async {
          if (request.url.path.endsWith('/auth/refresh')) {
            refreshCalls++;
            await Future<void>.delayed(const Duration(milliseconds: 25));
            final body = jsonDecode(request.body) as Map<String, dynamic>;
            expect(body['refreshToken'], 'refresh-1');
            currentAccess = 'fresh-access-2';
            return http.Response(
              jsonEncode(<String, dynamic>{
                'accessToken': currentAccess,
                'refreshToken': 'refresh-2',
                'accessExpiresAt':
                    now.add(const Duration(minutes: 15)).toIso8601String(),
                'refreshExpiresAt':
                    now.add(const Duration(days: 30)).toIso8601String(),
              }),
              200,
            );
          }

          if (request.url.path.endsWith('/me')) {
            final auth = request.headers['Authorization'];
            if (auth != 'Bearer fresh-access-2') {
              return http.Response(
                jsonEncode(<String, dynamic>{
                  'code': 'UNAUTHORIZED',
                  'message': 'Vencido',
                  'requestId': 'req-1',
                }),
                401,
              );
            }
            return http.Response(
              jsonEncode(<String, dynamic>{
                'userId': 'u-1',
                'displayName': 'Paty',
                'schools': <dynamic>[],
              }),
              200,
            );
          }

          return http.Response('Not found', 404);
        });

        final client = MobileApiClient(
          config: ApiConfig.fromEnvironment(
            overrideUrl: 'http://127.0.0.1:3000/api/mobile/v1',
            releaseModeOverride: false,
          ),
          tokenStore: store,
          httpClient: mockHttp,
          clock: () => now,
        );

        await client.saveSession(
          SessionTokenPair(
            accessToken: 'expired-access',
            refreshToken: 'refresh-1',
            accessExpiresAt: now.add(const Duration(minutes: 5)),
            refreshExpiresAt: now.add(const Duration(days: 30)),
          ),
        );

        // El store seguro jamás recibe el accessToken.
        expect(await store.readRefreshToken(), 'refresh-1');

        final results = await Future.wait(<Future<Map<String, dynamic>>>[
          client.getJson('/me'),
          client.getJson('/me'),
          client.getJson('/me'),
        ]);

        expect(refreshCalls, 1);
        expect(await store.readRefreshToken(), 'refresh-2');
        for (final result in results) {
          expect(result['userId'], 'u-1');
        }
      },
    );

    test(
      'nunca repite a ciegas una escritura PUT cuando recibe 401 inesperado',
      () async {
        var putCalls = 0;
        var refreshCalls = 0;
        final now = DateTime.utc(2027, 1, 9, 12);
        final store = InMemoryTokenStore('refresh-1');

        final mockHttp = MockClient((request) async {
          if (request.method == 'PUT') {
            putCalls++;
            return http.Response(
              jsonEncode(<String, dynamic>{
                'code': 'UNAUTHORIZED',
                'message': 'Token revocado',
                'requestId': 'req-put',
              }),
              401,
            );
          }
          if (request.url.path.endsWith('/auth/refresh')) {
            refreshCalls++;
            return http.Response(
              jsonEncode(<String, dynamic>{
                'accessToken': 'fresh-access',
                'refreshToken': 'refresh-2',
                'accessExpiresAt':
                    now.add(const Duration(minutes: 15)).toIso8601String(),
                'refreshExpiresAt':
                    now.add(const Duration(days: 30)).toIso8601String(),
              }),
              200,
            );
          }
          return http.Response('{}', 500);
        });

        final client = MobileApiClient(
          config: ApiConfig.fromEnvironment(
            overrideUrl: 'http://127.0.0.1:3000/api/mobile/v1',
            releaseModeOverride: false,
          ),
          tokenStore: store,
          httpClient: mockHttp,
          clock: () => now,
        );

        await client.saveSession(
          SessionTokenPair(
            accessToken: 'stale-access',
            refreshToken: 'refresh-1',
            accessExpiresAt: now.add(const Duration(minutes: 10)),
            refreshExpiresAt: now.add(const Duration(days: 30)),
          ),
        );

        await expectLater(
          client.putJson(
            '/family/callups/c-1/response',
            body: <String, dynamic>{'schoolId': 'escuela-a', 'rsvp': 'yes'},
          ),
          throwsA(
            isA<ApiException>().having(
              (e) => e.code,
              'code',
              'SESSION_REFRESHED_RETRY',
            ),
          ),
        );

        expect(putCalls, 1);
        expect(refreshCalls, 1);
      },
    );

    test(
      'cierre de sesión sin red borra estado local y lo distingue de revocación confirmada',
      () async {
        final store = InMemoryTokenStore('refresh-offline');
        final offlineHttp = MockClient((_) async {
          throw Exception('Network unreachable');
        });
        final client = MobileApiClient(
          config: ApiConfig.fromEnvironment(
            overrideUrl: 'http://127.0.0.1:3000/api/mobile/v1',
            releaseModeOverride: false,
          ),
          tokenStore: store,
          httpClient: offlineHttp,
        );

        await client.saveSession(
          SessionTokenPair(
            accessToken: 'mem-access',
            refreshToken: 'refresh-offline',
            accessExpiresAt: DateTime.utc(2027, 1, 9, 13),
            refreshExpiresAt: DateTime.utc(2027, 2, 8, 12),
          ),
        );

        final confirmed = await client.postLogout();
        expect(confirmed, isFalse);
        expect(client.hasAccessToken, isFalse);
        expect(await store.readRefreshToken(), isNull);
      },
    );

    test(
      'restaurar sin red o con error 500 conserva la renovación; un 401 la borra',
      () async {
        Future<http.Response> Function() respond =
            () async => throw Exception('Network unreachable');
        final store = InMemoryTokenStore('refresh-1');
        final client = MobileApiClient(
          config: ApiConfig.fromEnvironment(
            overrideUrl: 'http://127.0.0.1:3000/api/mobile/v1',
            releaseModeOverride: false,
          ),
          tokenStore: store,
          httpClient: MockClient((_) => respond()),
        );

        await expectLater(
          client.restoreSession(),
          throwsA(isA<ApiException>()),
        );
        respond = () async => http.Response('{}', 500);
        await expectLater(
          client.restoreSession(),
          throwsA(isA<ApiException>()),
        );
        expect(await store.readRefreshToken(), 'refresh-1');

        respond = () async => http.Response('{}', 401);
        expect(await client.restoreSession(), isFalse);
        expect(await store.readRefreshToken(), isNull);
      },
    );
  });
}
