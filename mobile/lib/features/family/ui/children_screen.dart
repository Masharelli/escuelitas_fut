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

Widget childList(
  BuildContext context,
  List<ChildSummary> children,
  FamilyPortalRepository repository,
) {
  return PanelGroup(
    children: <Widget>[
      for (final child in children)
        PanelRow(
          key: Key('child-card-${child.id}'),
          onTap:
              () =>
                  context.go('/padres/hijos/${Uri.encodeComponent(child.id)}'),
          child: Row(
            children: <Widget>[
              Expanded(
                child: _ChildHeading(child: child, repository: repository),
              ),
              const Icon(
                Icons.chevron_right_rounded,
                color: EscuelitasColors.inkSoft,
              ),
            ],
          ),
        ),
    ],
  );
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
            if (home.children.isNotEmpty)
              childList(context, home.children, repository),
            const SizedBox(height: 16),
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
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              style: TextButton.styleFrom(padding: EdgeInsets.zero),
              onPressed: () => context.go('/padres/hijos'),
              icon: const Icon(Icons.arrow_back_rounded, size: 20),
              label: const Text('Mis hijos'),
            ),
          ),
          const SizedBox(height: 4),
          _ChildHeading(
            child: child.summary,
            repository: repository,
            large: true,
          ),
          const SectionTitle('Estadísticas'),
          Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                _StatRow(<(String, String)>[
                  ('Goles', '${stats['goals']}'),
                  ('Pases de gol', '${stats['assists']}'),
                  ('Partidos', '${stats['matchesPlayed']}'),
                ], fontSize: 32),
                const SizedBox(height: 18),
                _StatRow(<(String, String)>[
                  ('Minutos', '${stats['minutesPlayed']}'),
                  ('Amarillas', '${stats['yellowCards']}'),
                  ('Rojas', '${stats['redCards']}'),
                ]),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Panel(
            child: MergeSemantics(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      const Expanded(
                        child: Text(
                          'Asistencia a entrenamientos',
                          style: TextStyle(fontWeight: FontWeight.w600),
                        ),
                      ),
                      Text(
                        '${stats['attendanceRate']}%',
                        style: EscuelitasTheme.display(fontSize: 19),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  ExcludeSemantics(
                    child: LinearProgressIndicator(
                      value: (stats['attendanceRate'] ?? 0) / 100,
                      minHeight: 8,
                      borderRadius: BorderRadius.circular(4),
                      color: EscuelitasColors.pitch,
                      backgroundColor: EscuelitasColors.chalkDeep,
                    ),
                  ),
                  const SizedBox(height: 8),
                  SoftText(
                    'Asistió a ${stats['sessionsPresent']} de ${stats['sessionsTotal']}',
                  ),
                ],
              ),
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
      PanelGroup(
        children: <Widget>[
          for (final (label, value) in present)
            PanelRow(
              child: MergeSemantics(
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  spacing: 16,
                  children: <Widget>[
                    SoftText(label),
                    Text(
                      value!,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    ];
  }
}

class _ChildHeading extends StatelessWidget {
  const _ChildHeading({
    required this.child,
    required this.repository,
    this.large = false,
  });

  final ChildSummary child;
  final FamilyPortalRepository repository;

  /// Encabezado de la ficha: foto grande y nombre como título de pantalla.
  final bool large;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        ChildAvatar(
          child: child,
          repository: repository,
          size: large ? 84 : 52,
        ),
        SizedBox(width: large ? 18 : 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Semantics(
                header: large,
                child: Text(
                  child.fullName,
                  style: EscuelitasTheme.display(fontSize: large ? 26 : 17),
                ),
              ),
              const SizedBox(height: 2),
              SoftText(child.schoolName),
              const SizedBox(height: 8),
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

class _StatRow extends StatelessWidget {
  const _StatRow(this.stats, {this.fontSize = 20});

  final List<(String, String)> stats;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        for (final (label, value) in stats)
          Expanded(
            child: MergeSemantics(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    value,
                    style: EscuelitasTheme.display(fontSize: fontSize),
                  ),
                  SoftText(label),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
