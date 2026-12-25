import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../shared/widgets/portal_header.dart';
import '../data/family_portal_repository.dart';

const List<({String path, String label, IconData icon})> _tabs =
    <({String path, String label, IconData icon})>[
      (path: '/padres', label: 'Inicio', icon: Icons.home_outlined),
      (
        path: '/padres/hijos',
        label: 'Mis hijos',
        icon: Icons.family_restroom_outlined,
      ),
      (
        path: '/padres/agenda',
        label: 'Agenda',
        icon: Icons.calendar_month_outlined,
      ),
      (path: '/padres/pagos', label: 'Pagos', icon: Icons.payments_outlined),
    ];

/// Encabezado, campana de avisos y navegación inferior del portal de padres.
class FamilyShell extends StatefulWidget {
  const FamilyShell({
    super.key,
    required this.session,
    required this.repository,
    required this.location,
    required this.child,
  });

  final SessionController session;
  final FamilyPortalRepository repository;
  final String location;
  final Widget child;

  @override
  State<FamilyShell> createState() => _FamilyShellState();
}

class _FamilyShellState extends State<FamilyShell> {
  int _unread = 0;
  late int _epoch = widget.session.contextEpoch;

  @override
  void initState() {
    super.initState();
    widget.session.addListener(_onSessionChanged);
    _loadUnread();
  }

  @override
  void didUpdateWidget(FamilyShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.location != widget.location) _loadUnread();
  }

  @override
  void dispose() {
    widget.session.removeListener(_onSessionChanged);
    super.dispose();
  }

  void _onSessionChanged() {
    if (_epoch == widget.session.contextEpoch) return;
    _epoch = widget.session.contextEpoch;
    setState(() => _unread = 0);
    _loadUnread();
  }

  Future<void> _loadUnread() async {
    final schoolId = widget.session.activeSchoolId;
    if (!widget.session.isAuthenticated || schoolId == null) return;
    final epoch = _epoch;
    try {
      final notices = await widget.repository.fetchNotices(schoolId);
      if (mounted && epoch == _epoch) {
        setState(() => _unread = notices.unreadCount);
      }
    } catch (_) {
      // El contador es secundario: la bandeja muestra su propio error.
    }
  }

  @override
  Widget build(BuildContext context) {
    final selected = _tabs.lastIndexWhere(
      (tab) => widget.location.startsWith(tab.path),
    );
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: <Widget>[
            PortalHeader(
              session: widget.session,
              unreadNotices: _unread,
              onOpenNotices: () => context.go('/padres/avisos'),
              onOpenInvitation: () => context.push('/invitacion'),
            ),
            Expanded(child: widget.child),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        backgroundColor: EscuelitasColors.surface,
        indicatorColor: EscuelitasColors.primaryContainer,
        selectedIndex: selected < 0 ? 0 : selected,
        onDestinationSelected: (index) => context.go(_tabs[index].path),
        destinations: <Widget>[
          for (final tab in _tabs)
            NavigationDestination(
              key: Key('tab-${tab.path}'),
              icon: Icon(tab.icon),
              label: tab.label,
            ),
        ],
      ),
    );
  }
}
