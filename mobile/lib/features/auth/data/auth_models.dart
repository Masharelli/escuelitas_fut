enum PortalKind {
  family,
  coach,
  admin,
  owner;

  static PortalKind? tryParse(String raw) {
    switch (raw) {
      case 'family':
        return PortalKind.family;
      case 'coach':
        return PortalKind.coach;
      case 'admin':
        return PortalKind.admin;
      case 'owner':
        return PortalKind.owner;
      default:
        return null;
    }
  }

  String get apiValue => name;

  String get displayLabel {
    switch (this) {
      case PortalKind.family:
        return 'Portal de padres';
      case PortalKind.coach:
        return 'Portal de entrenador';
      case PortalKind.admin:
        return 'Administración';
      case PortalKind.owner:
        return 'Dirección';
    }
  }
}

enum InstitutionAccessStatus {
  pending,
  active,
  trial,
  inactive,
  existing;

  static InstitutionAccessStatus? tryParse(String? raw) {
    if (raw == null) return null;
    for (final value in InstitutionAccessStatus.values) {
      if (value.name == raw) return value;
    }
    return null;
  }
}

enum OrganizationKind {
  academy,
  league;

  static OrganizationKind parse(String raw) {
    return raw == 'league' ? OrganizationKind.league : OrganizationKind.academy;
  }
}

class SchoolAccess {
  const SchoolAccess({
    required this.id,
    required this.name,
    required this.kind,
    required this.portals,
    this.institutionAccess,
  });

  final String id;
  final String name;
  final OrganizationKind kind;
  final List<PortalKind> portals;
  final InstitutionAccessStatus? institutionAccess;

  bool get hasFamilyPortal => portals.contains(PortalKind.family);

  /// Portales seleccionables en la navegación superior (agrupa `owner` dentro de Administración
  /// salvo que sea el único indicador, conservando el permiso en `portals`).
  List<PortalKind> get selectablePortals {
    final result = <PortalKind>[];
    if (portals.contains(PortalKind.family)) result.add(PortalKind.family);
    if (portals.contains(PortalKind.coach)) result.add(PortalKind.coach);
    if (portals.contains(PortalKind.admin) ||
        portals.contains(PortalKind.owner)) {
      result.add(PortalKind.admin);
    }
    return result;
  }

  bool get isOwner => portals.contains(PortalKind.owner);

  factory SchoolAccess.fromJson(Map<String, dynamic> json) {
    final id = json['id'];
    final name = json['name'];
    final kindRaw = json['kind'];
    final rawPortals = json['portals'];
    if (id is! String ||
        name is! String ||
        kindRaw is! String ||
        rawPortals is! List) {
      throw const FormatException('Escuela inválida en /me.');
    }

    final parsedPortals = <PortalKind>[];
    for (final item in rawPortals) {
      if (item is String) {
        final portal = PortalKind.tryParse(item);
        if (portal != null && !parsedPortals.contains(portal)) {
          parsedPortals.add(portal);
        }
      }
    }

    return SchoolAccess(
      id: id,
      name: name,
      kind: OrganizationKind.parse(kindRaw),
      portals: List<PortalKind>.unmodifiable(parsedPortals),
      institutionAccess: InstitutionAccessStatus.tryParse(
        json['institutionAccess'] is String
            ? json['institutionAccess'] as String
            : null,
      ),
    );
  }
}

class AccountProfile {
  const AccountProfile({
    required this.userId,
    required this.displayName,
    required this.schools,
  });

  final String userId;
  final String? displayName;
  final List<SchoolAccess> schools;

  List<SchoolAccess> get familySchools =>
      schools.where((school) => school.hasFamilyPortal).toList(growable: false);

  bool get hasAnyAccess => schools.isNotEmpty;

  factory AccountProfile.fromJson(Map<String, dynamic> json) {
    final userId = json['userId'];
    final displayName = json['displayName'];
    final rawSchools = json['schools'];
    if (userId is! String || rawSchools is! List) {
      throw const FormatException('Perfil inválido en /me.');
    }
    final parsedSchools = rawSchools
        .whereType<Map<String, dynamic>>()
        .map(SchoolAccess.fromJson)
        .toList(growable: false);

    return AccountProfile(
      userId: userId,
      displayName: displayName is String ? displayName : null,
      schools: List<SchoolAccess>.unmodifiable(parsedSchools),
    );
  }
}

class LogoutResult {
  const LogoutResult({required this.confirmedRemotely});

  final bool confirmedRemotely;
}
