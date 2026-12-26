import 'package:escuelitas_fut/app/app.dart';
import 'package:escuelitas_fut/app/session_controller.dart';
import 'package:escuelitas_fut/app/theme.dart';
import 'package:escuelitas_fut/core/network/api_client.dart';
import 'package:escuelitas_fut/features/admin/data/admin_repository.dart';
import 'package:escuelitas_fut/features/admin/ui/admin_editor.dart';
import 'package:escuelitas_fut/features/admin/ui/admin_meta.dart';
import 'package:escuelitas_fut/features/auth/data/auth_models.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'widget_test.dart' as fakes;

class _Api implements MobileApiClient {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Repository implements AdminRepository {
  @override
  MobileApiClient get api => _Api();

  String? action;
  Map<String, Object>? sent;

  @override
  Future<void> run(
    String school,
    String action,
    Map<String, Object> values, {
    Map<String, String>? image,
  }) async {
    this.action = action;
    sent = values;
  }

  @override
  bool get isLeague => false;

  @override
  Future<AdminSection> section(
    String school,
    String section, {
    Map<String, String> filters = const {},
    int offset = 0,
  }) async =>
      AdminSection({'title': 'Datos de $school', 'forms': <String, dynamic>{}});

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('interpreta los subtítulos del servidor', () {
    final charge = AdminMeta.parse(
      'Alex Morales · Vencido (vence el 10 ene 2027)',
    );
    expect(charge.statuses.single.label, 'Vencido');
    expect(charge.text, ['Alex Morales', 'venció el 10 ene 2027']);

    final match = AdminMeta.parse('Sub-10 · sáb 9 de ene, 06:00 p.m. · 3–1');
    expect(match.date, (weekday: 'sáb', day: '9', month: 'ene', time: '18:00'));
    expect(match.score, '3 – 1');
    expect(AdminMeta.parse('dom 3 de ene, 12:15 a.m.').date!.time, '00:15');

    expect(AdminMeta.parse('Texto (nuevo) · 5').text, ['Texto (nuevo)', '5']);
    expect(AdminMeta.parse(null).text, isEmpty);
  });

  testWidgets('pasar lista envía la marca elegida de cada alumno', (
    tester,
  ) async {
    final repository = _Repository();
    final section = AdminSection({
      'title': 'Entrenamiento',
      'fixed': {'sessionId': 's1'},
      'forms': {
        'saveAttendance': {
          'label': 'Guardar pase de lista',
          'fields': [
            {'name': 'sessionId', 'label': '', 'type': 'hidden'},
          ],
        },
      },
      'rows': [
        for (final id in ['a', 'b'])
          {
            'id': id,
            'title': 'Alumno $id',
            'values': {'status_$id': 'present', 'note_$id': ''},
          },
      ],
    });
    await tester.pumpWidget(
      MaterialApp(
        theme: EscuelitasTheme.light(),
        home: AdminEditor(
          action: 'saveAttendance',
          form: section.forms['saveAttendance']!,
          section: section,
          repository: repository,
          schoolId: 'x',
        ),
      ),
    );
    await tester.tap(find.byKey(const Key('status_b-absent')));
    await tester.pump();
    expect(find.text('1 de 2 presentes'), findsOneWidget);
    await tester.tap(find.byKey(const Key('admin-save-button')));
    await tester.pump();

    expect(repository.action, 'saveAttendance');
    expect(repository.sent, {
      'sessionId': 's1',
      'status_a': 'present',
      'note_a': '',
      'status_b': 'absent',
      'note_b': '',
    });
  });

  testWidgets('ficha: pide lo indispensable y conserva valores antiguos', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final repository = _Repository();
    Map<String, dynamic> field(String name, String label, [bool req = false]) =>
        {'name': name, 'label': label, 'required': req};
    final section = AdminSection({
      'title': 'Alumno',
      'fixed': {'position': 'Lateral'},
      'forms': {
        'updateStudent': {
          'label': 'Editar ficha',
          'fields': [
            field('firstName', 'Nombre', true),
            field('position', 'Posición'),
            field('guardianName', 'Nombre del tutor'),
          ],
        },
      },
    });
    await tester.pumpWidget(
      MaterialApp(
        theme: EscuelitasTheme.light(),
        home: AdminEditor(
          action: 'updateStudent',
          form: section.forms['updateStudent']!,
          section: section,
          repository: repository,
          schoolId: 'x',
        ),
      ),
    );
    final save = find.byKey(const Key('admin-save-button'));
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(find.text('Completa este campo.'), findsOneWidget);
    expect(repository.sent, isNull);
    expect(find.text('Nombre del tutor'), findsNothing);

    expect(find.bySemanticsLabel('Nombre'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField).first, 'Mia');
    await tester.pumpAndSettle();
    expect(find.text('Completa este campo.'), findsNothing);

    await tester.ensureVisible(find.text('Datos deportivos'));
    await tester.tap(find.text('Datos deportivos'));
    await tester.pumpAndSettle();
    expect(find.text('Lateral'), findsOneWidget);

    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(repository.sent, containsPair('firstName', 'Mia'));
    expect(repository.sent, containsPair('position', 'Lateral'));
    semantics.dispose();
  });

  testWidgets('cambiar de escuela carga los datos de esa escuela', (
    tester,
  ) async {
    final session = SessionController(
      authRepository: fakes.FakeAuthRepository(
        canRestore: true,
        profile: AccountProfile.fromJson({
          'userId': 'u',
          'displayName': 'Dirección',
          'schools': [
            for (final id in ['a', 'b'])
              {
                'id': id,
                'name': 'Escuela $id',
                'kind': 'academy',
                'portals': ['owner', 'admin'],
              },
          ],
        }),
      ),
    );
    await session.bootstrap();
    session.selectPortal(PortalKind.admin, preferredSchoolId: 'a');
    await tester.pumpWidget(
      EscuelitasFutApp(
        sessionController: session,
        familyAgendaRepository: fakes.ControlledAgendaRepository(),
        familyPortalRepository: fakes.FakePortalRepository(),
        adminRepository: _Repository(),
        initialLocation: '/administracion',
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Datos de a'), findsOneWidget);

    session.selectPortal(PortalKind.admin, preferredSchoolId: 'b');
    await tester.pumpAndSettle();
    expect(find.text('Datos de b'), findsOneWidget);
    expect(find.text('Datos de a'), findsNothing);
  });
}
