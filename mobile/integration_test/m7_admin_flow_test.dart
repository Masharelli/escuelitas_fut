import 'package:escuelitas_fut/app/app.dart';
import 'package:escuelitas_fut/app/session_controller.dart';
import 'package:escuelitas_fut/core/config/api_config.dart';
import 'package:escuelitas_fut/core/network/api_client.dart';
import 'package:escuelitas_fut/core/storage/secure_token_store.dart';
import 'package:escuelitas_fut/features/admin/data/admin_repository.dart';
import 'package:escuelitas_fut/features/auth/data/auth_models.dart';
import 'package:escuelitas_fut/features/auth/data/auth_repository.dart';
import 'package:escuelitas_fut/features/coach/data/coach_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_payments_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_portal_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('M7: dirección registra un pago y cierra un partido en Android', (
    tester,
  ) async {
    const password = String.fromEnvironment('QA_PASSWORD');
    expect(password, isNotEmpty);
    const school = '00000000-0000-4000-8000-000000000101';
    const team = '00000000-0000-4000-8000-000000000301';
    const student = '00000000-0000-4000-8000-000000000501';
    final suffix = DateTime.now().microsecondsSinceEpoch.toString();
    final cashLabel = 'Material Android $suffix';
    final opponent = 'Rival Android $suffix';
    tester.platformDispatcher.textScaleFactorTestValue = 1.4;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

    final api = MobileApiClient(
      config: ApiConfig.fromEnvironment(),
      tokenStore: InMemoryTokenStore(),
    );
    final session = SessionController(authRepository: HttpAuthRepository(api));
    final admin = AdminRepository(api);
    await session.bootstrap();
    await session.login(email: 'dueno.qa@escuelitas.test', password: password);
    session.selectPortal(PortalKind.admin, preferredSchoolId: school);
    await admin.run(school, 'createOneOffCharge', {
      'kind': 'product',
      'name': cashLabel,
      'amount': '175',
      'target': 'student',
      'studentId': student,
    });
    await admin.run(school, 'createMatch', {
      'teamId': team,
      'opponentName': opponent,
      'kickoff': '2041-06-01T18:00',
    });

    await tester.pumpWidget(
      EscuelitasFutApp(
        sessionController: session,
        initialLocation: '/administracion',
        familyAgendaRepository: HttpFamilyAgendaRepository(api),
        familyPortalRepository: HttpFamilyPortalRepository(api),
        familyPaymentsRepository: FamilyPaymentsRepository(api),
        coachRepository: CoachRepository(api),
        adminRepository: admin,
      ),
    );
    await tester.pumpAndSettle();

    Future<void> tap(Finder target, {bool scroll = false}) async {
      if (scroll && target.hitTestable().evaluate().isEmpty) {
        final list = find.byType(Scrollable).first;
        tester.state<ScrollableState>(list).position.jumpTo(0);
        await tester.pumpAndSettle();
        if (target.evaluate().isEmpty) {
          await tester.scrollUntilVisible(target, 160, scrollable: list);
        }
        await Scrollable.ensureVisible(tester.element(target), alignment: 0.5);
        await tester.pumpAndSettle();
      }
      expect(target.hitTestable(), findsOneWidget);
      await tester.tap(target.hitTestable());
      await tester.pumpAndSettle();
    }

    expect(find.text('Dirección'), findsOneWidget);
    await tap(find.byKey(const Key('module-pagos')), scroll: true);
    await tap(find.text('Registrar pago manual').first, scroll: true);
    await tap(find.widgetWithText(FilledButton, 'Confirmar'));
    final paid = await admin.section(
      school,
      'pagos',
      filters: {'q': cashLabel, 'status': 'paid'},
    );
    expect(paid.rows.first.amount, 17500);
    expect(paid.rows.first.actions, contains('undoManualPayment'));
    await tap(find.byType(BackButton));

    await tap(find.text('Finanzas'), scroll: true);
    await tap(find.text('Estados de cuenta'), scroll: true);
    await tap(find.text('Alex Morales'), scroll: true);
    expect(find.text('Pagado histórico'), findsOneWidget);
    await tap(find.byType(BackButton));
    await tap(find.byType(BackButton));
    await tap(find.byType(BackButton));

    await tap(find.text('Partidos'), scroll: true);
    await tap(find.text(opponent), scroll: true);
    await tap(find.text('Captura en vivo'));
    await tap(find.text('Gol propio'));
    await tap(find.widgetWithText(FilledButton, 'Confirmar'));
    expect(find.text('1 – 0'), findsOneWidget);
    await tap(find.text('Finalizar'));
    await tap(find.widgetWithText(FilledButton, 'Confirmar'));
    expect(find.text('1 – 0'), findsOneWidget);
    expect(find.text('Captura cerrada'), findsOneWidget);
    expect(find.text('Gol propio'), findsOneWidget);
  });
}
