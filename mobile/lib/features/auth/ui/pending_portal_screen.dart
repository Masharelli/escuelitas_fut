import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../shared/widgets/portal_header.dart';
import '../../../shared/widgets/state_views.dart';
import '../data/auth_models.dart';

class PendingPortalScreen extends StatelessWidget {
  const PendingPortalScreen({super.key, required this.session});

  final SessionController session;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final portal = session.activePortal;
        final hasFamily = session.familySchools.isNotEmpty;

        return Scaffold(
          body: SafeArea(
            child: Column(
              children: <Widget>[
                PortalHeader(
                  session: session,
                  onOpenInvitation: () => context.push('/invitacion'),
                ),
                Expanded(
                  child: Center(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.all(22),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 440),
                        child: EmptyStateView(
                          icon: Icons.sports_rounded,
                          title:
                              '${portal?.displayLabel ?? 'Este portal'} continúa en el panel web',
                          description:
                              'Usa el panel web para gestionar tu institución.',
                          action:
                              hasFamily
                                  ? FilledButton(
                                    key: const Key('switch-to-family-button'),
                                    onPressed:
                                        () => session.selectPortal(
                                          PortalKind.family,
                                        ),
                                    child: const Text('Ir al Portal de padres'),
                                  )
                                  : null,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
