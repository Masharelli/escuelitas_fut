import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../shared/open_external.dart';
import '../../../shared/widgets/auth_form.dart';
import '../../../shared/widgets/panel.dart';
import 'login_view_model.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.session});

  final SessionController session;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  late final LoginViewModel _viewModel;
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _viewModel = LoginViewModel(widget.session);
  }

  @override
  void dispose() {
    _viewModel.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    await _viewModel.submit(
      email: _emailController.text,
      password: _passwordController.text,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: ListenableBuilder(
                listenable: Listenable.merge(<Listenable>[
                  _viewModel,
                  widget.session,
                ]),
                builder: (context, _) {
                  final schoolHint = widget.session.pendingSchoolHint;
                  final banner = widget.session.statusBanner;
                  final error = _viewModel.errorMessage;

                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      PitchPanel(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            const Icon(
                              Icons.sports_soccer_rounded,
                              color: Colors.white,
                              size: 30,
                            ),
                            const SizedBox(height: 16),
                            Text(
                              'Escuelitas Fut',
                              style: EscuelitasTheme.display(
                                fontSize: 32,
                                color: Colors.white,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 26),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 4),
                        child: AutofillGroup(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: <Widget>[
                              if (schoolHint != null) ...<Widget>[
                                Align(
                                  alignment: Alignment.centerLeft,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 10,
                                      vertical: 5,
                                    ),
                                    decoration: BoxDecoration(
                                      color: EscuelitasColors.primaryContainer,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      'Acceso para $schoolHint',
                                      style: const TextStyle(
                                        color:
                                            EscuelitasColors.onPrimaryContainer,
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 12),
                              ],
                              Text(
                                'Iniciar sesión',
                                style: EscuelitasTheme.display(fontSize: 28),
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                'Entra con tu cuenta para revisar la agenda y responder convocatorias.',
                                style: TextStyle(
                                  color: EscuelitasColors.inkSoft,
                                  fontSize: 14,
                                  height: 1.4,
                                ),
                              ),
                              if (widget.session.pendingInvitationToken !=
                                  null) ...<Widget>[
                                const SizedBox(height: 16),
                                const AlertBanner(
                                  message:
                                      'Entra para aceptar la invitación de la escuela.',
                                  isError: false,
                                ),
                              ],
                              if (banner != null) ...<Widget>[
                                const SizedBox(height: 16),
                                AlertBanner(message: banner, isError: false),
                              ],
                              const SizedBox(height: 20),
                              const Text(
                                'Correo',
                                style: TextStyle(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 14,
                                  color: EscuelitasColors.ink,
                                ),
                              ),
                              const SizedBox(height: 6),
                              TextField(
                                key: const Key('login-email-field'),
                                controller: _emailController,
                                keyboardType: TextInputType.emailAddress,
                                textInputAction: TextInputAction.next,
                                autocorrect: false,
                                enableSuggestions: false,
                                autofillHints: const <String>[
                                  AutofillHints.email,
                                ],
                                enabled: !_viewModel.isSubmitting,
                                decoration: const InputDecoration(
                                  hintText: 'tu@correo.com',
                                ),
                              ),
                              const SizedBox(height: 16),
                              const Text(
                                'Contraseña',
                                style: TextStyle(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 14,
                                  color: EscuelitasColors.ink,
                                ),
                              ),
                              const SizedBox(height: 6),
                              PasswordField(
                                fieldKey: const Key('login-password-field'),
                                controller: _passwordController,
                                enabled: !_viewModel.isSubmitting,
                                onSubmitted: _submit,
                                hint: 'Tu contraseña',
                              ),
                              Align(
                                alignment: Alignment.centerRight,
                                child: TextButton(
                                  key: const Key('login-forgot-button'),
                                  style: TextButton.styleFrom(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 4,
                                    ),
                                  ),
                                  onPressed: () => context.go('/recuperar'),
                                  child: const Text('Olvidé mi contraseña'),
                                ),
                              ),
                              if (error != null) ...<Widget>[
                                const SizedBox(height: 16),
                                AlertBanner(
                                  bannerKey: const Key('login-error-banner'),
                                  message: error,
                                  isError: true,
                                ),
                              ],
                              const SizedBox(height: 10),
                              FilledButton(
                                key: const Key('login-submit-button'),
                                onPressed:
                                    _viewModel.isSubmitting ? null : _submit,
                                child:
                                    _viewModel.isSubmitting
                                        ? const Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: <Widget>[
                                            SizedBox(
                                              width: 18,
                                              height: 18,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2.2,
                                                color: Colors.white,
                                              ),
                                            ),
                                            SizedBox(width: 10),
                                            Text('Entrando…'),
                                          ],
                                        )
                                        : const Text('Entrar'),
                              ),
                              const SizedBox(height: 12),
                              OutlinedButton(
                                key: const Key('login-register-button'),
                                onPressed: () => context.go('/registro'),
                                child: const Text('Crear cuenta'),
                              ),
                              TextButton(
                                key: const Key('login-invitation-button'),
                                onPressed: () => context.go('/invitacion'),
                                child: const Text('Tengo una invitación'),
                              ),
                            ],
                          ),
                        ),
                      ),
                      Wrap(
                        alignment: WrapAlignment.center,
                        children: [
                          if (widget.session.webPage('/privacidad')
                              case final Uri privacy)
                            TextButton(
                              onPressed: () => openExternal(context, privacy),
                              child: const Text('Privacidad'),
                            ),
                          if (widget.session.webPage('/soporte')
                              case final Uri support)
                            TextButton(
                              onPressed: () => openExternal(context, support),
                              child: const Text('Soporte'),
                            ),
                        ],
                      ),
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}
