import 'package:flutter/material.dart';

import '../../app/theme.dart';

class Panel extends StatelessWidget {
  const Panel({
    super.key,
    required this.child,
    this.color = EscuelitasColors.surface,
    this.onTap,
  });

  final Widget child;
  final Color color;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: color,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: EscuelitasColors.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: SizedBox(width: double.infinity, child: child),
        ),
      ),
    );
  }
}

class ScreenTitle extends StatelessWidget {
  const ScreenTitle(this.text, {super.key, this.backTo});

  final String text;

  /// Acción de regreso; sin ella el título no muestra flecha.
  final VoidCallback? backTo;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        if (backTo != null)
          IconButton(
            tooltip: 'Regresar',
            onPressed: backTo,
            icon: const Icon(Icons.arrow_back_rounded),
          ),
        Expanded(
          child: Semantics(
            header: true,
            child: Text(text, style: EscuelitasTheme.display(fontSize: 28)),
          ),
        ),
      ],
    );
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 20, bottom: 10),
      child: Semantics(
        header: true,
        child: Text(text, style: EscuelitasTheme.display(fontSize: 20)),
      ),
    );
  }
}

enum TagTone { neutral, positive, warning, danger }

class Tag extends StatelessWidget {
  const Tag(this.label, {super.key, this.tone = TagTone.neutral});

  final String label;
  final TagTone tone;

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (tone) {
      TagTone.neutral => (
        EscuelitasColors.surfaceContainer,
        EscuelitasColors.inkSoft,
      ),
      TagTone.positive => (
        EscuelitasColors.primaryContainer,
        EscuelitasColors.onPrimaryContainer,
      ),
      TagTone.warning => (
        EscuelitasColors.tertiaryContainer,
        EscuelitasColors.onTertiaryContainer,
      ),
      TagTone.danger => (
        EscuelitasColors.dangerContainer,
        EscuelitasColors.onDangerContainer,
      ),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(7),
      ),
      child: Text(
        label,
        style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w700),
      ),
    );
  }
}

/// Texto secundario de las fichas.
class SoftText extends StatelessWidget {
  const SoftText(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: const TextStyle(
        color: EscuelitasColors.inkSoft,
        fontSize: 13.5,
        height: 1.4,
      ),
    );
  }
}
