import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../core/network/api_error.dart';
import '../../../shared/open_external.dart';
import '../../../shared/widgets/auth_form.dart';
import '../../../shared/widgets/panel.dart';

class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key, required this.session});

  final SessionController session;

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  final _password = TextEditingController();
  bool _expanded = false;
  bool _confirmed = false;
  bool _deleting = false;
  bool _needsTransfer = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    if (_deleting || !_confirmed || _password.text.isEmpty) return;
    setState(() {
      _deleting = true;
      _error = null;
      _needsTransfer = false;
    });
    try {
      await widget.session.deleteAccount(_password.text);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.message;
        _needsTransfer = error.code == 'OWNERSHIP_REQUIRED';
      });
    } catch (_) {
      if (mounted) {
        setState(
          () =>
              _error =
                  'No pudimos confirmar la baja. Revisa tu conexión e inténtalo de nuevo.',
        );
      }
    } finally {
      if (mounted) {
        _password.clear();
        setState(() => _deleting = false);
      }
    }
  }

  Future<void> _confirmLogout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          backgroundColor: EscuelitasColors.surface,
          title: Text(
            'Cerrar sesión',
            style: EscuelitasTheme.display(fontSize: 20),
          ),
          content: const Text(
            'Se cerrará tu sesión en este dispositivo y se borrarán los datos locales.',
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Cancelar'),
            ),
            FilledButton(
              key: const Key('confirm-logout-button'),
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Cerrar sesión'),
            ),
          ],
        );
      },
    );

    if (confirmed == true) {
      await widget.session.logout();
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    return Scaffold(
      appBar: AppBar(title: const Text('Mi cuenta')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (session.account?.displayName case final String name) ...[
              ScreenTitle(name),
              const SizedBox(height: 16),
            ],
            PanelGroup(
              children: [
                ListTile(
                  leading: const Icon(Icons.add_link_rounded),
                  title: const Text('Abrir una invitación'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => context.push('/invitacion'),
                ),
                if (session.webPage('/privacidad') case final Uri privacy)
                  ListTile(
                    leading: const Icon(Icons.privacy_tip_outlined),
                    title: const Text('Privacidad'),
                    trailing: const Icon(Icons.open_in_new_rounded, size: 20),
                    onTap: () => openExternal(context, privacy),
                  ),
                if (session.webPage('/soporte') case final Uri support)
                  ListTile(
                    leading: const Icon(Icons.support_agent_outlined),
                    title: const Text('Soporte'),
                    trailing: const Icon(Icons.open_in_new_rounded, size: 20),
                    onTap: () => openExternal(context, support),
                  ),
                ListTile(
                  key: const Key('logout-button'),
                  leading: const Icon(Icons.logout_rounded),
                  title: const Text('Cerrar sesión'),
                  onTap: _confirmLogout,
                ),
              ],
            ),
            const SizedBox(height: 32),
            Panel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Eliminar cuenta',
                    style: EscuelitasTheme.display(fontSize: 19),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Se cerrarán todas tus sesiones y perderás el acceso a tus organizaciones. Las fichas escolares y los comprobantes quedan bajo resguardo de cada organización.',
                  ),
                  const SizedBox(height: 12),
                  if (!_expanded)
                    OutlinedButton(
                      onPressed: () => setState(() => _expanded = true),
                      child: const Text('Continuar con la eliminación'),
                    )
                  else ...[
                    PasswordField(
                      fieldKey: const Key('delete-account-password'),
                      controller: _password,
                      enabled: !_deleting,
                      onSubmitted: _delete,
                      label: 'Tu contraseña',
                    ),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text(
                        'Confirmo que quiero eliminar mi cuenta',
                      ),
                      value: _confirmed,
                      onChanged:
                          _deleting
                              ? null
                              : (value) =>
                                  setState(() => _confirmed = value == true),
                    ),
                    if (_error case final String message)
                      AlertBanner(message: message, isError: true),
                    if (_needsTransfer)
                      if (session.webPage('/cuenta/eliminar')
                          case final Uri transfer)
                        TextButton(
                          onPressed: () => openExternal(context, transfer),
                          child: const Text(
                            'Transferir la dirección en la web',
                          ),
                        ),
                    FilledButton(
                      key: const Key('delete-account-submit'),
                      style: FilledButton.styleFrom(
                        backgroundColor: Theme.of(context).colorScheme.error,
                        foregroundColor: Theme.of(context).colorScheme.onError,
                      ),
                      onPressed: _confirmed && !_deleting ? _delete : null,
                      child: Text(
                        _deleting ? 'Eliminando…' : 'Eliminar mi cuenta',
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
