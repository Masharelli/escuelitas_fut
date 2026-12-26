import 'package:flutter/foundation.dart';

import '../core/network/api_error.dart';
import '../features/auth/data/auth_models.dart';
import '../features/auth/data/auth_repository.dart';
import '../shared/format.dart';

enum SessionStatus {
  bootstrapping,

  /// Hay una sesión guardada, pero no se pudo verificar con el servidor.
  unverified,
  unauthenticated,
  authenticated,
}

const String kAllFamilySchoolsId = 'all';

/// Estado raíz de sesión, escuela activa y portal activo.
/// Independiente de las cookies web (`active_school` y `family_school`).
/// Incrementa `contextEpoch` en cada cambio de escuela, portal o cuenta para
/// descartar respuestas en vuelo de un contexto anterior.
class SessionController extends ChangeNotifier {
  SessionController({required AuthRepository authRepository})
    : _authRepository = authRepository;

  final AuthRepository _authRepository;

  SessionStatus _status = SessionStatus.bootstrapping;
  AccountProfile? _account;
  PortalKind? _activePortal;
  String? _activeSchoolId;
  String? _pendingNextPath;
  String? _pendingSchoolHint;
  String? _pendingInvitationToken;
  bool _staffInvitation = false;
  String? _statusBanner;
  int _contextEpoch = 0;

  SessionStatus get status => _status;
  AccountProfile? get account => _account;
  PortalKind? get activePortal => _activePortal;
  String? get activeSchoolId => _activeSchoolId;
  String? get pendingNextPath => _pendingNextPath;
  String? get pendingSchoolHint => _pendingSchoolHint;
  String? get statusBanner => _statusBanner;

  /// Invitación abierta antes de iniciar sesión. Vive solo en memoria.
  String? get pendingInvitationToken => _pendingInvitationToken;
  bool get staffInvitation => _staffInvitation;
  int get contextEpoch => _contextEpoch;

  bool get isAuthenticated =>
      _status == SessionStatus.authenticated && _account != null;

  bool get hasAnySchoolAccess => _account?.hasAnyAccess ?? false;

  List<SchoolAccess> get familySchools =>
      _account?.familySchools ?? const <SchoolAccess>[];

  SchoolAccess? get selectedConcreteSchool {
    final acc = _account;
    final id = _activeSchoolId;
    if (acc == null || id == null || id == kAllFamilySchoolsId) return null;
    for (final school in acc.schools) {
      if (school.id == id) return school;
    }
    return null;
  }

  String get activeSchoolLabel {
    if (_activeSchoolId == kAllFamilySchoolsId) {
      return 'Todas las escuelas';
    }
    return selectedConcreteSchool?.name ?? 'Sin escuela';
  }

  /// Portales disponibles para cambiar desde el encabezado según la escuela activa.
  List<PortalKind> get availablePortals {
    final acc = _account;
    if (acc == null || acc.schools.isEmpty) return const <PortalKind>[];
    final concrete = selectedConcreteSchool;
    if (concrete != null) {
      return concrete.selectablePortals;
    }
    final union = <PortalKind>[];
    for (final school in acc.schools) {
      for (final portal in school.selectablePortals) {
        if (!union.contains(portal)) union.add(portal);
      }
    }
    return union;
  }

  /// Registra destino y pista de escuela desde enlaces entrantes sin disparar
  /// `notifyListeners()` síncronamente dentro de `GoRouter.redirect`.
  void rememberEntryIntent({String? nextPath, String? schoolHint}) {
    if (nextPath != null &&
        nextPath.startsWith('/') &&
        !nextPath.startsWith('//')) {
      _pendingNextPath = nextPath;
    }
    if (schoolHint != null && schoolHint.trim().isNotEmpty) {
      _pendingSchoolHint = schoolHint.trim();
    }
  }

  /// No notifica: también se invoca dentro de `GoRouter.redirect`.
  void rememberInvitation(String linkOrToken) {
    _staffInvitation =
        Uri.tryParse(linkOrToken.trim())?.path.contains('/invitacion-coach/') ??
        false;
    _pendingInvitationToken = parseInvitationToken(linkOrToken);
  }

  void discardInvitation() {
    _pendingInvitationToken = null;
    _staffInvitation = false;
  }

  /// Tras vincular a un hijo recarga accesos y abre su escuela.
  Future<void> completeInvitation(String schoolId) async {
    discardInvitation();
    _pendingNextPath = '/padres';
    _pendingSchoolHint = schoolId;
    await reloadAccount();
  }

  Future<void> completeStaffInvitation(
    String schoolId,
    PortalKind portal,
  ) async {
    discardInvitation();
    await reloadAccount();
    if (isAuthenticated) selectPortal(portal, preferredSchoolId: schoolId);
  }

  Future<void> requestPasswordReset(String email) =>
      _authRepository.requestPasswordReset(email);

