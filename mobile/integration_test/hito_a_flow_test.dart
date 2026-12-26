import 'dart:convert';
import 'dart:io';

import 'package:escuelitas_fut/app/app.dart';
import 'package:escuelitas_fut/app/session_controller.dart';
import 'package:escuelitas_fut/core/config/api_config.dart';
import 'package:escuelitas_fut/core/network/api_client.dart';
import 'package:escuelitas_fut/core/storage/secure_token_store.dart';
import 'package:escuelitas_fut/features/auth/data/auth_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_portal_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

/// Prueba de integración de principio a fin del Hito A para simulador iOS y
/// emulador Android (`flutter test integration_test -d "$DEVICE_ID"`).
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'Hito A E2E: tutor inicia sesión, selecciona escuela, responde por un hermano y conserva el segundo pendiente',
    (WidgetTester tester) async {
      final creds = _loadLocalQaCredentials();
      final apiConfig = ApiConfig.fromEnvironment();
      final tokenStore = InMemoryTokenStore();

      late final SessionController session;
      final apiClient = MobileApiClient(
        config: apiConfig,
        tokenStore: tokenStore,
        onSessionInvalidated: () => session.handleRemoteInvalidation(),
      );
      final authRepo = HttpAuthRepository(apiClient);
      final agendaRepo = HttpFamilyAgendaRepository(apiClient);
      session = SessionController(authRepository: authRepo);
      await session.bootstrap();

      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: agendaRepo,
          familyPortalRepository: HttpFamilyPortalRepository(apiClient),
        ),
      );
      await tester.pumpAndSettle();

      // 1. Iniciar sesión con Tutor T
      await tester.enterText(
        find.byKey(const Key('login-email-field')),
        creds.tutorEmail,
      );
      await tester.enterText(
        find.byKey(const Key('login-password-field')),
        creds.password,
      );
      await tester.tap(find.byKey(const Key('login-submit-button')));
      await tester.pumpAndSettle();

      // 2. Seleccionar Academia Águilas QA
      if (session.activeSchoolId != creds.schoolAId) {
        await tester.tap(find.byKey(const Key('context-switcher-button')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(Key('school-option-${creds.schoolAId}')));
        await tester.pumpAndSettle();
      }

      await tester.tap(find.byKey(const Key('tab-/padres/agenda')));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('vs. Club Sol'),
        160,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('vs. Club Sol'), findsOneWidget);
      expect(find.text('18:00 · Cancha 2'), findsOneWidget);

      // 3. Responder "Asistirá" solo por Alex; Sam permanece "Por confirmar"
      final alexYesButton = find.byKey(Key('rsvp-yes-${creds.callupAlexId}'));
      await tester.ensureVisible(alexYesButton);
      await tester.pumpAndSettle();
      await tester.tap(alexYesButton);
      await tester.pumpAndSettle();

      expect(
        find.descendant(
          of: find.byKey(Key('rsvp-status-${creds.callupAlexId}')),
          matching: find.text('Asistencia confirmada'),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byKey(Key('rsvp-status-${creds.callupSamId}')),
          matching: find.text('Por confirmar'),
        ),
        findsOneWidget,
      );
    },
  );
}

class _QaCreds {
  const _QaCreds({
    required this.tutorEmail,
    required this.password,
    required this.schoolAId,
    required this.callupAlexId,
    required this.callupSamId,
  });

  final String tutorEmail;
  final String password;
  final String schoolAId;
  final String callupAlexId;
  final String callupSamId;
}

_QaCreds _loadLocalQaCredentials() {
  const envPassword = String.fromEnvironment('QA_PASSWORD');
  const envEmail = String.fromEnvironment(
    'QA_TUTOR_EMAIL',
    defaultValue: 'tutor.qa@escuelitas.test',
  );
  const envSchoolA = String.fromEnvironment(
    'QA_SCHOOL_A_ID',
    defaultValue: '00000000-0000-4000-8000-000000000101',
  );
  const envCallupAlex = String.fromEnvironment(
    'QA_CALLUP_ALEX_ID',
    defaultValue: '00000000-0000-4000-8000-000000000901',
  );
  const envCallupSam = String.fromEnvironment(
    'QA_CALLUP_SAM_ID',
    defaultValue: '00000000-0000-4000-8000-000000000902',
  );

  if (envPassword.isNotEmpty) {
    return const _QaCreds(
      tutorEmail: envEmail,
      password: envPassword,
      schoolAId: envSchoolA,
      callupAlexId: envCallupAlex,
      callupSamId: envCallupSam,
    );
  }

  final file = File('../.local/mobile-qa-scenario.json');
  if (file.existsSync()) {
    final decoded = jsonDecode(file.readAsStringSync()) as Map<String, dynamic>;
    final ids = decoded['ids'] as Map<String, dynamic>;
    return _QaCreds(
      tutorEmail: envEmail,
      password: decoded['password'] as String,
      schoolAId: ids['schoolA'] as String,
      callupAlexId: ids['callupAlexMain'] as String,
      callupSamId: ids['callupSamMain'] as String,
    );
  }

  throw StateError(
    'Define --dart-define=QA_PASSWORD=... o ejecuta primero npm run db:seed-mobile-qa.',
  );
}
