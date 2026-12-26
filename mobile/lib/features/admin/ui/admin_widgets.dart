import 'package:flutter/material.dart';

import '../../../app/theme.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/panel.dart';
import '../data/admin_repository.dart';
import 'admin_meta.dart';

const adminIcons = <String, IconData>{
  'alumnos': Icons.badge_outlined,
  'equipos': Icons.groups_outlined,
  'equipo': Icons.groups_outlined,
  'equipos-liga': Icons.groups_outlined,
  'equipo-liga': Icons.groups_outlined,
  'temporadas': Icons.calendar_month_outlined,
  'temporada': Icons.calendar_month_outlined,
  'posiciones-liga': Icons.leaderboard_outlined,
  'inscripciones-liga': Icons.receipt_long_outlined,
  'partido-liga': Icons.sports_soccer,
  'calendario': Icons.calendar_month_outlined,
  'sesiones': Icons.fact_check_outlined,
  'sesion': Icons.fact_check_outlined,
  'partidos': Icons.sports_soccer,
  'partido': Icons.sports_soccer,
  'torneos': Icons.emoji_events_outlined,
  'torneo': Icons.emoji_events_outlined,
  'pagos': Icons.payments_outlined,
  'gastos': Icons.receipt_long_outlined,
  'cuotas': Icons.event_repeat_outlined,
  'becas': Icons.school_outlined,
  'finanzas': Icons.insights_outlined,
  'cuentas': Icons.account_balance_wallet_outlined,
  'usuarios': Icons.manage_accounts_outlined,
  'escuela': Icons.apartment_outlined,
  'historial': Icons.history,
  'suscripcion': Icons.card_membership_outlined,
  'avisos': Icons.notifications_none_rounded,
  'live': Icons.sports_score,
};

/// Secciones cuyas filas son personas y se reconocen por sus iniciales.
const _peopleSections = {
  'alumnos',
  'equipo',
  'cuentas',
  'usuarios',
  'sesion',
  'partido',
  'equipo-liga',
  'partido-liga',
};

/// Fila de cualquier listado: quién o cuándo, qué, en qué estado y cuánto.
class AdminRecord extends StatelessWidget {
  const AdminRecord({
    super.key,
    required this.row,
    required this.section,
    required this.forms,
    required this.loadImage,
    required this.onAction,
    required this.onLink,
    this.onOpen,
  });

  final AdminRow row;
  final String section;
  final Map<String, AdminForm> forms;
  final Future<String> Function(String path) loadImage;
  final void Function(String action) onAction;
  final void Function(String url, bool external) onLink;
  final VoidCallback? onOpen;

