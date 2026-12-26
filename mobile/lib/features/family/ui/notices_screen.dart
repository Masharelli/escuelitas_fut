import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/panel.dart';
import '../../../shared/widgets/state_views.dart';
import '../data/family_portal_models.dart';
import '../data/family_portal_repository.dart';
import 'family_data_view.dart';

class NoticesScreen extends StatelessWidget {
  const NoticesScreen({
    super.key,
    required this.session,
    required this.repository,
  });

  final SessionController session;
  final FamilyPortalRepository repository;

  Future<FamilyNotices> _load(String schoolId) async {
    final notices = await repository.fetchNotices(schoolId);
    if (notices.unreadCount > 0) {
      // Igual que en la web, abrir la bandeja los marca como leídos. Si falla,
      // siguen pendientes y se reintenta en la próxima visita.
      unawaited(repository.markNoticesRead(schoolId).catchError((_) {}));
    }
    return notices;
  }

  @override
  Widget build(BuildContext context) {
    return FamilyDataView<FamilyNotices>(
      session: session,
      load: _load,
      builder:
          (context, notices) => <Widget>[
            ScreenTitle('Avisos', backTo: () => context.go('/padres')),
            const SizedBox(height: 14),
            if (notices.items.isEmpty)
              const EmptyStateView(
                icon: Icons.notifications_none_rounded,
                title: 'Sin avisos por ahora',
                description:
                    'Aquí llegarán las cuotas nuevas, los pagos recibidos y los avisos de la escuela.',
              ),
            if (notices.items.isNotEmpty)
              PanelGroup(
                children: <Widget>[
                  for (final notice in notices.items)
                    _NoticeRow(notice: notice),
                ],
              ),
          ],
    );
  }
}

class _NoticeRow extends StatelessWidget {
  const _NoticeRow({required this.notice});

  final FamilyNotice notice;

  @override
  Widget build(BuildContext context) {
    final path = appPathForLink(notice.link);
    return PanelRow(
      onTap: path == null ? null : () => context.go(path),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                if (!notice.read) ...<Widget>[
                  const Tag('Nuevo', tone: TagTone.warning),
                  const SizedBox(height: 6),
                ],
                Text(
                  notice.title,
                  style: TextStyle(
                    fontWeight: notice.read ? FontWeight.w600 : FontWeight.w700,
                    fontSize: 16,
                  ),
                ),
                const SizedBox(height: 2),
                SoftText(notice.body),
                const SizedBox(height: 6),
                Text(
                  formatTimeAgo(notice.createdAt),
                  style: const TextStyle(
                    color: EscuelitasColors.inkSoft,
                    fontSize: 12.5,
                  ),
                ),
              ],
            ),
          ),
          if (path != null)
            const Icon(
              Icons.chevron_right_rounded,
              color: EscuelitasColors.inkSoft,
            ),
        ],
      ),
    );
  }
}
