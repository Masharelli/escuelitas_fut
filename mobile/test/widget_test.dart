import 'dart:async';

import 'package:escuelitas_fut/app/app.dart';
import 'package:escuelitas_fut/app/session_controller.dart';
import 'package:escuelitas_fut/core/network/api_error.dart';
import 'package:escuelitas_fut/features/auth/data/auth_models.dart';
import 'package:escuelitas_fut/features/auth/data/auth_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_models.dart';
import 'package:escuelitas_fut/features/family/data/family_agenda_repository.dart';
import 'package:escuelitas_fut/features/family/data/family_portal_models.dart';
import 'package:escuelitas_fut/features/family/data/family_portal_repository.dart';
import 'package:escuelitas_fut/shared/format.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class FakeAuthRepository implements AuthRepository {
  FakeAuthRepository({
    this.canRestore = false,
    required this.profile,
    this.remoteLogoutSucceeds = true,
  });

  bool canRestore;
  AccountProfile profile;
  bool remoteLogoutSucceeds;
  String? lastLoginEmail;

  @override
  Future<void> login({required String email, required String password}) async {
    if (password != 'correcta') {
      throw const ApiException(
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Correo o contraseña incorrectos.',
      );
    }
    lastLoginEmail = email;
  }

  @override
  Future<void> register({
    required String name,
    required String email,
    required String password,
  }) async {}

  @override
  Future<void> requestPasswordReset(String email) async {}

  @override
  Future<void> deleteAccount(String password) async {}

  @override
  Uri? webPage(String path) => null;

  /// Error que devuelve el servidor (o la red) al consultar la cuenta.
  ApiException? accountError;

  @override
  Future<bool> restoreSession() async => canRestore;

  @override
  Future<AccountProfile> fetchAccount() async {
    if (accountError != null) throw accountError!;
    return profile;
  }

  @override
  Future<LogoutResult> logout() async {
    canRestore = false;
    return LogoutResult(confirmedRemotely: remoteLogoutSucceeds);
  }

  @override
  Future<void> clearLocalSession() async {
    canRestore = false;
  }
}

class ControlledAgendaRepository implements FamilyAgendaRepository {
  final Map<String, Completer<FamilyAgendaPage>> pendingPages =
      <String, Completer<FamilyAgendaPage>>{};
  final Map<String, FamilyAgendaPage> immediatePages =
      <String, FamilyAgendaPage>{};

  Completer<CallupResponseConfirmation>? pendingCallupResponse;
  ApiException? callupError;

  final List<String> requestedSchools = <String>[];
  final List<Map<String, String>> callupSubmissions = <Map<String, String>>[];

  @override
  Future<FamilyAgendaPage> fetchAgenda({
    required String schoolId,
    required String from,
    required String until,
    String? cursor,
  }) {
    requestedSchools.add(schoolId);
    final pending = pendingPages[schoolId];
    if (pending != null) {
      return pending.future;
    }
    return Future<FamilyAgendaPage>.value(
      immediatePages[schoolId] ??
          const FamilyAgendaPage(
            events: <FamilyAgendaEvent>[],
            nextCursor: null,
          ),
    );
  }

  @override
  Future<CallupResponseConfirmation> respondToCallup({
    required String callupId,
    required String schoolId,
    required RsvpDecision decision,
  }) {
    callupSubmissions.add(<String, String>{
      'callupId': callupId,
      'schoolId': schoolId,
      'rsvp': decision.apiValue,
    });
    if (callupError != null) {
      return Future<CallupResponseConfirmation>.error(callupError!);
    }
    if (pendingCallupResponse != null) {
      return pendingCallupResponse!.future;
    }
    return Future<CallupResponseConfirmation>.value(
      CallupResponseConfirmation(
        callupId: callupId,
        rsvp:
            decision == RsvpDecision.yes
                ? CallupRsvpStatus.yes
                : CallupRsvpStatus.no,
        respondedAt: DateTime.utc(2027, 1, 8, 15, 0),
      ),
    );
  }
}

