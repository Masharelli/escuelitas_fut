import 'package:flutter/material.dart';

import '../../app/theme.dart';

/// Marco de los formularios de cuenta: título, explicación y contenido.
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({
    super.key,
    required this.title,
    required this.subtitle,
    required this.children,
  });

  final String title;
  final String subtitle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Container(
                padding: const EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: EscuelitasColors.surface,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: EscuelitasColors.outlineVariant),
                ),
                child: AutofillGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      Semantics(
                        header: true,
                        child: Text(
                          title,
                          style: EscuelitasTheme.display(fontSize: 28),
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        subtitle,
                        style: const TextStyle(
                          color: EscuelitasColors.inkSoft,
                          fontSize: 14,
                          height: 1.4,
                        ),
                      ),
                      const SizedBox(height: 20),
                      ...children,
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class PasswordField extends StatefulWidget {
  const PasswordField({
    super.key,
    this.fieldKey,
    required this.controller,
    required this.enabled,
    required this.onSubmitted,
    this.label,
    this.hint,
    this.helper,
    this.isNew = false,
  });

  final Key? fieldKey;
  final TextEditingController controller;
  final bool enabled;
  final VoidCallback onSubmitted;
  final String? label;
  final String? hint;
  final String? helper;
  final bool isNew;

  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool _visible = false;

  @override
  Widget build(BuildContext context) {
    return TextField(
      key: widget.fieldKey,
      controller: widget.controller,
      obscureText: !_visible,
      enabled: widget.enabled,
      textInputAction: TextInputAction.done,
      autofillHints: <String>[
        widget.isNew ? AutofillHints.newPassword : AutofillHints.password,
      ],
      onSubmitted: (_) => widget.onSubmitted(),
      decoration: InputDecoration(
        labelText: widget.label,
        hintText: widget.hint,
        helperText: widget.helper,
        suffixIcon: IconButton(
          tooltip: _visible ? 'Ocultar contraseña' : 'Mostrar contraseña',
          onPressed: () => setState(() => _visible = !_visible),
          icon: Icon(
            _visible
                ? Icons.visibility_off_outlined
                : Icons.visibility_outlined,
            color: EscuelitasColors.inkSoft,
          ),
        ),
      ),
    );
  }
}

class AlertBanner extends StatelessWidget {
  const AlertBanner({
    super.key,
    this.bannerKey,
    required this.message,
    required this.isError,
  });

  final Key? bannerKey;
  final String message;
  final bool isError;

  @override
  Widget build(BuildContext context) {
    final bg =
        isError
            ? EscuelitasColors.dangerContainer
            : EscuelitasColors.tertiaryContainer;
    final fg =
        isError
            ? EscuelitasColors.onDangerContainer
            : EscuelitasColors.onTertiaryContainer;

    return Semantics(
      liveRegion: true,
      child: Container(
        key: bannerKey,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Icon(
              isError
                  ? Icons.error_outline_rounded
                  : Icons.info_outline_rounded,
              color: fg,
              size: 19,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: TextStyle(
                  color: fg,
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  height: 1.35,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
