import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../app/session_controller.dart';
import '../../app/theme.dart';
import '../../features/auth/data/auth_models.dart';

class PortalHeader extends StatelessWidget {
  const PortalHeader({
    super.key,
    required this.session,
    this.unreadNotices = 0,
    this.onOpenNotices,
  });

  final SessionController session;
  final int unreadNotices;

  /// Sin acción no se muestra la campana de avisos.
  final VoidCallback? onOpenNotices;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final portal = session.activePortal?.displayLabel ?? 'Escuelitas Fut';
        final school = session.activeSchoolLabel;
        final canSwitch =
            session.activePortal != null &&
            (_canSwitchSchool() || session.availablePortals.length > 1);
        final identity = Row(
          children: <Widget>[
            _SchoolCrestBadge(label: school),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    school,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: EscuelitasTheme.display(fontSize: 17),
                  ),
                  Row(
                    children: <Widget>[
                      Flexible(
                        child: Text(
                          portal,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: EscuelitasColors.inkSoft,
                            fontSize: 13,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                      if (canSwitch)
                        const Icon(
                          Icons.unfold_more_rounded,
                          size: 18,
                          color: EscuelitasColors.pitch,
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        );

        return Padding(
          padding: const EdgeInsets.fromLTRB(8, 6, 8, 2),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Semantics(
                  button: canSwitch,
                  label:
                      canSwitch
                          ? 'Cambiar de escuela o portal. Activo: $school, $portal'
                          : null,
                  excludeSemantics: canSwitch,
                  onTap: canSwitch ? () => _openPicker(context) : null,
                  child: InkWell(
                    key: const Key('context-switcher-button'),
                    borderRadius: BorderRadius.circular(16),
                    onTap: canSwitch ? () => _openPicker(context) : null,
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: identity,
                    ),
                  ),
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
                      color: EscuelitasColors.ink,
                    ),
                  ),
                ),
              IconButton(
                key: const Key('account-button'),
                tooltip: 'Mi cuenta',
                onPressed: () => context.push('/cuenta'),
                icon: const Icon(
                  Icons.account_circle_outlined,
                  color: EscuelitasColors.ink,
                ),
              ),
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

  /// Escuelas del portal activo y, si hay más de uno, los demás portales.
  Future<void> _openPicker(BuildContext context) async {
    final portal = session.activePortal;
    final account = session.account;
    if (account == null || portal == null) return;
    final isFamily = portal == PortalKind.family;
    final schools =
        isFamily
            ? session.familySchools
            : account.schools
                .where((s) => s.selectablePortals.contains(portal))
                .toList(growable: false);
    final portals = session.availablePortals;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useRootNavigator: true,
      useSafeArea: true,
      builder: (sheetContext) {
        void choose(VoidCallback select) {
          select();
          Navigator.of(sheetContext).pop();
        }

        Widget heading(String text) => Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
          child: Semantics(
            header: true,
            child: Text(text, style: EscuelitasTheme.display(fontSize: 20)),
          ),
        );

        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                if (schools.length > 1) ...<Widget>[
                  heading('Escuela'),
                  if (isFamily)
                    _PickerTile(
                      tileKey: const Key('school-option-all'),
                      title: 'Todas las escuelas',
                      subtitle: 'Ver agenda combinada de tus hijos',
                      selected: session.activeSchoolId == kAllFamilySchoolsId,
                      onTap:
                          () => choose(
                            () =>
                                session.selectFamilySchool(kAllFamilySchoolsId),
                          ),
                    ),
                  for (final school in schools)
                    _PickerTile(
                      tileKey: Key('school-option-${school.id}'),
                      title: school.name,
                      subtitle:
                          school.kind == OrganizationKind.league
                              ? 'Liga deportiva'
                              : 'Escuela de futbol',
                      selected: session.activeSchoolId == school.id,
                      onTap:
                          () => choose(
                            () =>
                                isFamily
                                    ? session.selectFamilySchool(school.id)
                                    : session.selectPortal(
                                      portal,
                                      preferredSchoolId: school.id,
                                    ),
                          ),
                    ),
                  const SizedBox(height: 12),
                ],
                if (portals.length > 1) ...<Widget>[
                  heading('Portal'),
                  for (final option in portals)
                    _PickerTile(
                      tileKey: Key('portal-option-${option.name}'),
                      title: option.displayLabel,
                      subtitle: _portalSubtitle(option),
                      selected: portal == option,
                      onTap: () => choose(() => session.selectPortal(option)),
                    ),
                ],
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
