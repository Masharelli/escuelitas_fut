import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../core/network/api_error.dart';
import '../../../shared/widgets/auth_form.dart';

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key, required this.session});

  final SessionController session;

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final TextEditingController _email = TextEditingController();
  bool _busy = false;
  bool _sent = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    String? error;
    try {
      await widget.session.requestPasswordReset(_email.text);
    } on ApiException catch (e) {
      error = e.message;
    } catch (_) {
      error = 'No pudimos enviar el correo. Inténtalo de nuevo.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = error;
      _sent = error == null;
    });
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Recuperar contraseña',
      subtitle:
          'Te enviaremos un enlace para elegir una nueva. Vence en 15 minutos y se abre en el navegador.',
      children: <Widget>[
        if (_sent)
          const AlertBanner(
            message:
                'Si ese correo tiene una cuenta, el enlace ya va en camino. Revisa también el correo no deseado.',
            isError: false,
          )
        else ...<Widget>[
          TextField(
            key: const Key('forgot-email-field'),
            controller: _email,
            enabled: !_busy,
            keyboardType: TextInputType.emailAddress,
            autocorrect: false,
            autofillHints: const <String>[AutofillHints.email],
            onSubmitted: (_) => _submit(),
            decoration: const InputDecoration(labelText: 'Correo'),
          ),
          if (_error != null) ...<Widget>[
            const SizedBox(height: 14),
            AlertBanner(message: _error!, isError: true),
          ],
          const SizedBox(height: 20),
          FilledButton(
            key: const Key('forgot-submit-button'),
            onPressed: _busy ? null : _submit,
            child: Text(_busy ? 'Enviando…' : 'Enviar enlace'),
          ),
        ],
        const SizedBox(height: 6),
        TextButton(
          onPressed: () => context.go('/login'),
          child: const Text('Volver a iniciar sesión'),
        ),
      ],
    );
  }
}
