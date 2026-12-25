import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/panel.dart';
import '../data/family_portal_models.dart';
import '../data/family_portal_repository.dart';
import 'children_screen.dart';
import 'family_data_view.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({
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
      builder: (context, home) {
        final name = session.account?.displayName?.trim().split(' ').first;
        final charge = home.nextCharge;
        final callup = home.pendingCallup;
        return <Widget>[
          ScreenTitle(name == null || name.isEmpty ? 'Inicio' : 'Hola, $name'),
          const SectionTitle('Por resolver'),
          if (charge != null) ...<Widget>[
            Panel(
              color: const Color(0xFFFDF7EC),
              onTap: () => context.go('/padres/pagos'),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Tag(
                    charge.overdue ? 'Vencida' : 'Por pagar',
                    tone: charge.overdue ? TagTone.danger : TagTone.warning,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    charge.description,
                    style: EscuelitasTheme.display(fontSize: 18),
                  ),
                  SoftText(
                    <String>[
                      charge.childName,
                      charge.schoolName,
                      if (charge.dueDate != null)
                        '${charge.overdue ? 'Venció' : 'Vence'} el ${formatDay(charge.dueDate!)}',
                    ].join(' · '),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    formatMoney(charge.amountCents, charge.currency),
                    style: EscuelitasTheme.display(fontSize: 24),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
          ],
          if (callup != null)
            Panel(
              color: const Color(0xFFF0F6ED),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  const Tag('Por confirmar', tone: TagTone.warning),
                  const SizedBox(height: 6),
                  Text(
                    'Confirmar partido',
                    style: EscuelitasTheme.display(fontSize: 18),
                  ),
                  SoftText(
                    '${callup.childName} · ${callup.startsAt.fullSummaryLabel}\n'
                    '${callup.teamName ?? ''} vs. ${callup.opponentName}',
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton(
                    key: const Key('home-answer-callup-button'),
                    onPressed:
                        () => context.go(
                          '/padres/agenda?fecha=${callup.startsAt.dateKey}',
                        ),
                    child: const Text('Responder convocatoria'),
                  ),
                ],
              ),
            ),
          if (charge == null && callup == null)
            const Panel(
              child: SoftText('Estás al día con tus cuotas y convocatorias.'),
            ),
          const SectionTitle('Lo que viene'),
          if (home.upcoming.isEmpty)
            const Panel(
              child: SoftText(
                'Aún no hay partidos ni entrenamientos programados.',
              ),
            ),
          for (final event in home.upcoming)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Panel(
                onTap:
                    () => context.go(
                      '/padres/agenda?fecha=${event.startsAt.dateKey}',
                    ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      <String>[
                        event.childNames.join(' y '),
                        if (event.teamName != null) event.teamName!,
                      ].join(' · '),
                      style: const TextStyle(
                        color: EscuelitasColors.pitch,
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      event.title,
                      style: EscuelitasTheme.display(fontSize: 18),
                    ),
                    SoftText(
                      <String>[
                        event.kindLabel,
                        event.startsAt.fullSummaryLabel,
                        if (event.location != null) event.location!,
                      ].join(' · '),
                    ),
                  ],
                ),
              ),
            ),
          const SectionTitle('Mis hijos'),
          ...childCards(context, home.children, repository),
        ];
      },
    );
  }
}