const Json _alex = <String, dynamic>{
  'id': 'hijo-alex',
  'schoolId': 'escuela-a',
  'schoolName': 'Academia Águilas QA',
  'firstName': 'Alex',
  'lastName': 'Morales',
  'categoryName': 'Sub-10',
  'teamName': null,
  'photoFilename': null,
};

const Json _charge = <String, dynamic>{
  'id': 'cargo-1',
  'studentId': 'hijo-alex',
  'childName': 'Alex Morales',
  'schoolId': 'escuela-a',
  'schoolName': 'Academia Águilas QA',
  'description': 'Mensualidad enero',
  'period': '2027-01',
  'amountCents': 65000,
  'currency': 'MXN',
  'dueDate': '2027-01-10',
  'status': 'pending',
  'overdue': false,
  'paidOn': null,
};

class FakePortalRepository implements FamilyPortalRepository {
  bool noticesRead = false;
  final List<String> acceptedTokens = <String>[];

  /// Se ejecuta cuando el servidor vincula al hijo con la cuenta.
  void Function()? onAccept;

  @override
  Future<FamilyHome> fetchHome(String schoolId) async =>
      FamilyHome.fromJson(<String, dynamic>{
        'children': <Json>[_alex],
        'nextCharge': _charge,
        'pendingCallup': null,
        'upcoming': <Json>[],
      });

  @override
  Future<ChildDetail> fetchChild(String studentId) async =>
      ChildDetail.fromJson(<String, dynamic>{
        ..._alex,
        'allergies': 'Penicilina',
        'scholarships': <String>[],
        'stats': <String, dynamic>{
          'matchesPlayed': 5,
          'goals': 7,
          'assists': 2,
          'minutesPlayed': 300,
          'yellowCards': 1,
          'redCards': 0,
          'sessionsPresent': 8,
          'sessionsTotal': 10,
          'attendanceRate': 80,
        },
      });

  @override
  Future<FamilyCharges> fetchCharges(String schoolId) async =>
      FamilyCharges.fromJson(<String, dynamic>{
        'pending': <Json>[_charge],
        'history': <Json>[],
        'totals': <Json>[
          <String, dynamic>{'currency': 'MXN', 'amountCents': 65000},
        ],
        'schools': <Json>[
          <String, dynamic>{
            'id': 'escuela-a',
            'name': 'Academia Águilas QA',
            'phone': '55 1234 5678',
            'email': null,
            'onlinePayments': false,
          },
        ],
        'autopay': <Json>[],
      });

  @override
  Future<List<Competition>> fetchStandings(String schoolId) async =>
      const <Competition>[];

  @override
  Future<FamilyNotices> fetchNotices(String schoolId) async =>
      FamilyNotices.fromJson(<String, dynamic>{
        'unreadCount': noticesRead ? 0 : 1,
        'items': <Json>[
          <String, dynamic>{
            'id': 'aviso-1',
            'title': 'Pago por vencer',
            'body': 'Revisa tu cuota.',
            'link': '/padres/pagos',
            'createdAt': '2027-01-08T15:00:00.000Z',
            'read': noticesRead,
          },
        ],
      });

  @override
  Future<void> markNoticesRead(String schoolId) async => noticesRead = true;

  @override
  Future<String> fetchImageUrl(String filename) async =>
      throw ApiException.network();

  @override
  Future<InvitationPreview> previewInvitation(String token) async {
    if (token != 'token-vigente') {
      throw const ApiException(
        statusCode: 404,
        code: 'INVITATION_UNAVAILABLE',
        message: 'Esta invitación ya no está disponible.',
      );
    }
    return InvitationPreview.fromJson(<String, dynamic>{
      'childName': 'Alex Morales',
      'schoolName': 'Academia Águilas QA',
      'categoryName': 'Sub-10',
      'teamName': null,
    });
  }

  @override
  Future<({String studentId, String schoolId})> acceptInvitation(
    String token,
  ) async {
    acceptedTokens.add(token);
    onAccept?.call();
    return (studentId: 'hijo-alex', schoolId: 'escuela-a');
  }
}

