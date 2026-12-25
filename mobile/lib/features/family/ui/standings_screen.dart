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
              for (final (index, row) in competition.rows.indexed)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Panel(
                    color:
                        row.isOurs
                            ? EscuelitasColors.primaryContainer
                            : EscuelitasColors.surface,
                    child: MergeSemantics(
                      child: Row(
                        children: <Widget>[
                          SizedBox(
                            width: 34,
                            child: Text(
                              '${index + 1}.',
                              style: EscuelitasTheme.display(fontSize: 17),
                            ),
                          ),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Text(
                                  row.teamName,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                SoftText(
                                  '${row.won} G · ${row.drawn} E · ${row.lost} P · Dif. ${row.goalDifference}',
                                ),
                              ],
                            ),
                          ),
                          Text(
                            '${row.points} pts',
                            style: EscuelitasTheme.display(fontSize: 17),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ],
    );
  }
}
