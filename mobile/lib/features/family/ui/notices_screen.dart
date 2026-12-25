import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/session_controller.dart';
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
            for (final notice in notices.items)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _NoticeCard(notice: notice),
              ),
          ],
    );
  }
}

class _NoticeCard extends StatelessWidget {
  const _NoticeCard({required this.notice});

  final FamilyNotice notice;

  @override
  Widget build(BuildContext context) {
    final path = appPathForLink(notice.link);
    return Panel(
      onTap: path == null ? null : () => context.go(path),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          if (!notice.read) ...<Widget>[
            const Tag('Nuevo', tone: TagTone.warning),
            const SizedBox(height: 6),
          ],
          Text(
            notice.title,
            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15.5),
          ),
          const SizedBox(height: 2),
          SoftText(notice.body),
          const SizedBox(height: 4),
          SoftText(formatTimeAgo(notice.createdAt)),
        ],
      ),
    );
  }
}
