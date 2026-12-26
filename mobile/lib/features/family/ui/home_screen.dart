import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../core/time/school_time.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/panel.dart';
import '../data/family_portal_models.dart';
import '../data/family_portal_repository.dart';
import 'charge_summary.dart';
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
        // El partido por confirmar ya va destacado: no repetirlo en la lista.
        bool isFeatured(UpcomingEvent event) =>
            callup != null
                ? event.startsAt.compareTo(callup.startsAt) == 0 &&
                    event.title.contains(callup.opponentName)
                : event == home.upcoming.first;
        final featured = home.upcoming.where(isFeatured).firstOrNull;
        final rest = home.upcoming.where((e) => e != featured);

        return <Widget>[
          ScreenTitle(name == null || name.isEmpty ? 'Inicio' : 'Hola, $name'),
          const SizedBox(height: 16),
          if (callup != null)
            _NextEvent(
              date: callup.startsAt,
              title: 'vs. ${callup.opponentName}',
              detail: callup.teamName,
              location: featured?.location,
              prompt: '¿${callup.childName} va al partido?',
            )
          else if (featured != null)
            _NextEvent(
              date: featured.startsAt,
              title: featured.title,
              detail: <String>[
                featured.childNames.join(' y '),
                if (featured.teamName != null) featured.teamName!,
              ].join(', '),
              location: featured.location,
            )
          else
            const Panel(
              child: SoftText(
                'Aún no hay partidos ni entrenamientos programados.',
              ),
            ),
          const SizedBox(height: 12),
          if (charge != null)
            Panel(
              onTap: () => context.go('/padres/pagos'),
              child: ChargeSummary(
                charge: charge,
                detail: <String>[
                  charge.childName,
                  if (charge.dueDate != null)
                    '${charge.overdue ? 'venció' : 'vence'} el ${formatDay(charge.dueDate!)}',
                ].join(', '),
              ),
            )
          else
            const Panel(
              child: Row(
                children: <Widget>[
                  Icon(
                    Icons.check_circle_rounded,
                    color: EscuelitasColors.pitch,
                  ),
                  SizedBox(width: 10),
                  Expanded(child: Text('Estás al día con tus cuotas.')),
                ],
              ),
            ),
          if (rest.isNotEmpty) ...<Widget>[
            const SectionTitle('Lo que viene'),
            PanelGroup(
              children: <Widget>[
                for (final event in rest)
                  PanelRow(
                    onTap:
                        () => context.go(
                          '/padres/agenda?fecha=${event.startsAt.dateKey}',
                        ),
                    child: Row(
                      children: <Widget>[
                        DateStub(event.startsAt),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                event.title,
                                style: EscuelitasTheme.display(fontSize: 17),
                              ),
                              const SizedBox(height: 2),
                              SoftText(
                                <String>[
                                  event.startsAt.timeLabel,
                                  if (event.location != null) event.location!,
                                ].join(' · '),
                              ),
                              SoftText(event.childNames.join(' y ')),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ],
          const SectionTitle('Mis hijos'),
          childList(context, home.children, repository),
        ];
      },
    );
  }
}

/// Próximo compromiso de la familia. Con [prompt] pide responder.
class _NextEvent extends StatelessWidget {
  const _NextEvent({
    required this.date,
    required this.title,
    this.detail,
    this.location,
    this.prompt,
  });

  final SchoolLocalDateTime date;
  final String title;
  final String? detail;
  final String? location;
  final String? prompt;

  @override
  Widget build(BuildContext context) {
    const soft = TextStyle(
      color: EscuelitasColors.primaryContainer,
      fontSize: 15,
      height: 1.4,
    );
    void open() => context.go('/padres/agenda?fecha=${date.dateKey}');
    final place = location?.trim() ?? '';
    final who = detail?.trim() ?? '';
    return PitchPanel(
      onTap: open,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            '${date.weekdayShort} ${date.day} ${date.monthShort}, ${date.timeLabel}',
            style: soft.copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            title,
            style: EscuelitasTheme.display(
              fontSize: 30,
              color: Colors.white,
              height: 1.05,
            ),
          ),
          const SizedBox(height: 8),
          if (who.isNotEmpty) Text(who, style: soft),
          if (place.isNotEmpty) Text(place, style: soft),
          if (prompt != null) ...<Widget>[
            const SizedBox(height: 20),
            Text(
              prompt!,
              style: soft.copyWith(
                color: Colors.white,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 10),
            FilledButton(
              key: const Key('home-answer-callup-button'),
              style: FilledButton.styleFrom(
                backgroundColor: Colors.white,
                foregroundColor: EscuelitasColors.pitchDeep,
              ),
              onPressed: open,
              child: const Text('Responder convocatoria'),
            ),
          ],
        ],
      ),
    );
  }
}
