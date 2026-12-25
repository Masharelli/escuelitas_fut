import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:go_router/go_router.dart';

import '../features/coach/data/coach_repository.dart';
import '../features/family/data/family_agenda_repository.dart';
import '../features/family/data/family_portal_repository.dart';
import 'router.dart';
import 'session_controller.dart';
import 'theme.dart';

class EscuelitasFutApp extends StatefulWidget {
  const EscuelitasFutApp({
    super.key,
    required this.sessionController,
    required this.familyAgendaRepository,
    required this.familyPortalRepository,
    this.coachRepository,
    this.initialLocation = '/padres',
  });

  final SessionController sessionController;
  final FamilyAgendaRepository familyAgendaRepository;
  final FamilyPortalRepository familyPortalRepository;
  final CoachRepository? coachRepository;
  final String initialLocation;

  @override
  State<EscuelitasFutApp> createState() => _EscuelitasFutAppState();
}

class _EscuelitasFutAppState extends State<EscuelitasFutApp> {
  late final GoRouter _router;

  @override
  void initState() {
    super.initState();
    widget.sessionController.addListener(_forgetImagesOnLogout);
    _router = createAppRouter(
      session: widget.sessionController,
      familyAgendaRepository: widget.familyAgendaRepository,
      familyPortalRepository: widget.familyPortalRepository,
      coachRepository: widget.coachRepository,
      initialLocation: widget.initialLocation,
    );
  }

  /// Las fotos de los hijos no deben sobrevivir al cierre de sesión.
  void _forgetImagesOnLogout() {
    if (widget.sessionController.status != SessionStatus.unauthenticated) {
      return;
    }
    PaintingBinding.instance.imageCache
      ..clear()
      ..clearLiveImages();
  }

  @override
  void dispose() {
    widget.sessionController.removeListener(_forgetImagesOnLogout);
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'Escuelitas Fut',
      debugShowCheckedModeBanner: false,
      theme: EscuelitasTheme.light(),
      locale: const Locale('es', 'MX'),
      supportedLocales: const <Locale>[Locale('es', 'MX'), Locale('es')],
      localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      routerConfig: _router,
    );
  }
}
