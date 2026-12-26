import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../shared/widgets/state_views.dart';

class NoAccessScreen extends StatefulWidget {
  const NoAccessScreen({super.key, required this.session});

  final SessionController session;

  @override
  State<NoAccessScreen> createState() => _NoAccessScreenState();
}

class _NoAccessScreenState extends State<NoAccessScreen> {
  bool _reloading = false;

  Future<void> _reload() async {
    setState(() => _reloading = true);
    await widget.session.reloadAccount();
    if (mounted) {
      setState(() => _reloading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final name = widget.session.account?.displayName;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          'Escuelitas Fut',
          style: EscuelitasTheme.display(
            fontSize: 20,
            color: EscuelitasColors.pitchDeep,
          ),
        ),
        actions: <Widget>[
          IconButton(
            tooltip: 'Mi cuenta',
            onPressed: () => context.push('/cuenta'),
            icon: const Icon(Icons.manage_accounts_outlined),
          ),
          IconButton(
            key: const Key('no-access-logout-button'),
            tooltip: 'Cerrar sesión',
            onPressed: () => widget.session.logout(),
            icon: const Icon(Icons.logout_rounded),
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(22),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: EmptyStateView(
                icon: Icons.family_restroom_rounded,
                title:
                    name != null && name.trim().isNotEmpty
                        ? 'Hola, $name. Aún no tienes escuelas vinculadas'
                        : 'Tu cuenta aún no tiene escuelas vinculadas',
                description:
                    'Solicita en la escuela de tus hijos tu invitación familiar. En cuanto quede vinculada tu cuenta, actualiza aquí para abrir tu agenda.',
                action: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    FilledButton.icon(
                      key: const Key('reload-access-button'),
                      onPressed: _reloading ? null : _reload,
                      icon: const Icon(Icons.refresh_rounded, size: 18),
                      label: Text(
                        _reloading ? 'Verificando…' : 'Actualizar accesos',
                      ),
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton(
                      key: const Key('no-access-invitation-button'),
                      onPressed: () => context.go('/invitacion'),
                      child: const Text('Tengo una invitación'),
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton(
                      onPressed: () => widget.session.logout(),
                      child: const Text('Cerrar sesión'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
