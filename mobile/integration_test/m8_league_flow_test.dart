import 'package:escuelitas_fut/app/app.dart';
import 'package:escuelitas_fut/app/session_controller.dart';
import 'package:escuelitas_fut/core/config/api_config.dart';
import 'package:escuelitas_fut/core/network/api_client.dart';
import 'package:escuelitas_fut/core/storage/secure_token_store.dart';
import 'package:escuelitas_fut/features/admin/data/admin_repository.dart';
import 'package:escuelitas_fut/features/auth/data/auth_models.dart';
import 'package:escuelitas_fut/features/auth/data/auth_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_portal_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:http/http.dart' as http;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('M8: dirección registra un marcador y consulta posiciones', (
    tester,
  ) async {
    const password = String.fromEnvironment('QA_PASSWORD');
    expect(password, isNotEmpty);
    const school = '00000000-0000-4000-8000-000000000103';
    final api = MobileApiClient(
      config: ApiConfig.fromEnvironment(),
      tokenStore: InMemoryTokenStore(),
    );
    final session = SessionController(authRepository: HttpAuthRepository(api));
    final leagues = AdminRepository(api, isLeague: true);
    await session.bootstrap();
    await session.login(email: 'dueno.qa@escuelitas.test', password: password);
    session.selectPortal(PortalKind.admin, preferredSchoolId: school);

    final suffix = DateTime.now().microsecondsSinceEpoch;
    final seasonName = 'Temporada Android $suffix';
    final names = ['Local $suffix', 'Visitante $suffix'];
    for (final name in names) {
      await leagues.run(school, 'createLeagueTeam', {'name': name});
    }
    await leagues.run(school, 'createSeason', {
      'name': seasonName,
      'status': 'active',
    });
    final seasons = await leagues.section(school, 'temporadas');
    final seasonId =
        seasons.rows.firstWhere((row) => row.title == seasonName).id;
    final teams = await leagues.section(school, 'equipos-liga');
    for (final row in teams.rows.where((row) => names.contains(row.title))) {
      await leagues.run(school, 'registerTeam', {
        'seasonId': seasonId,
        'teamId': row.id,
      });
    }

    await tester.pumpWidget(
      EscuelitasFutApp(
        sessionController: session,
        initialLocation: '/administracion',
        familyAgendaRepository: HttpFamilyAgendaRepository(api),
        familyPortalRepository: HttpFamilyPortalRepository(api),
        adminRepository: AdminRepository(api),
      ),
    );
    await tester.pumpAndSettle();

    Future<void> tap(Finder target) async {
      await tester.ensureVisible(target);
      await tester.pumpAndSettle();
      await tester.tap(target);
      await tester.pumpAndSettle();
    }

    await tap(find.text('Temporadas'));
    await tap(find.text(seasonName));
    await tap(find.text('Generar calendario'));
    await tap(find.byKey(const Key('admin-save-button')));
    final fixture = find.textContaining(' vs. ');
    await tester.scrollUntilVisible(fixture, 160);
    await tap(fixture);
    await tap(find.text('Guardar marcador'));
    final scoreFields = find.byType(TextFormField);
    await tester.enterText(scoreFields.at(0), '3');
    await tester.enterText(scoreFields.at(1), '1');
    await tap(find.widgetWithText(FilledButton, 'Guardar'));
    expect(find.textContaining('3 – 1'), findsOneWidget);
    await tap(find.byType(BackButton));
    await tap(find.text('Posiciones'));
    expect(find.text('Por puntos'), findsOneWidget);
    expect(find.text('3 pts'), findsOneWidget);

    final publicPage = await http.get(
      api.config.baseUri.resolve('/e/qa-liga-l/temporada/$seasonId'),
    );
    expect(publicPage.statusCode, 200);
    expect(publicPage.body, contains(seasonName));
    expect(publicPage.body, contains('3 – 1'));
  });
}
