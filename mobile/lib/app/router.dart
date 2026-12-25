import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../features/auth/data/auth_models.dart';
import '../features/auth/ui/forgot_password_screen.dart';
import '../features/auth/ui/invitation_screen.dart';
import '../features/auth/ui/login_screen.dart';
import '../features/auth/ui/no_access_screen.dart';
import '../features/auth/ui/pending_portal_screen.dart';
import '../features/auth/ui/register_screen.dart';
import '../features/coach/data/coach_repository.dart';
import '../features/coach/ui/coach_event_forms.dart';
import '../features/coach/ui/coach_portal.dart';
import '../features/family/data/family_agenda_repository.dart';
import '../features/family/data/family_portal_repository.dart';
import '../features/family/ui/children_screen.dart';
import '../features/family/ui/family_agenda_screen.dart';
import '../features/family/ui/family_shell.dart';
import '../features/family/ui/home_screen.dart';
import '../features/family/ui/notices_screen.dart';
import '../features/family/ui/payments_screen.dart';
import '../features/family/ui/standings_screen.dart';
import '../shared/widgets/state_views.dart';
import 'session_controller.dart';

const Set<String> _accountPaths = <String>{'/login', '/registro', '/recuperar'};

const Set<String> _entryPaths = <String>{
  ..._accountPaths,
  '/',
  '/cargando',
  '/sin-conexion',
  '/sin-acceso',
  '/portal-pendiente',
};

GoRouter createAppRouter({
  required SessionController session,
  required FamilyAgendaRepository familyAgendaRepository,
  required FamilyPortalRepository familyPortalRepository,
  CoachRepository? coachRepository,
  String initialLocation = '/padres',
}) {
  return GoRouter(
    initialLocation: initialLocation,
    refreshListenable: session,
    redirect: (context, state) {
      final path = state.uri.path;
      final query = state.uri.queryParameters;

      // Conservar contexto de escuela al abrir `/e/{slug}` en cualquier estado de sesión.
      if (path.startsWith('/e/')) {
        final segments = state.uri.pathSegments;
        final slug = segments.length >= 2 ? segments[1] : null;
        if (session.status == SessionStatus.authenticated && slug != null) {
          for (final school in session.familySchools) {
            if (school.id == slug ||
                school.name.toLowerCase().contains(
                  slug.replaceAll('-', ' ').toLowerCase(),
                )) {
              Future<void>.microtask(
                () => session.selectFamilySchool(school.id),
              );
              break;
            }
          }
          return '/padres';
        }
        session.rememberEntryIntent(nextPath: '/padres', schoolHint: slug);
        return '/login?next=%2Fpadres';
      }

      if (path.startsWith('/invitacion/') ||
          path.startsWith('/invitacion-coach/')) {
        session.rememberInvitation(path);
        return '/invitacion';
      }

      if (path == '/login' && session.status == SessionStatus.unauthenticated) {
        session.rememberEntryIntent(
          nextPath: query['next'],
          schoolHint: query['school'] ?? query['e'],
        );
      }

      if (session.status == SessionStatus.bootstrapping) {
        return path == '/cargando' ? null : '/cargando';
      }

      if (session.status == SessionStatus.unverified) {
        return path == '/sin-conexion' ? null : '/sin-conexion';
      }

      if (session.status == SessionStatus.unauthenticated) {
        if (path == '/invitacion' || _accountPaths.contains(path)) return null;
        if (session.pendingInvitationToken != null) return '/invitacion';
        if (path == '/padres' || path.startsWith('/padres/')) {
          final encodedNext = Uri.encodeQueryComponent(state.uri.toString());
          return '/login?next=$encodedNext';
        }
        return '/login';
      }

      // Usuario autenticado
      if (path == '/invitacion') return null;
      if (session.pendingInvitationToken != null &&
          _entryPaths.contains(path)) {
        return '/invitacion';
      }

      if (!session.hasAnySchoolAccess) {
        return path == '/sin-acceso' ? null : '/sin-acceso';
      }

      final inCoach = path == '/coach' || path.startsWith('/coach/');
      if (session.activePortal == PortalKind.coach && coachRepository != null) {
        if (!inCoach) return '/coach';
        if ((path == '/coach/aviso' || path == '/coach/editar-evento') &&
            state.extra == null) {
          return '/coach';
        }
        return null;
      }

      if (session.activePortal != PortalKind.family) {
        return path == '/portal-pendiente' ? null : '/portal-pendiente';
      }

      if (_entryPaths.contains(path) || inCoach) {
        final next = query['next'] ?? '';
        return next.startsWith('/padres/') ? next : '/padres';
      }

      return null;
    },
    routes: <RouteBase>[
      GoRoute(
        path: '/cargando',
        builder:
            (context, state) => const Scaffold(
              body: SafeArea(
                child: LoadingStateView(label: 'Verificando tu sesión…'),
              ),
            ),
      ),
      GoRoute(
        path: '/sin-conexion',
        builder:
            (context, state) => Scaffold(
              body: SafeArea(
                child: ErrorStateView(
                  title: 'No pudimos verificar tu sesión',
                  message:
                      'Tu sesión sigue guardada en este teléfono. Revisa tu conexión e inténtalo de nuevo.',
                  onRetry: session.bootstrap,
                ),
              ),
            ),
      ),
      GoRoute(
        path: '/login',
        builder: (context, state) => LoginScreen(session: session),
      ),
      GoRoute(
        path: '/sin-acceso',
        builder: (context, state) => NoAccessScreen(session: session),
      ),
      GoRoute(
        path: '/portal-pendiente',
        builder: (context, state) => PendingPortalScreen(session: session),
      ),
      GoRoute(
        path: '/registro',
        builder: (context, state) => RegisterScreen(session: session),
      ),
      GoRoute(
        path: '/recuperar',
        builder: (context, state) => ForgotPasswordScreen(session: session),
      ),
      GoRoute(
        path: '/invitacion',
        builder:
            (context, state) => InvitationScreen(
              session: session,
              repository: familyPortalRepository,
              coachRepository: coachRepository,
            ),
      ),
      if (coachRepository != null) ..._coachRoutes(session, coachRepository),
      ShellRoute(
        builder:
            (context, state, child) => FamilyShell(
              session: session,
              repository: familyPortalRepository,
              location: state.uri.path,
              child: child,
            ),
        routes: <RouteBase>[
          _familyRoute(
            '/padres',
            (state) => HomeScreen(
              session: session,
              repository: familyPortalRepository,
            ),
          ),
          _familyRoute(
            '/padres/hijos',
            (state) => ChildrenScreen(
              session: session,
              repository: familyPortalRepository,
            ),
          ),
          _familyRoute('/padres/hijos/:id', (state) {
            final id = state.pathParameters['id']!;
            return ChildDetailScreen(
              key: ValueKey<String>(id),
              session: session,
              repository: familyPortalRepository,
              studentId: id,
            );
          }),
          _familyRoute(
            '/padres/agenda',
            (state) => FamilyAgendaScreen(
              session: session,
              repository: familyAgendaRepository,
              initialDate: state.uri.queryParameters['fecha'],
            ),
          ),
          _familyRoute(
            '/padres/agenda/posiciones',
            (state) => StandingsScreen(
              session: session,
              repository: familyPortalRepository,
            ),
          ),
          _familyRoute(
            '/padres/pagos',
            (state) => PaymentsScreen(
              session: session,
              repository: familyPortalRepository,
            ),
          ),
          _familyRoute(
            '/padres/avisos',
            (state) => NoticesScreen(
              session: session,
              repository: familyPortalRepository,
            ),
          ),
        ],
      ),
      GoRoute(
        path: '/e/:slug',
        builder:
            (context, state) =>
                const Scaffold(body: SafeArea(child: LoadingStateView())),
      ),
    ],
  );
}

