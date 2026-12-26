import 'dart:convert';
import 'dart:io';

import 'package:escuelitas_fut/app/app.dart';
import 'package:escuelitas_fut/app/session_controller.dart';
import 'package:escuelitas_fut/core/config/api_config.dart';
import 'package:escuelitas_fut/core/network/api_client.dart';
import 'package:escuelitas_fut/core/storage/secure_token_store.dart';
import 'package:escuelitas_fut/features/auth/data/auth_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_models.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_portal_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/io_client.dart';

const _qaOrigin = String.fromEnvironment(
  'QA_ORIGIN',
  defaultValue: 'http://127.0.0.1:3000',
);

const bool _runLiveE2e = bool.fromEnvironment('RUN_LIVE_E2E');

void main() {
  testWidgets(
    'Recorrido integral real Flutter <-> Next.js Web (/padres/agenda) + PostgreSQL local',
    (WidgetTester tester) async {
      if (!_runLiveE2e) {
        return;
      }

      final origin = Uri.parse(_qaOrigin);
      expect(
        origin.host,
        isIn(['127.0.0.1', 'localhost', '::1']),
        reason: 'El recorrido solo puede usar cuentas y datos locales de QA.',
      );

      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      // Habilitar sockets HTTP reales dentro de flutter_test para hablar con next dev local.
      final previousOverrides = HttpOverrides.current;
      HttpOverrides.global = null;
      final rawIoClient = HttpClient();
      final flutterHttpClient = IOClient(rawIoClient);
      final webSession = _NextWebSessionClient(_qaOrigin);

      try {
        final scenarioFile = File('../.local/mobile-qa-scenario.json');
        expect(
          scenarioFile.existsSync(),
          isTrue,
          reason: 'Ejecuta primero npm run db:seed-mobile-qa',
        );
        final scenario =
            jsonDecode(scenarioFile.readAsStringSync()) as Map<String, dynamic>;
        final password = scenario['password'] as String;
        final ids = scenario['ids'] as Map<String, dynamic>;
        final schoolAId = ids['schoolA'] as String;
        final schoolBId = ids['schoolB'] as String;
        final callupAlexId = ids['callupAlexMain'] as String;
        final callupSamId = ids['callupSamMain'] as String;

        // 1. Iniciar sesión en la WEB real (NextAuth v5) con la misma cuenta tutor.qa@escuelitas.test
        final initialWebHtml = await tester.runAsync(() async {
          await webSession.loginWithCredentials(
            email: 'tutor.qa@escuelitas.test',
            password: password,
          );
          webSession.setCookie('family_school', schoolAId);
          return webSession.getHtml('/padres/agenda');
        });
        expect(initialWebHtml, isNotNull);
        expect(initialWebHtml!, contains('Club Sol'));
        expect(
          _extractWebRsvpStatusForStudent(initialWebHtml, 'Alex'),
          'Por confirmar',
        );
        expect(
          _extractWebRsvpStatusForStudent(initialWebHtml, 'Sam'),
          'Por confirmar',
        );

        // 2. Arrancar Flutter contra el mismo servidor que la web
        final apiConfig = ApiConfig.fromEnvironment(
          overrideUrl: '$_qaOrigin/api/mobile/v1',
          releaseModeOverride: false,
        );
        final tokenStore = InMemoryTokenStore();
        late final SessionController session;
        final apiClient = MobileApiClient(
          config: apiConfig,
          tokenStore: tokenStore,
          httpClient: flutterHttpClient,
          onSessionInvalidated: () => session.handleRemoteInvalidation(),
        );
        final authRepo = HttpAuthRepository(apiClient);
        final agendaRepo = HttpFamilyAgendaRepository(apiClient);
        session = SessionController(authRepository: authRepo);

        await tester.runAsync(() => session.bootstrap());
        await tester.pumpWidget(
          EscuelitasFutApp(
            sessionController: session,
            familyAgendaRepository: agendaRepo,
            familyPortalRepository: HttpFamilyPortalRepository(apiClient),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Iniciar sesión'), findsOneWidget);

        await tester.enterText(
          find.byKey(const Key('login-email-field')),
          'tutor.qa@escuelitas.test',
        );
        await tester.enterText(
          find.byKey(const Key('login-password-field')),
          password,
        );
        await tester.tap(find.byKey(const Key('login-submit-button')));
        await _pumpUntilSettledWithRealIo(tester);

        // Seleccionar Academia Águilas QA si no está activa
        if (session.activeSchoolId != schoolAId) {
          await tester.tap(find.byKey(const Key('context-switcher-button')));
          await tester.pumpAndSettle();
          await tester.tap(find.byKey(Key('school-option-$schoolAId')));
          await _pumpUntilSettledWithRealIo(tester);
        }

        expect(find.text('Academia Águilas QA'), findsWidgets);

        // 2b. Portal familiar de M3 con los datos reales del servidor
        Future<void> open(Finder target) async {
          await tester.ensureVisible(target);
          await tester.tap(target);
          await _pumpUntilSettledWithRealIo(tester);
        }

        expect(find.text('Mensualidad vigente QA'), findsOneWidget);
        await open(find.byKey(const Key('tab-/padres/pagos')));
        expect(find.text(r'$650.00'), findsWidgets);
        await open(find.byKey(const Key('tab-/padres/hijos')));
        await open(find.byKey(Key('child-card-${ids['studentAlex']}')));
        expect(find.text('Estadísticas'), findsOneWidget);
        expect(find.textContaining('null'), findsNothing);
        await open(find.byKey(const Key('notices-button')));
        await tester.scrollUntilVisible(
          find.text('Llegar 20 minutos antes'),
          140,
          scrollable: find.byType(Scrollable).first,
        );
        expect(find.text('Llegar 20 minutos antes'), findsOneWidget);
        await open(find.byKey(const Key('tab-/padres/agenda')));
        await tester.scrollUntilVisible(
          find.text('vs. Club Sol'),
          160,
          scrollable: find.byType(Scrollable).first,
        );
        expect(find.text('vs. Club Sol'), findsOneWidget);
        expect(find.text('18:00 · Cancha 2'), findsOneWidget);

        // 3. Responder "Asistirá" (Sí) en Flutter SOLO por Alex
        final alexYesFinder = find.byKey(Key('rsvp-yes-$callupAlexId'));
        await tester.ensureVisible(alexYesFinder);
        await tester.pumpAndSettle();
        await tester.tap(alexYesFinder);
        await _pumpUntilSettledWithRealIo(tester);

        expect(
          find.descendant(
            of: find.byKey(Key('rsvp-status-$callupAlexId')),
            matching: find.text('Asistencia confirmada'),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: find.byKey(Key('rsvp-status-$callupSamId')),
            matching: find.text('Por confirmar'),
          ),
          findsOneWidget,
        );

        await tester.scrollUntilVisible(
          find.text('Sin convocatoria'),
          160,
          scrollable: find.byType(Scrollable).first,
        );
        expect(find.text('Sin convocatoria'), findsOneWidget);

        // 4. Actualizar /padres/agenda en la WEB real y comprobar que Alex aparece confirmado y Sam pendiente
        final webAfterFlutterYes = await tester.runAsync(
          () => webSession.getHtml('/padres/agenda'),
        );
        expect(webAfterFlutterYes, isNotNull);
        expect(
          _extractWebRsvpStatusForStudent(webAfterFlutterYes!, 'Alex'),
          'Asistencia confirmada',
        );
        expect(
          _extractWebRsvpStatusForStudent(webAfterFlutterYes, 'Sam'),
          'Por confirmar',
        );

        // 5. Responder "No asistirá" (No) desde el formulario real de la WEB (/padres/agenda)
        await tester.runAsync(
          () => webSession.submitWebCallupResponse(
            agendaHtml: webAfterFlutterYes,
            callupId: callupAlexId,
            rsvp: 'no',
          ),
        );

        final webAfterWebNo = await tester.runAsync(
          () => webSession.getHtml('/padres/agenda'),
        );
        expect(
          _extractWebRsvpStatusForStudent(webAfterWebNo!, 'Alex'),
          'No asistirá',
        );
        expect(
          _extractWebRsvpStatusForStudent(webAfterWebNo, 'Sam'),
          'Por confirmar',
        );

        // 6. Refrescar Flutter con el botón de actualizar agenda y confirmar sincronización
        await tester.drag(find.byType(Scrollable).first, const Offset(0, 5000));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('agenda-refresh-button')));
        await _pumpUntilSettledWithRealIo(tester);

        await tester.scrollUntilVisible(
          find.byKey(Key('rsvp-status-$callupAlexId')),
          160,
          scrollable: find.byType(Scrollable).first,
        );
        expect(
          find.descendant(
            of: find.byKey(Key('rsvp-status-$callupAlexId')),
            matching: find.text('No asistirá'),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: find.byKey(Key('rsvp-status-$callupSamId')),
            matching: find.text('Por confirmar'),
          ),
          findsOneWidget,
        );

        // 7. Cambiar a Escuela B y a Todas las escuelas en Flutter + probar renovación real
        await tester.tap(find.byKey(const Key('context-switcher-button')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(Key('school-option-$schoolBId')));
        await _pumpUntilSettledWithRealIo(tester);
        expect(find.text('vs. Leones del Sur'), findsOneWidget);
        expect(find.text('vs. Club Sol'), findsNothing);

        final refreshedOk = await tester.runAsync(
          () => apiClient.refreshOnce(),
        );
        expect(refreshedOk, isTrue);

        // 8. Verificar que el tutor ajeno NO puede leer ni cambiar la convocatoria de Alex en el servidor vivo
        final alienStore = InMemoryTokenStore();
        final alienClient = MobileApiClient(
          config: apiConfig,
          tokenStore: alienStore,
          httpClient: flutterHttpClient,
        );
        final alienAuth = HttpAuthRepository(alienClient);
        final alienAgendaRepo = HttpFamilyAgendaRepository(alienClient);

        await tester.runAsync(() async {
          await alienAuth.login(
            email: 'ajeno.qa@escuelitas.test',
            password: password,
          );
          final alienAgenda = await alienAgendaRepo.fetchAgenda(
            schoolId: schoolAId,
            from:
                (scenario['window'] as Map<String, dynamic>)['from'] as String,
            until:
                (scenario['window'] as Map<String, dynamic>)['until'] as String,
          );
          expect(
            alienAgenda.events.any((e) => e.title == 'vs. Club Sol'),
            isFalse,
          );

          Object? caught;
          try {
            await alienAgendaRepo.respondToCallup(
              callupId: callupAlexId,
              schoolId: schoolAId,
              decision: RsvpDecision.yes,
            );
          } catch (e) {
            caught = e;
          }
          expect(caught.toString(), contains('404'));
          await alienAuth.logout();
        });

        // Confirmar que tras el intento ajeno, Alex sigue en "No asistirá" y Sam en "Por confirmar"
        final finalWebHtml = await tester.runAsync(
          () => webSession.getHtml('/padres/agenda'),
        );
        expect(
          _extractWebRsvpStatusForStudent(finalWebHtml!, 'Alex'),
          'No asistirá',
        );
        expect(
          _extractWebRsvpStatusForStudent(finalWebHtml, 'Sam'),
          'Por confirmar',
        );

        // 9. Cerrar sesión en Flutter
        await tester.tap(find.byKey(const Key('account-button')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('logout-button')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('confirm-logout-button')));
        await _pumpUntilSettledWithRealIo(tester);
        expect(find.text('Iniciar sesión'), findsOneWidget);

        // 9b. Una cuenta sin escuelas acepta la invitación vigente y abre al hijo
        await tester.enterText(
          find.byKey(const Key('login-email-field')),
          'nuevo.qa@escuelitas.test',
        );
        await tester.enterText(
          find.byKey(const Key('login-password-field')),
          password,
        );
        await open(find.byKey(const Key('login-submit-button')));
        await open(find.byKey(const Key('no-access-invitation-button')));
        await tester.enterText(
          find.byKey(const Key('invitation-link-field')),
          '$_qaOrigin/invitacion/qa-inv-vigente-0001',
        );
        await open(find.byKey(const Key('invitation-open-button')));
        await _waitFor(
          tester,
          find.byKey(const Key('invitation-accept-button')),
        );
        await open(find.byKey(const Key('invitation-accept-button')));
        await _waitFor(tester, find.text('Estadísticas'));
        expect(session.activeSchoolId, schoolAId);
        expect(find.text('Estadísticas'), findsOneWidget);
        await open(find.byKey(const Key('account-button')));
        await open(find.byKey(const Key('logout-button')));
        await open(find.byKey(const Key('confirm-logout-button')));

        // 10. El límite por cuenta (8) se respeta aunque los intentos lleguen en paralelo
        final loginStatuses = await tester.runAsync(() {
          final stamp = DateTime.now().microsecondsSinceEpoch;
          return Future.wait(
            List<Future<int>>.generate(20, (i) async {
              final res = await flutterHttpClient.post(
                apiConfig.resolve('/auth/login'),
                headers: <String, String>{
                  'Content-Type': 'application/json',
                  'X-Forwarded-For': '10.99.0.$i',
                },
                body: jsonEncode(<String, String>{
                  'email': 'carrera.$stamp@escuelitas.test',
                  'password': 'incorrecta',
                }),
              );
              return res.statusCode;
            }),
          );
        });
        expect(loginStatuses!.where((status) => status == 401), hasLength(8));
        expect(loginStatuses.where((status) => status == 429), hasLength(12));
      } finally {
        flutterHttpClient.close();
        webSession.close();
        HttpOverrides.global = previousOverrides;
      }
    },
  );
}

/// Para acciones sin indicador giratorio: espera el resultado visible.
Future<void> _waitFor(WidgetTester tester, Finder finder) async {
  for (var i = 0; i < 100 && finder.evaluate().isEmpty; i++) {
    await _pumpUntilSettledWithRealIo(tester);
  }
  expect(finder, findsOneWidget);
}

Future<void> _pumpUntilSettledWithRealIo(WidgetTester tester) async {
  await tester.pump();
  var idleCycles = 0;
  for (var i = 0; i < 60; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    await tester.pump(const Duration(milliseconds: 50));
    if (find.byType(CircularProgressIndicator).evaluate().isEmpty) {
      idleCycles++;
      if (idleCycles >= 3) break;
    } else {
      idleCycles = 0;
    }
  }
  await tester.pumpAndSettle();
}

String _extractWebRsvpStatusForStudent(String html, String studentFirstName) {
  final marker = 'aria-label="Asistencia de $studentFirstName"';
  final start = html.indexOf(marker);
  if (start == -1) {
    throw StateError(
      'No se encontró el bloque RSVP de $studentFirstName en HTML',
    );
  }
  final end = html.indexOf('</form>', start);
  final formHtml = html.substring(start, end == -1 ? html.length : end);
  for (final label in const <String>[
    'Por confirmar',
    'Asistencia confirmada',
    'No asistirá',
  ]) {
    if (formHtml.contains('>$label<')) {
      return label;
    }
  }
  throw StateError(
    'Estado RSVP no reconocido en formulario de $studentFirstName',
  );
}

class _NextWebSessionClient {
  _NextWebSessionClient(this.baseUrl);

  final String baseUrl;
  final HttpClient _client = HttpClient();
  final Map<String, String> _cookies = <String, String>{};

  void setCookie(String name, String value) {
    _cookies[name] = value;
  }

  void close() {
    _client.close(force: true);
  }

  Future<void> loginWithCredentials({
    required String email,
    required String password,
  }) async {
    final csrfRes = await _request('GET', '/api/auth/csrf');
    final csrfJson = jsonDecode(csrfRes.body) as Map<String, dynamic>;
    final csrfToken = csrfJson['csrfToken'] as String;

    final body =
        Uri(
          queryParameters: <String, String>{
            'email': email,
            'password': password,
            'csrfToken': csrfToken,
            'callbackUrl': '$baseUrl/padres/agenda',
          },
        ).query;

    await _request(
      'POST',
      '/api/auth/callback/credentials',
      contentType: 'application/x-www-form-urlencoded',
      body: body,
      extraHeaders: <String, String>{
        'Origin': baseUrl,
        'Referer': '$baseUrl/login',
      },
    );

    final hasSession = _cookies.keys.any((k) => k.contains('session-token'));
    if (!hasSession) {
      throw StateError('No se obtuvo cookie de sesión web NextAuth.');
    }
  }

  Future<String> getHtml(String path) async {
    var currentPath = path;
    for (var hops = 0; hops < 5; hops++) {
      final res = await _request('GET', currentPath);
      if (res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.location != null) {
        final nextUri = Uri.parse(baseUrl).resolve(res.location!);
        currentPath =
            nextUri.hasQuery
                ? '${nextUri.path}?${nextUri.query}'
                : nextUri.path;
        continue;
      }
      if (res.statusCode != 200) {
        throw StateError('GET $currentPath devolvió ${res.statusCode}');
      }
      return res.body;
    }
    throw StateError('Demasiadas redirecciones en $path');
  }

  Future<void> submitWebCallupResponse({
    required String agendaHtml,
    required String callupId,
    required String rsvp,
  }) async {
    final callupMarker = 'name="callupId" value="$callupId"';
    final idx = agendaHtml.indexOf(callupMarker);
    if (idx == -1) {
      throw StateError('No se halló callupId=$callupId en /padres/agenda');
    }
    final formStart = agendaHtml.lastIndexOf('<form', idx);
    final formEnd = agendaHtml.indexOf('</form>', idx);
    final formSlice = agendaHtml.substring(formStart, formEnd);

    final hiddenRegex = RegExp(
      // `$ACTION_ID_…` se emite sin atributo value.
      r'<input[^>]*type="hidden"[^>]*name="([^"]+)"(?:[^>]*value="([^"]*)")?',
    );
    final fields = <MapEntry<String, String>>[];
    for (final match in hiddenRegex.allMatches(formSlice)) {
      final name = match.group(1)!;
      final value = match.group(2) ?? '';
      if (name != 'callupId') {
        fields.add(MapEntry<String, String>(name, value));
      }
    }
    fields.add(MapEntry<String, String>('callupId', callupId));
    fields.add(MapEntry<String, String>('rsvp', rsvp));

    // El formulario de React es multipart/form-data: sin JavaScript, Next.js no
    // ejecuta la acción de servidor si llega como urlencoded.
    const boundary = '----escuelitas-qa-boundary';
    final multipart = StringBuffer();
    for (final field in fields) {
      multipart.write(
        '--$boundary\r\n'
        'Content-Disposition: form-data; name="${field.key}"\r\n\r\n'
        '${field.value}\r\n',
      );
    }
    multipart.write('--$boundary--\r\n');

    final res = await _request(
      'POST',
      '/padres/agenda',
      contentType: 'multipart/form-data; boundary=$boundary',
      body: multipart.toString(),
      extraHeaders: <String, String>{
        'Origin': baseUrl,
        'Referer': '$baseUrl/padres/agenda',
      },
    );
    if (res.statusCode >= 400) {
      throw StateError(
        'Server Action /padres/agenda falló con HTTP ${res.statusCode}',
      );
    }
  }

  Future<_RawHttpResult> _request(
    String method,
    String path, {
    String? contentType,
    String? body,
    Map<String, String>? extraHeaders,
  }) async {
    final uri = Uri.parse('$baseUrl$path');
    final req = await _client.openUrl(method, uri);
    req.followRedirects = false;
    if (_cookies.isNotEmpty) {
      req.headers.set(
        HttpHeaders.cookieHeader,
        _cookies.entries.map((e) => '${e.key}=${e.value}').join('; '),
      );
    }
    if (contentType != null) {
      req.headers.set(HttpHeaders.contentTypeHeader, contentType);
    }
    if (extraHeaders != null) {
      extraHeaders.forEach(req.headers.set);
    }
    if (body != null) {
      final bytes = utf8.encode(body);
      req.contentLength = bytes.length;
      req.add(bytes);
    }
    final res = await req.close();
    for (final cookie in res.cookies) {
      if (cookie.value.isEmpty) {
        _cookies.remove(cookie.name);
      } else {
        _cookies[cookie.name] = cookie.value;
      }
    }
    final text = await utf8.decodeStream(res);
    return _RawHttpResult(
      statusCode: res.statusCode,
      body: text,
      location: res.headers.value(HttpHeaders.locationHeader),
    );
  }
}

class _RawHttpResult {
  const _RawHttpResult({
    required this.statusCode,
    required this.body,
    required this.location,
  });

  final int statusCode;
  final String body;
  final String? location;
}