  Uri? webPage(String path) => _authRepository.webPage(path);

  Future<void> deleteAccount(String password) async {
    await _authRepository.deleteAccount(password);
    try {
      await _authRepository.clearLocalSession();
    } finally {
      discardInvitation();
      _resetToUnauthenticated(banner: 'Tu cuenta se eliminó.');
    }
  }

  void clearBanner() {
    if (_statusBanner == null) return;
    _statusBanner = null;
    notifyListeners();
  }

  Future<void> bootstrap() async {
    _status = SessionStatus.bootstrapping;
    notifyListeners();

    try {
      final restored = await _authRepository.restoreSession();
      if (!restored) {
        _resetToUnauthenticated();
        return;
      }
      final profile = await _authRepository.fetchAccount();
      _applyAccountProfile(profile);
    } on ApiException catch (error) {
      if (error.isUnauthorized) {
        await _authRepository.clearLocalSession();
        _resetToUnauthenticated();
        return;
      }
      // Sin red o con el servidor caído la sesión sigue vigente: ofrecer reintento.
      _setUnverified();
    } catch (_) {
      _setUnverified();
    }
  }

  void _setUnverified() {
    _status = SessionStatus.unverified;
    notifyListeners();
  }

  Future<void> login({required String email, required String password}) async {
    _statusBanner = null;
    await _authRepository.login(email: email, password: password);
    final profile = await _authRepository.fetchAccount();
    _applyAccountProfile(profile);
  }

  Future<void> register({
    required String name,
    required String email,
    required String password,
  }) async {
    _statusBanner = null;
    await _authRepository.register(
      name: name,
      email: email,
      password: password,
    );
    _applyAccountProfile(await _authRepository.fetchAccount());
  }

  /// Recarga `/me` (p. ej. tras recibir un 403 al retirarse un permiso o desde cuenta sin vínculo).
  Future<void> reloadAccount({String? bannerMessage}) async {
    try {
      final profile = await _authRepository.fetchAccount();
      if (bannerMessage != null) {
        _statusBanner = bannerMessage;
      }
      _applyAccountProfile(profile);
    } on ApiException catch (error) {
      if (error.isUnauthorized) {
        await _authRepository.clearLocalSession();
        _resetToUnauthenticated(
          banner: 'Tu sesión expiró o cambió. Inicia sesión nuevamente.',
        );
        return;
      }
      _dropAccountUntilVerified();
    } catch (_) {
      _dropAccountUntilVerified();
    }
  }

  /// No se confirmaron los accesos vigentes: ocultar los datos en memoria y
  /// conservar la sesión guardada hasta poder verificarla.
  void _dropAccountUntilVerified() {
    _contextEpoch++;
    _account = null;
    _setUnverified();
  }

  void selectFamilySchool(String schoolId) {
    final fam = familySchools;
    if (fam.isEmpty) return;
    final allowed =
        (schoolId == kAllFamilySchoolsId && fam.length > 1) ||
        fam.any((school) => school.id == schoolId);
    if (!allowed) return;
    if (_activePortal == PortalKind.family && _activeSchoolId == schoolId) {
      return;
    }
    _contextEpoch++;
    _activePortal = PortalKind.family;
    _activeSchoolId = schoolId;
    notifyListeners();
  }

  void selectPortal(PortalKind portal, {String? preferredSchoolId}) {
    final acc = _account;
    if (acc == null) return;

    if (portal == PortalKind.family) {
      final fam = familySchools;
      if (fam.isEmpty) return;
      final candidate = preferredSchoolId ?? _activeSchoolId;
      final resolvedSchoolId =
          (candidate != null && fam.any((s) => s.id == candidate))
              ? candidate
              : (fam.length == 1 ? fam.first.id : kAllFamilySchoolsId);
      if (_activePortal == PortalKind.family &&
          _activeSchoolId == resolvedSchoolId) {
        return;
      }
      _contextEpoch++;
      _activePortal = PortalKind.family;
      _activeSchoolId = resolvedSchoolId;
      notifyListeners();
      return;
    }

    // Para personal (coach/admin) exigir siempre una escuela concreta autorizada.
    final matchingSchools = acc.schools
        .where((s) => s.selectablePortals.contains(portal))
        .toList(growable: false);
    if (matchingSchools.isEmpty) return;

    final candidate = preferredSchoolId ?? _activeSchoolId;
    final chosen = matchingSchools.firstWhere(
      (s) => s.id == candidate,
      orElse: () => matchingSchools.first,
    );

    if (_activePortal == portal && _activeSchoolId == chosen.id) {
      return;
    }
    _contextEpoch++;
    _activePortal = portal;
    _activeSchoolId = chosen.id;
    notifyListeners();
  }

