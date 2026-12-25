import 'package:flutter/material.dart';

import '../../app/session_controller.dart';
import '../../app/theme.dart';
import '../../features/auth/data/auth_models.dart';

class PortalHeader extends StatelessWidget {
  const PortalHeader({
    super.key,
    required this.session,
    this.unreadNotices = 0,
    this.onOpenNotices,
    this.onOpenInvitation,
  });

  final SessionController session;
  final int unreadNotices;

  /// Sin acción no se muestra la campana de avisos.
  final VoidCallback? onOpenNotices;
  final VoidCallback? onOpenInvitation;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final activePortal = session.activePortal;
        final canSwitchSchool = _canSwitchSchool();
        final portals = session.availablePortals;

        return Container(
          decoration: const BoxDecoration(
            color: EscuelitasColors.surface,
            border: Border(
              bottom: BorderSide(color: EscuelitasColors.outlineVariant),
            ),
          ),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  _SchoolCrestBadge(label: session.activeSchoolLabel),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          activePortal?.displayLabel ?? 'Escuelitas Fut',
                          style: const TextStyle(
                            color: EscuelitasColors.pitch,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.2,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          session.activeSchoolLabel,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: EscuelitasTheme.display(fontSize: 18),
                        ),
                      ],
                    ),
                  ),
                  if (onOpenInvitation != null)
                    IconButton(
                      tooltip: 'Abrir invitación',
                      onPressed: onOpenInvitation,
                      icon: const Icon(
                        Icons.link,
                        color: EscuelitasColors.inkSoft,
                      ),
                    ),
                  if (onOpenNotices != null)
                    IconButton(
                      key: const Key('notices-button'),
                      tooltip:
                          unreadNotices > 0
                              ? 'Avisos, $unreadNotices sin leer'
                              : 'Avisos',
                      onPressed: onOpenNotices,
                      icon: Badge.count(
                        count: unreadNotices,
                        isLabelVisible: unreadNotices > 0,
                        child: const Icon(
                          Icons.notifications_none_rounded,
                          color: EscuelitasColors.inkSoft,
                        ),
                      ),
                    ),
                  Semantics(
                    button: true,
                    label: 'Cerrar sesión',
                    child: IconButton(
                      key: const Key('logout-button'),
                      tooltip: 'Cerrar sesión',
                      onPressed: () => _confirmLogout(context),
                      icon: const Icon(
                        Icons.logout_rounded,
                        color: EscuelitasColors.inkSoft,
                      ),
                    ),
                  ),
                ],
              ),
              if (canSwitchSchool || portals.length > 1) ...<Widget>[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: <Widget>[
                    if (canSwitchSchool)
                      _ContextActionChip(
                        chipKey: const Key('school-switcher-button'),
                        icon: Icons.swap_horiz_rounded,
                        label: 'Escuela: ${session.activeSchoolLabel}',
                        semanticLabel:
                            'Cambiar de escuela. Activa: ${session.activeSchoolLabel}',
                        onTap: () => _openSchoolPicker(context),
                      ),
                    if (portals.length > 1 && activePortal != null)
                      _ContextActionChip(
                        chipKey: const Key('portal-switcher-button'),
                        icon: Icons.layers_outlined,
                        label: activePortal.displayLabel,
                        semanticLabel:
                            'Cambiar de portal. Activo: ${activePortal.displayLabel}',
                        onTap: () => _openPortalPicker(context, portals),
                      ),
                  ],
                ),
              ],
            ],
          ),
        );
      },
    );
  }

  bool _canSwitchSchool() {
    final portal = session.activePortal;
    final account = session.account;
    if (account == null) return false;
    if (portal == PortalKind.family) {
      return session.familySchools.length > 1;
    }
    if (portal == null) return false;
    return account.schools
            .where((s) => s.selectablePortals.contains(portal))
            .length >
        1;
  }

  Future<void> _openSchoolPicker(BuildContext context) async {
    final portal = session.activePortal;
    final account = session.account;
    if (account == null || portal == null) return;

    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: EscuelitasColors.surface,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (sheetContext) {
        final isFamily = portal == PortalKind.family;
        final candidates =
            isFamily
                ? session.familySchools
                : account.schools
                    .where((s) => s.selectablePortals.contains(portal))
                    .toList(growable: false);

        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Text(
                    'Seleccionar escuela',
                    style: EscuelitasTheme.display(fontSize: 20),
                  ),
                ),
                const SizedBox(height: 10),
                if (isFamily && candidates.length > 1)
                  _PickerTile(
                    tileKey: const Key('school-option-all'),
                    title: 'Todas las escuelas',
                    subtitle: 'Ver agenda combinada de tus hijos',
                    selected: session.activeSchoolId == kAllFamilySchoolsId,
                    onTap: () {
                      session.selectFamilySchool(kAllFamilySchoolsId);
                      Navigator.of(sheetContext).pop();
                    },
                  ),
                for (final school in candidates)
                  _PickerTile(
                    tileKey: Key('school-option-${school.id}'),
                    title: school.name,
                    subtitle:
                        school.kind == OrganizationKind.league
                            ? 'Liga deportiva'
                            : 'Escuela de futbol',
                    selected: session.activeSchoolId == school.id,
                    onTap: () {
                      if (isFamily) {
                        session.selectFamilySchool(school.id);
                      } else {
                        session.selectPortal(
                          portal,
                          preferredSchoolId: school.id,
                        );
                      }
                      Navigator.of(sheetContext).pop();
                    },
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _openPortalPicker(
    BuildContext context,
    List<PortalKind> portals,
  ) async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: EscuelitasColors.surface,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (sheetContext) {
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Text(
                    'Cambiar de portal',
                    style: EscuelitasTheme.display(fontSize: 20),
                  ),
                ),
                const SizedBox(height: 10),
                for (final portal in portals)
                  _PickerTile(
                    tileKey: Key('portal-option-${portal.name}'),
                    title: portal.displayLabel,
                    subtitle: _portalSubtitle(portal),
                    selected: session.activePortal == portal,
                    onTap: () {
                      session.selectPortal(portal);
                      Navigator.of(sheetContext).pop();
                    },
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  String _portalSubtitle(PortalKind portal) {
    switch (portal) {
      case PortalKind.family:
        return 'Agenda y convocatorias de tus hijos';
      case PortalKind.coach:
        return 'Equipos asignados y asistencia';
      case PortalKind.admin:
      case PortalKind.owner:
        return 'Gestión operativa de la institución';
    }
  }

  Future<void> _confirmLogout(BuildContext context) async {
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
              child: const Text('Salir'),
            ),
          ],
        );
      },
    );

    if (confirmed == true) {
      await session.logout();
    }
  }
}