  @override
  Widget build(BuildContext context) {
    final meta = AdminMeta.parse(row.subtitle);
    final detail = AdminMeta.parse(
      row.detail?.contains('\n') == true ? null : row.detail,
    );
    final text = <String>[
      if (meta.date case final EventDate date) date.time,
      ...meta.text.where((part) => part != 'Activo'),
    ].join(' · ');
    final statuses = [
      ...meta.statuses,
      if (row.image == null) ...detail.statuses,
    ];
    final actions = row.actions.where(forms.containsKey).toList();
    // Lo habitual (cobrar, reabrir) queda a la vista; el resto, en el menú.
    final inline = actions.where((a) => a.startsWith('mark')).toList();
    final menu = actions.where((a) => !inline.contains(a)).toList();

    // Con letra grande el importe baja y el concepto usa todo el ancho.
    final stacked = MediaQuery.textScalerOf(context).scale(10) > 13;
    final amount = switch (row.amount) {
      final int value => ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * (stacked ? 0.6 : 0.36),
        ),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            formatMoney(value, row.currency),
            style: EscuelitasTheme.display(
              fontSize: 18,
              color:
                  value < 0
                      ? EscuelitasColors.onDangerContainer
                      : EscuelitasColors.ink,
            ),
          ),
        ),
      ),
      null => null,
    };

    return Material(
      type: MaterialType.transparency,
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: EdgeInsets.fromLTRB(16, 12, menu.isEmpty ? 16 : 4, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  if (_leading(meta) case final Widget leading) ...<Widget>[
                    leading,
                    const SizedBox(width: 14),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          row.title,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        if (text.isNotEmpty) ...<Widget>[
                          const SizedBox(height: 2),
                          SoftText(text),
                        ],
                        if (amount != null && stacked) amount,
                        if (statuses.isNotEmpty) ...<Widget>[
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: <Widget>[
                              for (final status in statuses)
                                Tag(status.label, tone: status.tone),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                  if (amount != null && !stacked) ...<Widget>[
                    const SizedBox(width: 10),
                    amount,
                  ],
                  if (meta.score case final String score) ...<Widget>[
                    const SizedBox(width: 10),
                    Text(score, style: EscuelitasTheme.display(fontSize: 20)),
                  ],
                  if (onOpen != null)
                    const Icon(
                      Icons.chevron_right_rounded,
                      color: EscuelitasColors.inkSoft,
                    ),
                  if (menu.isNotEmpty)
                    AdminActionMenu(
                      tooltip: 'Más opciones de ${row.title}',
                      actions: menu,
                      forms: forms,
                      onRow: true,
                      onSelected: onAction,
                    ),
                ],
              ),
              if (row.image case final String path) ...<Widget>[
                const SizedBox(height: 12),
                _RecordImage(key: ValueKey(path), url: loadImage(path)),
              ],
              if (row.detail case final String value
                  when value.isNotEmpty && detail.statuses.isEmpty) ...<Widget>[
                const SizedBox(height: 8),
                for (final line in value.split('\n')) _DetailLine(line),
              ],
              if (inline.isNotEmpty || row.link != null) ...<Widget>[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: <Widget>[
                    for (final action in inline)
                      FilledButton.tonal(
                        style: _compact.copyWith(
                          backgroundColor: const WidgetStatePropertyAll(
                            EscuelitasColors.primaryContainer,
                          ),
                          foregroundColor: const WidgetStatePropertyAll(
                            EscuelitasColors.onPrimaryContainer,
                          ),
                        ),
                        onPressed: () => onAction(action),
                        child: Text(
                          adminActionLabel(action, forms[action]!, onRow: true),
                        ),
                      ),
                    if (row.link case final String link) _linkButton(link),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  static final _compact = ButtonStyle(
    minimumSize: const WidgetStatePropertyAll(Size(44, 44)),
    padding: const WidgetStatePropertyAll(
      EdgeInsets.symmetric(horizontal: 14, vertical: 8),
    ),
    textStyle: const WidgetStatePropertyAll(
      TextStyle(
        fontFamily: EscuelitasTheme.bodyFont,
        fontSize: 13,
        fontWeight: FontWeight.w600,
      ),
    ),
  );

  Widget _linkButton(String link) {
    final whatsapp = Uri.tryParse(link)?.host == 'wa.me';
    return Tooltip(
      message: whatsapp ? 'Enviar recordatorio por WhatsApp' : '',
      child: OutlinedButton.icon(
        style: _compact,
        onPressed: () => onLink(link, row.external),
        icon: Icon(
          whatsapp
              ? Icons.chat_outlined
              : row.external
              ? Icons.open_in_new_rounded
              : Icons.ios_share_rounded,
          size: 17,
        ),
        label: Text(
          row.linkLabel ??
              (whatsapp
                  ? 'Recordar'
                  : row.external
                  ? 'Abrir en el navegador'
                  : 'Compartir invitación'),
        ),
      ),
    );
  }

  Widget? _leading(AdminMeta meta) {
    if (meta.date case final EventDate date) {
      return DateStub.parts(date.weekday, date.day, date.month);
    }
    if (row.destination == 'alumno' ||
        row.destination == 'cuenta' ||
        (_peopleSections.contains(section) &&
            row.destination == null &&
            row.id != 'contacto')) {
      return _Initials(row.title);
    }
    final icon = adminIcons[row.destination];
    return icon == null ? null : AdminIcon(icon);
  }
}

/// `Tutor · Paty Morales` como dato con etiqueta; sin etiqueta, texto simple.
class _DetailLine extends StatelessWidget {
  const _DetailLine(this.line);

  final String line;

  @override
  Widget build(BuildContext context) {
    final parts = line.split(' · ');
    if (parts.length != 2) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: SoftText(line),
      );
    }
    final date = RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(parts[1]);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: MergeSemantics(
        child: Wrap(
          spacing: 8,
          children: <Widget>[
            SoftText(parts[0]),
            Text(
              date ? formatDay(parts[1]) : parts[1],
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}

class _Initials extends StatelessWidget {
  const _Initials(this.name);

  final String name;

  @override
  Widget build(BuildContext context) {
    final initials =
        name
            .trim()
            .split(RegExp(r'\s+'))
            .where((word) => word.isNotEmpty)
            .take(2)
            .map((word) => word.characters.first.toUpperCase())
            .join();
    return ExcludeSemantics(
      child: CircleAvatar(
        radius: 21,
        backgroundColor: EscuelitasColors.primaryContainer,
        child: Text(
          initials,
          textScaler: TextScaler.noScaling,
          style: const TextStyle(
            color: EscuelitasColors.onPrimaryContainer,
            fontSize: 14,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
    );
  }
}

class AdminIcon extends StatelessWidget {
  const AdminIcon(this.icon, {super.key});

  final IconData icon;

  @override
  Widget build(BuildContext context) => Container(
    width: 42,
    height: 42,
    decoration: BoxDecoration(
      color: EscuelitasColors.surfaceContainer,
      borderRadius: BorderRadius.circular(12),
    ),
    child: Icon(icon, color: EscuelitasColors.pitch, size: 22),
  );
}

class AdminActionMenu extends StatelessWidget {
  const AdminActionMenu({
    super.key,
    required this.tooltip,
    required this.actions,
    required this.forms,
    required this.onSelected,
    this.onRow = false,
  });

  final String tooltip;
  final List<String> actions;
  final Map<String, AdminForm> forms;
  final ValueChanged<String> onSelected;
  final bool onRow;

  @override
  Widget build(BuildContext context) => PopupMenuButton<String>(
    tooltip: tooltip,
    icon: const Icon(Icons.more_vert_rounded, color: EscuelitasColors.inkSoft),
    color: EscuelitasColors.surface,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    onSelected: onSelected,
    itemBuilder:
        (_) => <PopupMenuEntry<String>>[
          for (final action in actions)
            PopupMenuItem<String>(
              value: action,
              child: Text(
                adminActionLabel(action, forms[action]!, onRow: onRow),
                style: TextStyle(
                  fontWeight: FontWeight.w500,
                  color:
                      isDestructive(action)
                          ? EscuelitasColors.onDangerContainer
                          : EscuelitasColors.ink,
                ),
              ),
            ),
        ],
  );
}

/// Cifra principal con dos o menos importes de apoyo.
class MoneyPanel extends StatelessWidget {
  const MoneyPanel({
    super.key,
    required this.title,
    required this.main,
    required this.others,
    this.onTap,
    this.onOther,
  });

  final String title;
  final AdminRow main;
  final List<AdminRow> others;
  final VoidCallback? onTap;

  /// Abre el detalle de un importe de apoyo que tenga destino.
  final ValueChanged<AdminRow>? onOther;

  @override
  Widget build(BuildContext context) {
    const soft = TextStyle(
      color: EscuelitasColors.primaryContainer,
      fontSize: 14,
      fontWeight: FontWeight.w500,
    );
    return PitchPanel(
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(title, style: soft),
          const SizedBox(height: 2),
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              formatMoney(main.amount ?? 0, main.currency),
              style: EscuelitasTheme.display(fontSize: 38, color: Colors.white),
            ),
          ),
          if (others.isNotEmpty) const SizedBox(height: 14),
          Wrap(
            spacing: 28,
            runSpacing: 10,
            children: <Widget>[
              for (final row in others)
                InkWell(
                  onTap:
                      onOther == null || row.destination == null
                          ? null
                          : () => onOther!(row),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Text(row.title, style: soft),
                          if (onOther != null && row.destination != null)
                            const Icon(
                              Icons.chevron_right_rounded,
                              size: 18,
                              color: EscuelitasColors.primaryContainer,
                            ),
                        ],
                      ),
                      Text(
                        formatMoney(row.amount ?? 0, row.currency),
                        style: EscuelitasTheme.display(
                          fontSize: 19,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Marcador o cita del partido abierto.
class MatchPanel extends StatelessWidget {
  const MatchPanel(this.subtitle, {super.key});

  final String subtitle;

  @override
  Widget build(BuildContext context) {
    final meta = AdminMeta.parse(subtitle);
    const soft = TextStyle(
      color: EscuelitasColors.primaryContainer,
      fontSize: 15,
      height: 1.4,
    );
    final when = switch (meta.date) {
      final EventDate date =>
        '${date.weekday} ${date.day} ${date.month}, ${date.time}',
      null => null,
    };
    final headline = meta.score ?? when;
    return PitchPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          if (headline != null)
            Text(
              headline,
              style: EscuelitasTheme.display(
                fontSize: meta.score == null ? 26 : 42,
                color: Colors.white,
              ),
            ),
          const SizedBox(height: 4),
          Text(
            [
              ...meta.text,
              for (final status in meta.statuses) status.label,
            ].join(', '),
            style: soft,
          ),
          if (meta.score != null && when != null) Text(when, style: soft),
        ],
      ),
    );
  }
}

/// Accesos del inicio, en cuadrícula por área.
class ModuleGrid extends StatelessWidget {
  const ModuleGrid({super.key, required this.rows, required this.onOpen});

  final List<AdminRow> rows;
  final ValueChanged<AdminRow> onOpen;

  @override
  Widget build(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    return GridView(
      shrinkWrap: true,
      primary: false,
      padding: EdgeInsets.zero,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
        maxCrossAxisExtent: scaler.scale(130),
        mainAxisExtent: 58 + scaler.scale(40),
        mainAxisSpacing: 10,
        crossAxisSpacing: 10,
      ),
      children: <Widget>[
        for (final row in rows)
          Material(
            key: Key('module-${row.id}'),
            color: EscuelitasColors.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: const BorderSide(color: EscuelitasColors.outlineVariant),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => onOpen(row),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: <Widget>[
                    Icon(
                      adminIcons[row.destination] ?? Icons.folder_outlined,
                      color: EscuelitasColors.pitch,
                      size: 24,
                    ),
                    // Una sola palabra se reduce antes que partirse.
                    if (row.title.contains(' '))
                      _title(row.title)
                    else
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        child: _title(row.title),
                      ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _title(String title) => Text(
    title,
    maxLines: 2,
    overflow: TextOverflow.ellipsis,
    style: const TextStyle(
      fontSize: 13,
      height: 1.2,
      fontWeight: FontWeight.w600,
    ),
  );
}

class _RecordImage extends StatelessWidget {
  const _RecordImage({super.key, required this.url});
  final Future<String> url;

  @override
  Widget build(BuildContext context) => FutureBuilder<String>(
    future: url,
    builder:
        (context, snapshot) =>
            snapshot.hasData
                ? ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 220),
                    child: Image.network(
                      snapshot.data!,
                      fit: BoxFit.contain,
                      errorBuilder:
                          (_, _, _) => const SoftText(
                            'Imagen temporalmente no disponible.',
                          ),
                    ),
                  ),
                )
                : snapshot.hasError
                ? const SoftText('Imagen temporalmente no disponible.')
                : const LinearProgressIndicator(),
  );
}
