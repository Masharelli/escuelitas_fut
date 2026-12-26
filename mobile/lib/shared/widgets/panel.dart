import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../core/time/school_time.dart';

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
          padding: const EdgeInsets.all(16),
          child: SizedBox(width: double.infinity, child: child),
        ),
      ),
    );
  }
}

/// Lista en un solo panel: filas separadas por una línea en vez de una ficha
/// por dato.
class PanelGroup extends StatelessWidget {
  const PanelGroup({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: EscuelitasColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: EscuelitasColors.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: <Widget>[
          for (final (index, child) in children.indexed) ...<Widget>[
            if (index > 0)
              const Divider(
                height: 1,
                indent: 16,
                endIndent: 16,
                color: EscuelitasColors.outlineVariant,
              ),
            child,
          ],
        ],
      ),
    );
  }
}

class PanelRow extends StatelessWidget {
  const PanelRow({super.key, required this.child, this.onTap});

  final Widget child;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: SizedBox(width: double.infinity, child: child),
      ),
    );
  }
}

/// Panel verde con el trazo de media cancha. Es el único elemento de color
/// pleno: máximo uno por pantalla, para lo más importante.
class PitchPanel extends StatelessWidget {
  const PitchPanel({
    super.key,
    required this.child,
    this.onTap,
    this.centered = false,
  });

  final Widget child;
  final VoidCallback? onTap;

  /// Círculo central al medio, para un marcador.
  final bool centered;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: EscuelitasColors.pitchDeep,
      borderRadius: BorderRadius.circular(22),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: CustomPaint(
          painter: _PitchLines(centered),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: SizedBox(width: double.infinity, child: child),
          ),
        ),
      ),
    );
  }
}

class _PitchLines extends CustomPainter {
  const _PitchLines(this.centered);

  final bool centered;

  @override
  void paint(Canvas canvas, Size size) {
    final line =
        Paint()
          ..color = Colors.white.withValues(alpha: 0.11)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2;
    final center = Offset(
      centered ? size.width / 2 : size.width - 64,
      size.height / 2,
    );
    canvas
      ..drawLine(Offset(center.dx, 0), Offset(center.dx, size.height), line)
      ..drawCircle(center, 58, line)
      ..drawCircle(center, 4, line..style = PaintingStyle.fill);
  }

  @override
  bool shouldRepaint(_PitchLines oldDelegate) =>
      oldDelegate.centered != centered;
}

/// Talón de fecha con la hora civil de la escuela.
class DateStub extends StatelessWidget {
  DateStub(SchoolLocalDateTime date, {super.key})
    : weekday = date.weekdayShort,
      day = date.dayNumber,
      month = date.monthShort,
      label = date.fullSummaryLabel;

  const DateStub.parts(this.weekday, this.day, this.month, {super.key})
    : label = '$weekday $day $month';

  final String weekday, day, month, label;

  @override
  Widget build(BuildContext context) {
    const small = TextStyle(
      color: EscuelitasColors.inkSoft,
      fontSize: 12,
      fontWeight: FontWeight.w600,
    );
    return Semantics(
      label: label,
      excludeSemantics: true,
      child: Container(
        constraints: const BoxConstraints(minWidth: 52),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
        decoration: BoxDecoration(
          color: EscuelitasColors.surfaceContainer,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(weekday, style: small),
            Text(
              day,
              style: EscuelitasTheme.display(
                fontSize: 22,
                color: EscuelitasColors.pitch,
              ),
            ),
            Text(month, style: small),
          ],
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
      padding: const EdgeInsets.only(top: 28, bottom: 12),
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

/// Filtro de un toque.
class FilterPill extends StatelessWidget {
  const FilterPill({
    super.key,
    this.pillKey,
    required this.label,
    required this.selected,
    required this.onTap,
    this.icon,
    this.semanticLabel,
  });

  final Key? pillKey;
  final String label;
  final IconData? icon;
  final String? semanticLabel;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fg = selected ? Colors.white : EscuelitasColors.ink;
    return Semantics(
      button: true,
      selected: selected,
      label: semanticLabel ?? label,
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        color: selected ? EscuelitasColors.pitch : EscuelitasColors.surface,
        shape: StadiumBorder(
          side: BorderSide(
            color:
                selected
                    ? EscuelitasColors.pitch
                    : EscuelitasColors.outlineVariant,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: pillKey,
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  if (icon != null) ...<Widget>[
                    Icon(icon, size: 20, color: fg),
                    if (label.isNotEmpty) const SizedBox(width: 5),
                  ],
                  Flexible(
                    child: Text(
                      label,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: fg,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