class _SchoolCrestBadge extends StatelessWidget {
  const _SchoolCrestBadge({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final trimmed = label.trim();
    final initial =
        trimmed.isNotEmpty ? trimmed.characters.first.toUpperCase() : 'E';
    return ExcludeSemantics(
      child: Container(
        width: 42,
        height: 42,
        decoration: BoxDecoration(
          color: EscuelitasColors.pitch,
          borderRadius: BorderRadius.circular(13),
        ),
        alignment: Alignment.center,
        child: Text(
          initial,
          style: EscuelitasTheme.display(fontSize: 18, color: Colors.white),
        ),
      ),
    );
  }
}

class _ContextActionChip extends StatelessWidget {
  const _ContextActionChip({
    required this.chipKey,
    required this.icon,
    required this.label,
    required this.semanticLabel,
    required this.onTap,
  });

  final Key chipKey;
  final IconData icon;
  final String label;
  final String semanticLabel;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: semanticLabel,
      child: Material(
        color: EscuelitasColors.surfaceContainer,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          key: chipKey,
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 40),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Icon(icon, size: 16, color: EscuelitasColors.pitch),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      label,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: EscuelitasColors.ink,
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  const Icon(
                    Icons.keyboard_arrow_down_rounded,
                    size: 18,
                    color: EscuelitasColors.inkSoft,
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

class _PickerTile extends StatelessWidget {
  const _PickerTile({
    required this.tileKey,
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.onTap,
  });

  final Key tileKey;
  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: ListTile(
        key: tileKey,
        onTap: onTap,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        tileColor:
            selected ? EscuelitasColors.primaryContainer : Colors.transparent,
        title: Text(
          title,
          style: TextStyle(
            fontWeight: FontWeight.w700,
            color:
                selected
                    ? EscuelitasColors.onPrimaryContainer
                    : EscuelitasColors.ink,
          ),
        ),
        subtitle: Text(
          subtitle,
          style: TextStyle(
            fontSize: 13,
            color:
                selected
                    ? EscuelitasColors.onPrimaryContainer
                    : EscuelitasColors.inkSoft,
          ),
        ),
        trailing:
            selected
                ? const Icon(
                  Icons.check_circle_rounded,
                  color: EscuelitasColors.pitch,
                )
                : null,
      ),
    );
  }
}
