import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../core/network/api_error.dart';
import '../../../shared/widgets/auth_form.dart';
import '../../../shared/widgets/panel.dart';
import '../../coach/data/coach_repository.dart';
import '../data/auth_models.dart';
import '../../family/data/family_portal_models.dart' show InvitationPreview;
import '../../family/data/family_portal_repository.dart';

/// Revisa una invitación familiar y la acepta solo tras confirmación explícita.
class InvitationScreen extends StatefulWidget {
  const InvitationScreen({
    super.key,
    required this.session,
    required this.repository,
    this.coachRepository,
  });

  final SessionController session;
  final FamilyPortalRepository repository;
  final CoachRepository? coachRepository;

  @override
  State<InvitationScreen> createState() => _InvitationScreenState();
}

class _InvitationScreenState extends State<InvitationScreen> {
  final TextEditingController _link = TextEditingController();
  InvitationPreview? _preview;
  Json? _staffPreview;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.session.pendingInvitationToken != null) _loadPreview();
  }

  @override
  void dispose() {
    _link.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    String? error;
    try {
      await action();
    } on ApiException catch (e) {
      error = e.message;
      // Un enlace vencido o usado no se recupera: pedir otro.
      if (e.isNotFound) {
        widget.session.discardInvitation();
        _preview = null;
        _staffPreview = null;
      }
    } catch (_) {
      error = 'No pudimos abrir la invitación. Inténtalo de nuevo.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = error;
    });
  }

  Future<void> _loadPreview() async {
    if (widget.session.staffInvitation && !widget.session.isAuthenticated) {
      return;
    }
    await _run(() async {
      final token = widget.session.pendingInvitationToken!;
      if (widget.session.staffInvitation) {
        _staffPreview = await widget.coachRepository!.previewInvitation(token);
      } else {
        _preview = await widget.repository.previewInvitation(token);
      }
    });
  }

  void _openPastedLink() {
    if (widget.coachRepository == null &&
        _link.text.contains('/invitacion-coach/')) {
      setState(
        () =>
            _error =
                'Esa invitación es para personal de la escuela. Ábrela en el navegador.',
      );
      return;
    }
    widget.session.rememberInvitation(_link.text);
    if (widget.session.pendingInvitationToken == null) {
      setState(() => _error = 'Pega el enlace completo de tu invitación.');
      return;
    }
    setState(() => _error = null);
    _loadPreview();
  }

  Future<void> _accept() => _run(() async {
    final router = GoRouter.of(context);
    if (widget.session.staffInvitation) {
      final session = widget.session;
      final epoch = session.contextEpoch;
      final accepted = await widget.coachRepository!.acceptInvitation(
        session.pendingInvitationToken!,
      );
      if (!mounted || session.contextEpoch != epoch) return;
      final portal =
          accepted['role'] == 'coach' ? PortalKind.coach : PortalKind.admin;
      await session.completeStaffInvitation(
        accepted['schoolId'] as String,
        portal,
      );
      if (mounted) {
        router.go(portal == PortalKind.coach ? '/coach' : '/portal-pendiente');
      }
      return;
    }
    final accepted = await widget.repository.acceptInvitation(
      widget.session.pendingInvitationToken!,
    );
    await widget.session.completeInvitation(accepted.schoolId);
    router.go('/padres/hijos/${accepted.studentId}');
  });

  void _cancel() {
    widget.session.discardInvitation();
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(widget.session.isAuthenticated ? '/' : '/login');
    }
  }

  @override
  Widget build(BuildContext context) {
    final preview = _preview;
    final staff = widget.session.staffInvitation;
    final staffPreview = _staffPreview;
    final signedIn = widget.session.isAuthenticated;
    final hasToken = widget.session.pendingInvitationToken != null;

    return AuthScaffold(
      title:
          staff
              ? 'Invitación de personal'
              : (hasToken ? 'Invitación de tutor' : 'Invitación de la escuela'),
      subtitle:
          staffPreview != null
              ? '${staffPreview['schoolName']} te invita a su equipo de trabajo.'
              : staff && !signedIn
              ? 'Usa la cuenta con el correo al que te enviaron la invitación.'
              : preview != null
              ? '${preview.schoolName} te invita a seguir a tu hijo.'
              : 'Copia el enlace que te envió la escuela y pégalo aquí.',
      children: <Widget>[
        if (staffPreview != null)
          Panel(
            child: Text(
              [
                staffPreview['role'] == 'coach'
                    ? 'Entrenador'
                    : 'Administrador',
                if (staffPreview['teamName'] != null) staffPreview['teamName'],
              ].join(' · '),
            ),
          )
        else if (preview != null)
          Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  preview.childName,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 17,
                  ),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: <Widget>[
                    if (preview.categoryName != null)
                      Tag(preview.categoryName!),
                    if (preview.teamName != null) Tag(preview.teamName!),
                  ],
                ),
              ],
            ),
          )
        else if (!hasToken)
          TextField(
            key: const Key('invitation-link-field'),
            controller: _link,
            enabled: !_busy,
            autocorrect: false,
            keyboardType: TextInputType.url,
            onSubmitted: (_) => _openPastedLink(),
            decoration: const InputDecoration(
              labelText: 'Enlace de invitación',
            ),
          ),
        if (_error != null) ...<Widget>[
          const SizedBox(height: 14),
          AlertBanner(message: _error!, isError: true),
        ],
        const SizedBox(height: 20),
        if (preview == null && staffPreview == null && !(staff && !signedIn))
          FilledButton(
            key: const Key('invitation-open-button'),
            onPressed:
                _busy ? null : (hasToken ? _loadPreview : _openPastedLink),
            child: Text(
              _busy
                  ? 'Revisando…'
                  : hasToken
                  ? 'Reintentar'
                  : 'Revisar invitación',
            ),
          )
        else if (signedIn)
          FilledButton(
            key: const Key('invitation-accept-button'),
            onPressed: _busy ? null : _accept,
            child: Text(
              _busy
                  ? 'Vinculando…'
                  : staff
                  ? 'Aceptar invitación'
                  : 'Vincular a mi cuenta',
            ),
          )
        else ...<Widget>[
          FilledButton(
            key: const Key('invitation-register-button'),
            onPressed: () => context.go('/registro'),
            child: const Text('Crear cuenta'),
          ),
          const SizedBox(height: 10),
          OutlinedButton(
            key: const Key('invitation-login-button'),
            onPressed: () => context.go('/login'),
            child: const Text('Ya tengo cuenta'),
          ),
        ],
        const SizedBox(height: 6),
        TextButton(
          onPressed: _busy ? null : _cancel,
          child: const Text('Ahora no'),
        ),
      ],
    );
  }
}