GoRoute _familyRoute(String path, Widget Function(GoRouterState) build) {
  return GoRoute(
    path: path,
    pageBuilder:
        (context, state) =>
            NoTransitionPage<void>(key: state.pageKey, child: build(state)),
  );
}

List<GoRoute> _coachRoutes(
  SessionController session,
  CoachRepository repository,
) => [
  _familyRoute(
    '/coach',
    (_) => CoachHome(session: session, repository: repository),
  ),
  _familyRoute(
    '/coach/equipos/:team',
    (state) => CoachTeamScreen(
      key: ValueKey(session.contextEpoch),
      session: session,
      repository: repository,
      schoolId: session.activeSchoolId!,
      teamId: state.pathParameters['team']!,
    ),
  ),
  for (final kind in CoachEventKind.values)
    _familyRoute(
      '/coach/equipos/:team/${kind.resource}',
      (state) => CoachEventsScreen(
        key: ValueKey(session.contextEpoch),
        session: session,
        repository: repository,
        schoolId: session.activeSchoolId!,
        teamId: state.pathParameters['team']!,
        kind: kind,
      ),
    ),
  for (final kind in CoachEventKind.values)
    for (final resource in [
      'callups',
      if (kind == CoachEventKind.match) 'result' else 'attendance',
    ])
      _familyRoute(
        '/coach/eventos/${kind.resource}/:id/$resource',
        (state) => CoachEventActionScreen(
          key: ValueKey(session.contextEpoch),
          session: session,
          repository: repository,
          schoolId: session.activeSchoolId!,
          kind: kind,
          eventId: state.pathParameters['id']!,
          resource: resource,
        ),
      ),
  _familyRoute(
    '/coach/avisos',
    (_) => CoachInbox(
      key: ValueKey(session.contextEpoch),
      session: session,
      repository: repository,
      schoolId: session.activeSchoolId!,
    ),
  ),
  _familyRoute(
    '/coach/aviso',
    (state) => CoachNoticeEditor(session: session, extra: state.extra),
  ),
  _familyRoute('/coach/editar-evento', (state) {
    final editor = state.extra as EventEditorDestination;
    return CoachEventEditor(
      session: session,
      kind: editor.kind,
      startsAtLocal: editor.initial,
      event: editor.event,
      onSave: editor.save,
    );
  }),
];