  Future<void> logout() async {
    final result = await _authRepository.logout();
    discardInvitation();
    _resetToUnauthenticated(
      banner:
          result.confirmedRemotely
              ? null
              : 'Cerraste sesión sin conexión. Borramos los datos locales de este dispositivo.',
    );
  }

  /// Invocado por `MobileApiClient` cuando una renovación es rechazada por revocación o `sessionVersion`.
  void handleRemoteInvalidation() {
    _resetToUnauthenticated(
      banner: 'Tu sesión finalizó. Inicia sesión para continuar.',
    );
  }

  void _applyAccountProfile(AccountProfile profile) {
    _contextEpoch++;
    _account = profile;
    _status = SessionStatus.authenticated;

    if (profile.schools.isEmpty) {
      _activePortal = null;
      _activeSchoolId = null;
      _pendingNextPath = null;
      _pendingSchoolHint = null;
      notifyListeners();
      return;
    }

    final hintedSchool = _matchSchoolHint(profile.schools, _pendingSchoolHint);
    final wantsFamilyNext =
        _pendingNextPath != null && _pendingNextPath!.startsWith('/padres');

    // Resolver portal activo conservando selección válida previa o intención de entrada.
    PortalKind nextPortal;
    if (wantsFamilyNext && profile.familySchools.isNotEmpty) {
      nextPortal = PortalKind.family;
    } else if (_activePortal != null &&
        profile.schools.any(
          (s) => s.selectablePortals.contains(_activePortal),
        )) {
      nextPortal = _activePortal!;
    } else if (hintedSchool != null &&
        hintedSchool.selectablePortals.isNotEmpty) {
      nextPortal =
          hintedSchool.hasFamilyPortal
              ? PortalKind.family
              : hintedSchool.selectablePortals.first;
    } else if (profile.familySchools.isNotEmpty) {
      nextPortal = PortalKind.family;
    } else {
      nextPortal = profile.schools.first.selectablePortals.first;
    }

    String nextSchoolId;
    if (nextPortal == PortalKind.family) {
      final fam = profile.familySchools;
      if (hintedSchool != null && fam.any((s) => s.id == hintedSchool.id)) {
        nextSchoolId = hintedSchool.id;
      } else if (_activeSchoolId != null &&
          ((_activeSchoolId == kAllFamilySchoolsId && fam.length > 1) ||
              fam.any((s) => s.id == _activeSchoolId))) {
        nextSchoolId = _activeSchoolId!;
      } else {
        nextSchoolId = fam.first.id;
      }
    } else {
      final allowed = profile.schools
          .where((s) => s.selectablePortals.contains(nextPortal))
          .toList(growable: false);
      if (hintedSchool != null && allowed.any((s) => s.id == hintedSchool.id)) {
        nextSchoolId = hintedSchool.id;
      } else if (_activeSchoolId != null &&
          allowed.any((s) => s.id == _activeSchoolId)) {
        nextSchoolId = _activeSchoolId!;
      } else {
        nextSchoolId = allowed.first.id;
      }
    }

    _activePortal = nextPortal;
    _activeSchoolId = nextSchoolId;
    _pendingNextPath = null;
    _pendingSchoolHint = null;
    notifyListeners();
  }

  SchoolAccess? _matchSchoolHint(List<SchoolAccess> schools, String? rawHint) {
    if (rawHint == null || rawHint.isEmpty) return null;
    final normalizedHint = _slugify(rawHint);
    for (final school in schools) {
      if (school.id == rawHint || _slugify(school.name) == normalizedHint) {
        return school;
      }
      if (_slugify(school.name).contains(normalizedHint) &&
          normalizedHint.length >= 3) {
        return school;
      }
    }
    return null;
  }

  static String _slugify(String input) {
    const accents = <String, String>{
      'á': 'a',
      'é': 'e',
      'í': 'i',
      'ó': 'o',
      'ú': 'u',
      'ü': 'u',
      'ñ': 'n',
    };
    final lower = input.trim().toLowerCase();
    final buffer = StringBuffer();
    var lastWasDash = false;
    for (final rune in lower.runes) {
      final ch = String.fromCharCode(rune);
      final mapped = accents[ch] ?? ch;
      final code = mapped.codeUnitAt(0);
      final isAlphaNum =
          (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
      if (isAlphaNum) {
        buffer.write(mapped);
        lastWasDash = false;
      } else if (!lastWasDash && buffer.isNotEmpty) {
        buffer.write('-');
        lastWasDash = true;
      }
    }
    final out = buffer.toString();
    return out.endsWith('-') ? out.substring(0, out.length - 1) : out;
  }

  void _resetToUnauthenticated({String? banner}) {
    _contextEpoch++;
    _status = SessionStatus.unauthenticated;
    _account = null;
    _activePortal = null;
    _activeSchoolId = null;
    _statusBanner = banner;
    notifyListeners();
  }
}
