import 'package:escuelitas_fut/app/app.dart';
import 'package:escuelitas_fut/app/session_controller.dart';
import 'package:escuelitas_fut/core/config/api_config.dart';
import 'package:escuelitas_fut/core/network/api_client.dart';
import 'package:escuelitas_fut/core/network/api_error.dart';
import 'package:escuelitas_fut/core/storage/secure_token_store.dart';
import 'package:escuelitas_fut/features/auth/data/auth_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_portal_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'M9: baja desde una cuenta sin escuela y revocación de otra sesión',
    (tester) async {
      const password = String.fromEnvironment('QA_PASSWORD');
      expect(password, isNotEmpty);
      const email = 'nuevo.qa@escuelitas.test';
      final config = ApiConfig.fromEnvironment();
      final api = MobileApiClient(
        config: config,
        tokenStore: InMemoryTokenStore(),
      );
      final secondary = HttpAuthRepository(
        MobileApiClient(config: config, tokenStore: InMemoryTokenStore()),
      );
      final session = SessionController(
        authRepository: HttpAuthRepository(api),
      );
      await session.bootstrap();
      await session.login(email: email, password: password);
      await secondary.login(email: email, password: password);
      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: HttpFamilyAgendaRepository(api),
          familyPortalRepository: HttpFamilyPortalRepository(api),
        ),
      );
      await tester.pumpAndSettle();

      Future<void> tap(Finder finder) async {
        await tester.ensureVisible(finder);
        await tester.pumpAndSettle();
        await tester.tap(finder);
        await tester.pumpAndSettle();
      }

      await tap(find.byTooltip('Mi cuenta'));
      expect(find.text('Privacidad'), findsOneWidget);
      expect(find.text('Soporte'), findsOneWidget);
      await tap(find.text('Continuar con la eliminación'));
      await tester.enterText(
        find.byKey(const Key('delete-account-password')),
        password,
      );
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tap(find.text('Confirmo que quiero eliminar mi cuenta'));
      await tap(find.byKey(const Key('delete-account-submit')));

      expect(find.text('Tu cuenta se eliminó.'), findsOneWidget);
      expect(session.status, SessionStatus.unauthenticated);
      await expectLater(
        secondary.fetchAccount(),
        throwsA(
          isA<ApiException>().having((error) => error.statusCode, 'HTTP', 401),
        ),
      );
      final publicPage = await http.get(
        config.baseUri.resolve('/cuenta/eliminar'),
      );
      expect(publicPage.statusCode, 200);
      expect(
        publicPage.body,
        contains('Iniciar sesión para eliminar mi cuenta'),
      );
    },
  );
}
