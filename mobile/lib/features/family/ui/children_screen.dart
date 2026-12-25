import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/panel.dart';
import '../data/family_portal_models.dart';
import '../data/family_portal_repository.dart';
import 'child_avatar.dart';
import 'family_data_view.dart';

List<Widget> childCards(
  BuildContext context,
  List<ChildSummary> children,
  FamilyPortalRepository repository,
) {
  return <Widget>[
    for (final child in children)
      Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Panel(
          key: Key('child-card-${child.id}'),
          onTap:
              () =>
                  context.go('/padres/hijos/${Uri.encodeComponent(child.id)}'),
          child: _ChildHeading(child: child, repository: repository),
        ),
      ),
  ];
}

class ChildrenScreen extends StatelessWidget {
  const ChildrenScreen({
    super.key,
    required this.session,
    required this.repository,
  });

  final SessionController session;
  final FamilyPortalRepository repository;

  @override
  Widget build(BuildContext context) {
    return FamilyDataView<FamilyHome>(
      session: session,
      load: repository.fetchHome,
      builder:
          (context, home) => <Widget>[
            const ScreenTitle('Mis hijos'),
            const SizedBox(height: 14),
            ...childCards(context, home.children, repository),
            const SizedBox(height: 4),
            OutlinedButton.icon(
              key: const Key('add-child-button'),
              onPressed: () => context.go('/invitacion'),
              icon: const Icon(Icons.add_link_rounded),
              label: const Text('Vincular con una invitación'),
            ),
          ],
    );
  }
}

class ChildDetailScreen extends StatelessWidget {
  const ChildDetailScreen({
    super.key,
    required this.session,
    required this.repository,
    required this.studentId,
  });

  final SessionController session;
  final FamilyPortalRepository repository;
  final String studentId;

  @override
  Widget build(BuildContext context) {
    return FamilyDataView<ChildDetail>(
      session: session,
      load: (_) => repository.fetchChild(studentId),
      builder: (context, child) {
        final stats = child.stats;
        return <Widget>[
          ScreenTitle(
            child.summary.fullName,
            backTo: () => context.go('/padres/hijos'),
          ),
          const SizedBox(height: 14),
          Panel(
            child: _ChildHeading(child: child.summary, repository: repository),
          ),
          const SectionTitle('Estadísticas'),
          Panel(
            child: Wrap(
              spacing: 18,
              runSpacing: 14,
              children: <Widget>[
                _Stat('Partidos', '${stats['matchesPlayed']}'),
                _Stat('Goles', '${stats['goals']}'),
                _Stat('Asistencias', '${stats['assists']}'),
                _Stat('Minutos', '${stats['minutesPlayed']}'),
                _Stat('Amarillas', '${stats['yellowCards']}'),
                _Stat('Rojas', '${stats['redCards']}'),
                _Stat(
                  'Entrenamientos',
                  '${stats['sessionsPresent']}/${stats['sessionsTotal']}',
                ),
                _Stat('Asistencia', '${stats['attendanceRate']}%'),
              ],
            ),
          ),
          if (child.scholarships.isNotEmpty) ...<Widget>[
            const SectionTitle('Becas'),
            Panel(child: SoftText(child.scholarships.join('\n'))),
          ],
          ..._section('Datos deportivos', <(String, String?)>[
            ('Posición', child.position),
            ('Pie dominante', child.dominantFoot),
            ('Talla de uniforme', child.jerseySize),
            (
              'Nacimiento',
              child.birthDate == null ? null : formatDay(child.birthDate!),
            ),
            (
              'Inscripción',
              child.enrolledOn == null ? null : formatDay(child.enrolledOn!),
            ),
          ]),
          ..._section('Salud y emergencia', <(String, String?)>[
            ('Tipo de sangre', child.bloodType),
            ('Alergias o condiciones', child.allergies),
            ('Contacto', child.emergencyName),
            ('Teléfono', child.emergencyPhone),
          ]),
        ];
      },
    );
  }

  List<Widget> _section(String title, List<(String, String?)> fields) {
    final present = fields.where((f) => f.$2?.trim().isNotEmpty ?? false);
    if (present.isEmpty) return const <Widget>[];
    return <Widget>[
      SectionTitle(title),
      Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            for (final (label, value) in present)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: MergeSemantics(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[SoftText(label), Text(value!)],
                  ),
                ),
              ),
          ],
        ),
      ),
    ];
  }
}

class _ChildHeading extends StatelessWidget {
  const _ChildHeading({required this.child, required this.repository});

  final ChildSummary child;
  final FamilyPortalRepository repository;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        ChildAvatar(child: child, repository: repository),
        const SizedBox(width: 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                child.fullName,
                style: EscuelitasTheme.display(fontSize: 18),
              ),
              SoftText(child.schoolName),
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: <Widget>[
                  if (child.categoryName != null) Tag(child.categoryName!),
                  Tag(child.teamName ?? 'Sin equipo asignado'),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return MergeSemantics(
      child: Column(
        children: <Widget>[
          Text(value, style: EscuelitasTheme.display(fontSize: 20)),
          SoftText(label),
        ],
      ),
    );
  }
}