class _CallupPortalRepository extends FakePortalRepository {
  @override
  Future<FamilyHome> fetchHome(String schoolId) async =>
      FamilyHome.fromJson(<String, dynamic>{
        'children': <Json>[_alex],
        'nextCharge': null,
        'pendingCallup': <String, dynamic>{
          'callupId': 'conv-alex-1',
          'childName': 'Alex',
          'teamName': 'Sub-10 Águilas',
          'opponentName': 'Club Sol',
          'startsAtLocal': '2027-01-09T18:00:00',
        },
        'upcoming': <Json>[
          for (final (id, title, at) in <(String, String, String)>[
            ('partido', 'vs. Club Sol', '2027-01-09T18:00:00'),
            ('otro', 'Entrenamiento', '2027-01-11T16:30:00'),
          ])
            <String, dynamic>{
              'id': id,
              'kindLabel': 'Evento',
              'title': title,
              'startsAtLocal': at,
              'location': 'Cancha 2',
              'teamName': null,
              'childNames': <String>['Alex'],
            },
        ],
      });
}

AccountProfile _twoSchoolFamilyProfile() {
  return AccountProfile.fromJson(<String, dynamic>{
    'userId': 'tutor-1',
    'displayName': 'Paty Morales',
    'schools': <Map<String, dynamic>>[
      <String, dynamic>{
        'id': 'escuela-a',
        'name': 'Academia Águilas QA',
        'kind': 'academy',
        'portals': <String>['family'],
      },
      <String, dynamic>{
        'id': 'escuela-b',
        'name': 'Academia Zorros QA',
        'kind': 'academy',
        'portals': <String>['family'],
      },
    ],
  });
}

FamilyAgendaPage _schoolAPage() {
  return FamilyAgendaPage.fromJson(<String, dynamic>{
    'events': <Map<String, dynamic>>[
      <String, dynamic>{
        'id': 'partido-principal',
        'kind': 'match',
        'schoolId': 'escuela-a',
        'teamName': 'Sub-10 Águilas',
        'title': 'vs. Club Sol',
        'startsAtLocal': '2027-01-09T18:00:00',
        'timeZone': 'America/Mexico_City',
        'location': 'Cancha 2',
        'children': <Map<String, dynamic>>[
          <String, dynamic>{
            'studentId': 'hijo-alex',
            'displayName': 'Alex',
            'callupId': 'conv-alex-1',
            'rsvp': 'pending',
          },
          <String, dynamic>{
            'studentId': 'hijo-sam',
            'displayName': 'Sam',
            'callupId': 'conv-sam-1',
            'rsvp': 'pending',
          },
        ],
      },
      <String, dynamic>{
        'id': 'partido-parcial',
        'kind': 'match',
        'schoolId': 'escuela-a',
        'teamName': 'Sub-10 Águilas',
        'title': 'Visita a Norte',
        'startsAtLocal': '2027-01-10T10:30:00',
        'timeZone': 'America/Mexico_City',
        'location': 'Campo Norte',
        'children': <Map<String, dynamic>>[
          <String, dynamic>{
            'studentId': 'hijo-alex',
            'displayName': 'Alex',
            'callupId': 'conv-alex-2',
            'rsvp': 'pending',
          },
          <String, dynamic>{
            'studentId': 'hijo-sam',
            'displayName': 'Sam',
            'callupId': null,
            'rsvp': null,
          },
        ],
      },
    ],
    'nextCursor': null,
  });
}

FamilyAgendaPage _schoolBPage() {
  return FamilyAgendaPage.fromJson(<String, dynamic>{
    'events': <Map<String, dynamic>>[
      <String, dynamic>{
        'id': 'partido-b1',
        'kind': 'match',
        'schoolId': 'escuela-b',
        'teamName': 'Sub-10 Zorros',
        'title': 'vs. Leones del Sur',
        'startsAtLocal': '2027-01-09T12:00:00',
        'timeZone': 'America/Mexico_City',
        'location': 'Unidad Sur',
        'children': <Map<String, dynamic>>[
          <String, dynamic>{
            'studentId': 'hijo-vale',
            'displayName': 'Vale',
            'callupId': 'conv-vale-1',
            'rsvp': 'pending',
          },
        ],
      },
    ],
    'nextCursor': null,
  });
}

