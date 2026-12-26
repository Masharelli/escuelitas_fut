import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app/app.dart';
import 'app/session_controller.dart';
import 'core/config/api_config.dart';
import 'core/network/api_client.dart';
import 'core/storage/secure_token_store.dart';
import 'features/admin/data/admin_repository.dart';
import 'features/auth/data/auth_repository.dart';
import 'features/coach/data/coach_repository.dart';
import 'features/family/data/family_agenda_repository.dart';
import 'features/family/data/family_portal_repository.dart';
import 'features/family/data/family_payments_repository.dart';

void registerFontLicenses() {
  LicenseRegistry.addLicense(() async* {
    final bricolageLicense = await rootBundle.loadString(
      'assets/fonts/BricolageGrotesque-OFL.txt',
    );
    yield LicenseEntryWithLineBreaks(const <String>[
      'Bricolage Grotesque',
    ], bricolageLicense);

    final interLicense = await rootBundle.loadString(
      'assets/fonts/Inter-OFL.txt',
    );
    yield LicenseEntryWithLineBreaks(const <String>['Inter'], interLicense);
  });
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  registerFontLicenses();

  final apiConfig = ApiConfig.fromEnvironment();
  final tokenStore = FlutterSecureTokenStore();

  late final SessionController sessionController;
  final apiClient = MobileApiClient(
    config: apiConfig,
    tokenStore: tokenStore,
    onSessionInvalidated: () => sessionController.handleRemoteInvalidation(),
  );

  final authRepository = HttpAuthRepository(apiClient);
  final familyAgendaRepository = HttpFamilyAgendaRepository(apiClient);
  sessionController = SessionController(authRepository: authRepository);

  // Iniciar restauración de sesión sin bloquear el primer fotograma.
  // ignore: unawaited_futures
  sessionController.bootstrap();

  runApp(
    EscuelitasFutApp(
      sessionController: sessionController,
      familyAgendaRepository: familyAgendaRepository,
      familyPortalRepository: HttpFamilyPortalRepository(apiClient),
      coachRepository: CoachRepository(apiClient),
      adminRepository: AdminRepository(apiClient),
      familyPaymentsRepository: FamilyPaymentsRepository(apiClient),
    ),
  );
}
