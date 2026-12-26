import 'package:escuelitas_fut/app/app.dart';
import 'package:escuelitas_fut/app/session_controller.dart';
import 'package:escuelitas_fut/core/config/api_config.dart';
import 'package:escuelitas_fut/core/network/api_client.dart';
import 'package:escuelitas_fut/core/storage/secure_token_store.dart';
import 'package:escuelitas_fut/core/time/school_time.dart';
import 'package:escuelitas_fut/features/auth/data/auth_repository.dart';
import 'package:escuelitas_fut/features/coach/data/coach_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_portal_repository.dart';
import 'package:escuelitas_fut/shared/attendance.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';

class _DropAttendanceResponse extends http.BaseClient {
  final _client = http.Client();
  bool dropped = false;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final response = await _client.send(request);
    if (!dropped &&
        request.method == 'PUT' &&
        request.url.path.endsWith('/attendance') &&
        response.statusCode == 204) {
      await response.stream.drain<void>();
      dropped = true;
      throw http.ClientException('Respuesta perdida después del guardado');
    }
    return response;
  }

  @override
  void close() => _client.close();
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'M4: doble rol, pase de lista con pérdida de respuesta y aviso individual',
    (tester) async {
      const qaSecret = String.fromEnvironment('QA_PASSWORD');
      expect(
        qaSecret,
        isNotEmpty,
        reason: 'Usa el escenario generado por db:seed-mobile-qa.',
      );
      tester.platformDispatcher.textScaleFactorTestValue = 1.5;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final transport = _DropAttendanceResponse();
      final config = ApiConfig.fromEnvironment();
      final store = FlutterSecureTokenStore();
      final api = MobileApiClient(
        config: config,
        tokenStore: store,
        httpClient: transport,
      );
      final session = SessionController(
        authRepository: HttpAuthRepository(api),
      );
      addTearDown(transport.close);
      addTearDown(store.clearRefreshToken);
      await store.clearRefreshToken();
      await session.bootstrap();
      await session.login(
        email: 'doble.qa@escuelitas.test',
        password: qaSecret,
      );
      final tutorApi = MobileApiClient(
        config: config,
        tokenStore: InMemoryTokenStore(),
      );
      final tutor = HttpAuthRepository(tutorApi);
      await tutor.login(email: 'tutor.qa@escuelitas.test', password: qaSecret);
      final family = HttpFamilyPortalRepository(tutorApi);
      const schoolId = '00000000-0000-4000-8000-000000000101';
      final previousNotices = await family.fetchNotices(schoolId);
      final previousAbsences =
          previousNotices.items
              .where((notice) => notice.title == 'Falta registrada')
              .length;
      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: HttpFamilyAgendaRepository(api),
          familyPortalRepository: HttpFamilyPortalRepository(api),
          coachRepository: CoachRepository(api),
        ),
      );
      await tester.pumpAndSettle();

      Future<void> tap(Finder finder) async {
        await Scrollable.ensureVisible(tester.element(finder), alignment: 0.5);
        await tester.pumpAndSettle();
        expect(finder.hitTestable(), findsOneWidget);
        await tester.tap(finder);
        await tester.pumpAndSettle();
      }

      await tap(find.byKey(const Key('context-switcher-button')));
      await tap(find.byKey(const Key('portal-option-coach')));
      expect(find.text('Mis equipos'), findsOneWidget);
      expect(find.text('Sub-12 Halcones'), findsNothing);
      await tap(find.text('Sub-10 Águilas'));
      expect(find.text('Plantel'), findsOneWidget);

      await tap(find.text('Entrenamientos'));
      await tap(find.text('Pase de lista').first);
      expect(find.text('Alex Morales'), findsOneWidget);
      expect(find.text('Retardo').first, findsOneWidget);
      final alex = find.byKey(
        const Key('attendance-00000000-0000-4000-8000-000000000501'),
      );
      await tap(alex);
      await tap(find.text('Ausente').last);
      final save = find.text('Guardar pase de lista');
      await tester.scrollUntilVisible(
        save,
        280,
        scrollable: find.byType(Scrollable).first,
      );
      await tap(save);
      expect(transport.dropped, isTrue);
      expect(find.textContaining('No pudimos conectar'), findsOneWidget);
      await tester.scrollUntilVisible(
        save,
        160,
        scrollable: find.byType(Scrollable).first,
      );
      await tap(save);
      expect(find.text('Entrenamientos'), findsOneWidget);
      await tap(find.byType(BackButton));
      await tester.pumpAndSettle();

      final individualNotice = find.byTooltip(
        'Avisar a tutores de Alex Morales',
      );
      await tester.scrollUntilVisible(
        individualNotice,
        160,
        scrollable: find.byType(Scrollable).first,
      );
      await tap(individualNotice);
      await tester.enterText(
        find.byKey(const Key('coach-notice-title')),
        'Aviso individual Android QA',
      );
      await tester.enterText(
        find.byKey(const Key('coach-notice-body')),
        'Lleva espinilleras.',
      );
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tap(find.widgetWithText(FilledButton, 'Enviar aviso'));
      expect(find.text('Aviso enviado'), findsOneWidget);
      await tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      await tap(find.byKey(const Key('context-switcher-button')));
      await tap(find.byKey(const Key('portal-option-family')));

      final notices = await family.fetchNotices(schoolId);
      expect(
        notices.items.any(
          (notice) => notice.title == 'Aviso individual Android QA',
        ),
        isTrue,
      );
      expect(
        notices.items.where((notice) => notice.title == 'Falta registrada'),
        hasLength(previousAbsences + 1),
      );
      final dates = SchoolDateWindow.aroundNow();
      final agenda = await HttpFamilyAgendaRepository(tutorApi).fetchAgenda(
        schoolId: schoolId,
        from: dates.fromYmd,
        until: dates.untilYmd,
      );
      final training = agenda.events.singleWhere(
        (event) => event.id == '00000000-0000-4000-8000-000000000801',
      );
      final alexAttendance = training.children.singleWhere(
        (child) => child.studentId == '00000000-0000-4000-8000-000000000501',
      );
      expect(alexAttendance.attendance, AttendanceMark.absent);
      expect(training.children, hasLength(2));

      await tutor.logout();
      await session.logout();
      await tester.pumpAndSettle();
    },
  );

  testWidgets('M4: una cuenta sin escuelas acepta una invitación de personal', (
    tester,
  ) async {
    final api = MobileApiClient(
      config: ApiConfig.fromEnvironment(),
      tokenStore: InMemoryTokenStore(),
    );
    final session = SessionController(authRepository: HttpAuthRepository(api));
    await session.bootstrap();
    await tester.pumpWidget(
      EscuelitasFutApp(
        sessionController: session,
        familyAgendaRepository: HttpFamilyAgendaRepository(api),
        familyPortalRepository: HttpFamilyPortalRepository(api),
        coachRepository: CoachRepository(api),
        initialLocation: '/invitacion-coach/qa-inv-personal-0005',
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Invitación de personal'), findsOneWidget);
    await tester.tap(find.text('Ya tengo cuenta'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const Key('login-email-field')),
      'nuevo.qa@escuelitas.test',
    );
    await tester.enterText(
      find.byKey(const Key('login-password-field')),
      const String.fromEnvironment('QA_PASSWORD'),
    );
    final submit = find.byKey(const Key('login-submit-button'));
    await tester.ensureVisible(submit);
    await tester.tap(submit);
    await tester.pumpAndSettle();
    expect(
      find.text('Academia Águilas QA te invita a su equipo de trabajo.'),
      findsOneWidget,
    );
    expect(session.hasAnySchoolAccess, isFalse);
    await tester.tap(find.text('Aceptar invitación'));
    await tester.pumpAndSettle();
    expect(find.text('Mis equipos'), findsOneWidget);
    expect(find.text('Sub-10 Águilas'), findsOneWidget);
    await session.logout();
    await tester.pumpAndSettle();
  });
}
