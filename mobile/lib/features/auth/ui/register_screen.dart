import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../core/network/api_error.dart';
import '../../../shared/widgets/auth_form.dart';
import '../../../shared/open_external.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key, required this.session});

  final SessionController session;

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final TextEditingController _name = TextEditingController();
  final TextEditingController _email = TextEditingController();
  final TextEditingController _password = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    String? error;
    try {
      // Al terminar, el enrutador lleva a la invitación pendiente o al inicio.
      await widget.session.register(
        name: _name.text,
        email: _email.text,
        password: _password.text,
      );
    } on ApiException catch (e) {
      error = e.message;
    } catch (_) {
      error = 'No pudimos crear tu cuenta. Inténtalo de nuevo.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = error;
    });
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Crear cuenta',
      subtitle:
          widget.session.pendingInvitationToken != null
              ? 'Al terminar podrás aceptar la invitación de la escuela.'
              : 'Usa la misma cuenta para todos tus hijos.',
      children: <Widget>[
        TextField(
          key: const Key('register-name-field'),
          controller: _name,
          enabled: !_busy,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          autofillHints: const <String>[AutofillHints.name],
          decoration: const InputDecoration(labelText: 'Tu nombre'),
        ),
        const SizedBox(height: 14),
        TextField(
          key: const Key('register-email-field'),
          controller: _email,
          enabled: !_busy,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.next,
          autocorrect: false,
          autofillHints: const <String>[AutofillHints.email],
          decoration: const InputDecoration(labelText: 'Correo'),
        ),
        const SizedBox(height: 14),
        PasswordField(
          fieldKey: const Key('register-password-field'),
          controller: _password,
          enabled: !_busy,
          onSubmitted: _submit,
          label: 'Contraseña',
          helper: 'Mínimo 8 caracteres',
          isNew: true,
        ),
        if (_error != null) ...<Widget>[
          const SizedBox(height: 14),
          AlertBanner(message: _error!, isError: true),
        ],
        const SizedBox(height: 20),
        FilledButton(
          key: const Key('register-submit-button'),
          onPressed: _busy ? null : _submit,
          child: Text(_busy ? 'Creando cuenta…' : 'Crear cuenta'),
        ),
        const SizedBox(height: 6),
        TextButton(
          onPressed: _busy ? null : () => context.go('/login'),
          child: const Text('Ya tengo cuenta'),
        ),
        if (widget.session.webPage('/privacidad') case final Uri privacy)
          TextButton(
            onPressed: () => openExternal(context, privacy),
            child: const Text('Privacidad'),
          ),
      ],
    );
  }
}
