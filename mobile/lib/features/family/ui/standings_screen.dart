import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../shared/widgets/panel.dart';
import '../../../shared/widgets/state_views.dart';
import '../data/family_portal_models.dart';
import '../data/family_portal_repository.dart';
import 'family_data_view.dart';

class StandingsScreen extends StatelessWidget {
  const StandingsScreen({
    super.key,
    required this.session,
    required this.repository,
  });

  final SessionController session;
  final FamilyPortalRepository repository;

  @override
  Widget build(BuildContext context) {
    return FamilyDataView<List<Competition>>(
      session: session,
      load: repository.fetchStandings,
      builder:
          (context, competitions) => <Widget>[
            ScreenTitle(
              'Posiciones',
              backTo: () => context.go('/padres/agenda'),
            ),
            const SizedBox(height: 14),
            if (competitions.isEmpty)
              const EmptyStateView(
                icon: Icons.emoji_events_outlined,
                title: 'Sin tablas por ahora',
                description:
                    'Aparecerán cuando la escuela capture las posiciones de un torneo.',
              ),
            for (final competition in competitions) ...<Widget>[
              SectionTitle(competition.name),
              SoftText(competition.formatLabel),
              const SizedBox(height: 8),
              _StandingsTable(competition.rows),
            ],
          ],
    );
  }
}

class _StandingsTable extends StatelessWidget {
  const _StandingsTable(this.rows);

  final List<StandingRow> rows;

  @override
  Widget build(BuildContext context) {
    // Con texto ampliado las columnas no caben: G, E y P bajan al renglón.
    final wide = MediaQuery.textScalerOf(context).scale(10) <= 12;
    const soft = TextStyle(
      color: EscuelitasColors.inkSoft,
      fontSize: 13,
      fontWeight: FontWeight.w600,
    );
    Widget cell(String text, {double width = 30, TextStyle? style}) => SizedBox(
      width: MediaQuery.textScalerOf(context).scale(width),
      child: Text(text, textAlign: TextAlign.end, style: style),
    );
    Widget line({
      required String position,
      required Widget team,
      required List<Widget> cells,
      Color? color,
    }) => Container(
      color: color,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
      child: Row(
        children: <Widget>[
          SizedBox(
            width: MediaQuery.textScalerOf(context).scale(24),
            child: Text(position, style: soft),
          ),
          Expanded(child: team),
          ...cells,
        ],
      ),
    );

    return PanelGroup(
      children: <Widget>[
        ExcludeSemantics(
          child: line(
            position: '',
            team: const Text('Equipo', style: soft),
            cells: <Widget>[
              if (wide)
                for (final label in <String>['G', 'E', 'P'])
                  cell(label, width: 24, style: soft),
              cell('Dif.', width: 36, style: soft),
              cell('Pts.', width: 36, style: soft),
            ],
          ),
        ),
        for (final (index, row) in rows.indexed)
          Semantics(
            label:
                '${index + 1}. ${row.teamName}${row.isOurs ? ', tu equipo' : ''}. '
                '${row.points} puntos. ${row.won} ganados, ${row.drawn} empatados, '
                '${row.lost} perdidos. Diferencia ${row.goalDifference}.',
            excludeSemantics: true,
            child: line(
              color: row.isOurs ? EscuelitasColors.primaryContainer : null,
              position: '${index + 1}',
              team: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    row.teamName,
                    style: TextStyle(
                      fontWeight:
                          row.isOurs ? FontWeight.w700 : FontWeight.w500,
                    ),
                  ),
                  if (!wide)
                    SoftText('${row.won} G · ${row.drawn} E · ${row.lost} P'),
                ],
              ),
              cells: <Widget>[
                if (wide)
                  for (final value in <int>[row.won, row.drawn, row.lost])
                    cell('$value', width: 24),
                cell(
                  row.goalDifference > 0
                      ? '+${row.goalDifference}'
                      : '${row.goalDifference}',
                  width: 36,
                ),
                cell(
                  '${row.points}',
                  width: 36,
                  style: EscuelitasTheme.display(fontSize: 17),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