void main() {
  testWidgets(
    'Caso A y C: login, confirmación de un hermano tras respuesta real del servidor, otro hermano pendiente, hijo sin convocatoria y cierre de sesión',
    (WidgetTester tester) async {
      final authRepo = FakeAuthRepository(
        canRestore: false,
        profile: _twoSchoolFamilyProfile(),
      );
      final agendaRepo =
          ControlledAgendaRepository()
            ..immediatePages['escuela-a'] = _schoolAPage()
            ..immediatePages['escuela-b'] = _schoolBPage();

      final session = SessionController(authRepository: authRepo);
      await session.bootstrap();

      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: agendaRepo,
          familyPortalRepository: FakePortalRepository(),
        ),
      );
      await tester.pumpAndSettle();

      // Redirige a login cuando no hay sesión previa.
      expect(find.text('Iniciar sesión'), findsOneWidget);

      await tester.enterText(
        find.byKey(const Key('login-email-field')),
        'tutor.qa@escuelitas.test',
      );
      await tester.enterText(
        find.byKey(const Key('login-password-field')),
        'correcta',
      );
      final submit = find.byKey(const Key('login-submit-button'));
      await tester.ensureVisible(submit);
      await tester.pumpAndSettle();
      await tester.tap(submit);
      await tester.pumpAndSettle();

      // Aterriza en Inicio y abre la agenda con hora civil 18:00.
      expect(find.text('Hola, Paty'), findsOneWidget);
      await tester.tap(find.byKey(const Key('tab-/padres/agenda')));
      await tester.pumpAndSettle();
      expect(find.text('vs. Club Sol'), findsOneWidget);
      expect(find.text('18:00 · Cancha 2'), findsOneWidget);

      // Interceptar la escritura de convocatoria para verificar que NO es optimista.
      final responseGate = Completer<CallupResponseConfirmation>();
      agendaRepo.pendingCallupResponse = responseGate;

      await tester.ensureVisible(find.byKey(const Key('rsvp-yes-conv-alex-1')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('rsvp-yes-conv-alex-1')));
      await tester.pump();

      // Mientras el servidor no confirma, Alex sigue "Por confirmar".
      final alexBadgeBefore = find.descendant(
        of: find.byKey(const Key('rsvp-status-conv-alex-1')),
        matching: find.text('Por confirmar'),
      );
      expect(alexBadgeBefore, findsOneWidget);

      // Ahora el servidor confirma 200 OK.
      responseGate.complete(
        CallupResponseConfirmation(
          callupId: 'conv-alex-1',
          rsvp: CallupRsvpStatus.yes,
          respondedAt: DateTime.utc(2027, 1, 8, 18, 30),
        ),
      );
      await tester.pumpAndSettle();

      // Alex pasa a "Asistencia confirmada" y Sam permanece "Por confirmar".
      expect(
        find.descendant(
          of: find.byKey(const Key('rsvp-status-conv-alex-1')),
          matching: find.text('Asistencia confirmada'),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byKey(const Key('rsvp-status-conv-sam-1')),
          matching: find.text('Por confirmar'),
        ),
        findsOneWidget,
      );
      expect(agendaRepo.callupSubmissions.single, <String, String>{
        'callupId': 'conv-alex-1',
        'schoolId': 'escuela-a',
        'rsvp': 'yes',
      });

      // Desplazar hacia el segundo partido para comprobar al hermano sin convocatoria.
      await tester.scrollUntilVisible(
        find.text('Sin convocatoria'),
        180,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Visita a Norte'), findsOneWidget);
      expect(find.text('Sin convocatoria'), findsOneWidget);

      // Cerrar sesión limpia la vista y vuelve a login sin datos previos.
      await tester.tap(find.byKey(const Key('account-button')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('logout-button')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('confirm-logout-button')));
      await tester.pumpAndSettle();

      expect(find.text('Iniciar sesión'), findsOneWidget);
      expect(find.text('vs. Club Sol'), findsNothing);
    },
  );

  testWidgets(
    'Caso B: cambiar de escuela con una solicitud previa aún en vuelo descarta la respuesta tardía',
    (WidgetTester tester) async {
      final authRepo = FakeAuthRepository(
        canRestore: true,
        profile: _twoSchoolFamilyProfile(),
      );
      final slowSchoolACompleter = Completer<FamilyAgendaPage>();
      final agendaRepo =
          ControlledAgendaRepository()
            ..pendingPages['escuela-a'] = slowSchoolACompleter
            ..immediatePages['escuela-b'] = _schoolBPage();

      final session = SessionController(authRepository: authRepo);
      await session.bootstrap();

      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: agendaRepo,
          familyPortalRepository: FakePortalRepository(),
        ),
      );
      await tester.pump();
      await tester.tap(find.byKey(const Key('tab-/padres/agenda')));
      await tester.pump();

      // Cambiar a Escuela B antes de que termine la respuesta lenta de Escuela A.
      await tester.tap(find.byKey(const Key('context-switcher-button')));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      await tester.tap(find.byKey(const Key('school-option-escuela-b')));
      await tester.pumpAndSettle();

      expect(find.text('vs. Leones del Sur'), findsOneWidget);

      // Llega tarde la respuesta de Escuela A: debe descartarse por completo.
      slowSchoolACompleter.complete(_schoolAPage());
      await tester.pumpAndSettle();

      expect(find.text('vs. Leones del Sur'), findsOneWidget);
      expect(find.text('vs. Club Sol'), findsNothing);
    },
  );

  testWidgets(
    'Conserva selección de escuela por ruta /e/{slug}, soporta texto ampliado y maneja cuenta sin vínculos',
    (WidgetTester tester) async {
      final authRepo = FakeAuthRepository(
        canRestore: false,
        profile: _twoSchoolFamilyProfile(),
      );
      final agendaRepo =
          ControlledAgendaRepository()
            ..immediatePages['escuela-b'] = _schoolBPage();

      final session = SessionController(authRepository: authRepo);
      await session.bootstrap();

      await tester.pumpWidget(
        MediaQuery(
          data: MediaQueryData.fromView(
            tester.view,
          ).copyWith(textScaler: const TextScaler.linear(1.5)),
          child: EscuelitasFutApp(
            sessionController: session,
            familyAgendaRepository: agendaRepo,
            familyPortalRepository: FakePortalRepository(),
            initialLocation: '/e/zorros',
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Acceso para zorros'), findsOneWidget);

      await tester.enterText(
        find.byKey(const Key('login-email-field')),
        'tutor.qa@escuelitas.test',
      );
      await tester.enterText(
        find.byKey(const Key('login-password-field')),
        'correcta',
      );
      final loginButton = find.byKey(const Key('login-submit-button'));
      await tester.ensureVisible(loginButton);
      await tester.pumpAndSettle();
      await tester.tap(loginButton);
      await tester.pumpAndSettle();

      expect(session.activeSchoolId, 'escuela-b');
      await tester.tap(find.byKey(const Key('tab-/padres/agenda')));
      await tester.pumpAndSettle();
      expect(find.text('vs. Leones del Sur'), findsOneWidget);

      // Si el servidor retira todos los vínculos de la cuenta, redirige a /sin-acceso.
      authRepo.profile = AccountProfile.fromJson(<String, dynamic>{
        'userId': 'tutor-1',
        'displayName': 'Paty',
        'schools': <dynamic>[],
      });
      await session.reloadAccount();
      await tester.pumpAndSettle();

      expect(
        find.textContaining('Aún no tienes escuelas vinculadas'),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'Abrir sin red conserva la sesión y permite reintentar; un 401 sí la cierra',
    (WidgetTester tester) async {
      final auth = FakeAuthRepository(
        canRestore: true,
        profile: _twoSchoolFamilyProfile(),
      )..accountError = ApiException.network();
      final session = SessionController(authRepository: auth);
      await session.bootstrap();

      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: ControlledAgendaRepository(),
          familyPortalRepository: FakePortalRepository(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('No pudimos verificar tu sesión'), findsOneWidget);
      expect(find.byKey(const Key('login-email-field')), findsNothing);
      expect(auth.canRestore, isTrue);

      auth.accountError = null;
      await tester.tap(find.text('Reintentar'));
      await tester.pumpAndSettle();
      expect(session.isAuthenticated, isTrue);
      expect(find.text('Academia Águilas QA'), findsWidgets);

      // Perder la red al recargar accesos oculta los datos sin cerrar sesión.
      auth.accountError = ApiException.network();
      await session.reloadAccount();
      await tester.pumpAndSettle();
      expect(session.account, isNull);
      expect(auth.canRestore, isTrue);
      expect(find.text('No pudimos verificar tu sesión'), findsOneWidget);

      auth.accountError = const ApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Sesión no válida o vencida.',
      );
      await tester.tap(find.text('Reintentar'));
      await tester.pumpAndSettle();
      expect(auth.canRestore, isFalse);
      expect(find.byKey(const Key('login-email-field')), findsOneWidget);
    },
  );

  testWidgets(
    'Portal familiar: pagos, detalle del hijo y avisos leídos que abren su destino',
    (WidgetTester tester) async {
      final session = SessionController(
        authRepository: FakeAuthRepository(
          canRestore: true,
          profile: _twoSchoolFamilyProfile(),
        ),
      );
      await session.bootstrap();
      final portal = FakePortalRepository();
      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: ControlledAgendaRepository(),
          familyPortalRepository: portal,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text(r'$650.00'), findsOneWidget);
      expect(find.byTooltip('Avisos, 1 sin leer'), findsOneWidget);

      await tester.tap(find.byKey(const Key('tab-/padres/hijos')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('child-card-hijo-alex')));
      await tester.pumpAndSettle();
      expect(find.text('Goles'), findsOneWidget);
      expect(find.text('7'), findsOneWidget);

      await tester.tap(find.byKey(const Key('notices-button')));
      await tester.pumpAndSettle();
      expect(portal.noticesRead, isTrue);
      await tester.tap(find.text('Pago por vencer'));
      await tester.pumpAndSettle();
      expect(find.text('Total por pagar'), findsOneWidget);
      expect(
        find.text('Coordina el pago directamente con Academia Águilas QA.'),
        findsOneWidget,
      );
      expect(find.byTooltip('Avisos'), findsOneWidget);
    },
  );

  testWidgets(
    'Invitación: sobrevive al inicio de sesión y solo vincula tras confirmar',
    (WidgetTester tester) async {
      final linked = _twoSchoolFamilyProfile();
      final auth = FakeAuthRepository(
        profile: AccountProfile.fromJson(<String, dynamic>{
          'userId': 'tutor-1',
          'displayName': 'Paty',
          'schools': <dynamic>[],
        }),
      );
      final session = SessionController(authRepository: auth);
      final portal =
          FakePortalRepository()..onAccept = (() => auth.profile = linked);
      await session.bootstrap();
      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: ControlledAgendaRepository(),
          familyPortalRepository: portal,
          initialLocation: '/invitacion',
        ),
      );
      await tester.pumpAndSettle();

      Future<void> paste(String link) async {
        await tester.enterText(
          find.byKey(const Key('invitation-link-field')),
          link,
        );
        await tester.tap(find.byKey(const Key('invitation-open-button')));
        await tester.pumpAndSettle();
      }

      await paste('https://x.test/invitacion-coach/token-vigente');
      expect(find.textContaining('personal de la escuela'), findsOneWidget);
      await paste('https://x.test/invitacion/token-vencido');
      expect(find.textContaining('ya no está disponible'), findsOneWidget);
      await paste('https://x.test/invitacion/token-vigente?utm=1');
      expect(find.text('Alex Morales'), findsOneWidget);

      await tester.tap(find.byKey(const Key('invitation-login-button')));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('login-email-field')),
        'tutor.qa@escuelitas.test',
      );
      await tester.enterText(
        find.byKey(const Key('login-password-field')),
        'correcta',
      );
      final submit = find.byKey(const Key('login-submit-button'));
      await tester.ensureVisible(submit);
      await tester.tap(submit);
      await tester.pumpAndSettle();

      // Iniciar sesión no basta: el vínculo espera la confirmación.
      expect(portal.acceptedTokens, isEmpty);
      await tester.tap(find.byKey(const Key('invitation-accept-button')));
      await tester.pumpAndSettle();

      expect(portal.acceptedTokens, <String>['token-vigente']);
      expect(session.pendingInvitationToken, isNull);
      expect(session.activeSchoolId, 'escuela-a');
      expect(find.text('Goles'), findsOneWidget);
    },
  );

  testWidgets(
    'Agenda: un partido cancelado muestra su estado y no admite respuesta',
    (WidgetTester tester) async {
      final session = SessionController(
        authRepository: FakeAuthRepository(
          canRestore: true,
          profile: _twoSchoolFamilyProfile(),
        ),
      );
      await session.bootstrap();
      final agenda =
          ControlledAgendaRepository()
            ..immediatePages['escuela-a'] = FamilyAgendaPage.fromJson(
              <String, dynamic>{
                'events': <Json>[
                  <String, dynamic>{
                    'id': 'partido-cancelado',
                    'kind': 'match',
                    'schoolId': 'escuela-a',
                    'teamName': 'Sub-10 Águilas',
                    'title': 'vs. Club Sol',
                    'startsAtLocal': '2027-01-09T18:00:00',
                    'timeZone': 'America/Mexico_City',
                    'location': null,
                    'status': 'canceled',
                    'children': <Json>[
                      <String, dynamic>{
                        'studentId': 'hijo-alex',
                        'displayName': 'Alex',
                        'callupId': 'conv-1',
                        'rsvp': 'pending',
                      },
                    ],
                  },
                ],
                'nextCursor': null,
              },
            );
      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository: agenda,
          familyPortalRepository: FakePortalRepository(),
          initialLocation: '/padres/agenda?fecha=2027-01-09',
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('7 – 27 ene 2027'), findsOneWidget);
      expect(find.text('Cancelado'), findsOneWidget);
      expect(find.byKey(const Key('rsvp-yes-conv-1')), findsNothing);
    },
  );

  testWidgets(
    'Inicio destaca la convocatoria sin repetirla y la hoja de filtros acota la agenda',
    (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1170, 2532);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final session = SessionController(
        authRepository: FakeAuthRepository(
          canRestore: true,
          profile: _twoSchoolFamilyProfile(),
        ),
      );
      await session.bootstrap();
      await tester.pumpWidget(
        EscuelitasFutApp(
          sessionController: session,
          familyAgendaRepository:
              ControlledAgendaRepository()
                ..immediatePages['escuela-a'] = _schoolAPage(),
          familyPortalRepository: _CallupPortalRepository(),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('vs. Club Sol'), findsOneWidget);
      expect(find.text('Entrenamiento'), findsOneWidget);

      await tester.tap(find.byKey(const Key('home-answer-callup-button')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('more-filters-button')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('filter-location-Campo Norte')));
      await tester.pumpAndSettle();
      expect(find.text('Ver 1 evento'), findsOneWidget);
      await tester.tap(find.byKey(const Key('apply-filters-button')));
      await tester.pumpAndSettle();
      expect(find.text('Visita a Norte'), findsOneWidget);
      expect(find.text('vs. Club Sol'), findsNothing);
      expect(find.bySemanticsLabel('Más filtros, 1 activos'), findsOneWidget);
    },
  );

  test('Formatos: importes, enlaces de invitación y destinos de avisos', () {
    expect(formatMoney(123456, 'MXN'), r'$1,234.56');
    expect(formatMoney(5000, 'USD'), r'$50.00 USD');
    expect(formatDay('2026-06-05'), '5 jun 2026');
    expect(formatDay('2026-06'), 'jun 2026');
    expect(formatDay('sin fecha'), 'sin fecha');
    expect(
      parseInvitationToken('https://x.test/invitacion/abc-12345?a=1'),
      'abc-12345',
    );
    expect(parseInvitationToken('https://x.test/invitacion/%zz'), isNull);
    expect(parseInvitationToken('hola'), isNull);
    expect(appPathForLink('/padres/partidos?x=1'), '/padres/agenda');
    expect(appPathForLink('/admin/pagos'), isNull);
    expect(appPathForLink(null), isNull);
  });
}
