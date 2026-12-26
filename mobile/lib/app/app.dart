import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:go_router/go_router.dart';

import '../features/admin/data/admin_repository.dart';
import '../features/admin/data/export_cache.dart';
import '../features/coach/data/coach_repository.dart';
import '../features/family/data/family_agenda_repository.dart';
import '../features/family/data/family_portal_repository.dart';
import '../features/family/data/family_payments_repository.dart';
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
    this.adminRepository,
    this.familyPaymentsRepository,
    this.initialLocation = '/padres',
  });

  final SessionController sessionController;
  final FamilyAgendaRepository familyAgendaRepository;
  final FamilyPortalRepository familyPortalRepository;
  final CoachRepository? coachRepository;
  final AdminRepository? adminRepository;
  final FamilyPaymentsRepository? familyPaymentsRepository;
  final String initialLocation;

  @override
  State<EscuelitasFutApp> createState() => _EscuelitasFutAppState();
}

class _EscuelitasFutAppState extends State<EscuelitasFutApp>
    with WidgetsBindingObserver {
  late final GoRouter _router;

  @override
  void initState() {
    super.initState();
    widget.sessionController.addListener(_forgetImagesOnLogout);
    if (widget.adminRepository != null) {
      WidgetsBinding.instance.addObserver(this);
      unawaited(clearReportCache(afterRestart: true));
    }
    _router = createAppRouter(
      session: widget.sessionController,
      familyAgendaRepository: widget.familyAgendaRepository,
      familyPortalRepository: widget.familyPortalRepository,
      coachRepository: widget.coachRepository,
      adminRepository: widget.adminRepository,
      familyPaymentsRepository: widget.familyPaymentsRepository,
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
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && widget.adminRepository != null) {
      unawaited(clearReportCache());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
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
      // Hora y batería oscuras también en pantallas sin AppBar.
      builder:
          (_, child) => AnnotatedRegion<SystemUiOverlayStyle>(
            value: SystemUiOverlayStyle.dark,
            child: child!,
          ),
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
