import '../../../core/time/school_time.dart';

typedef Json = Map<String, dynamic>;

List<T> _list<T>(Object? raw, T Function(Json) parse) => (raw as List<dynamic>)
    .map((item) => parse(item as Json))
    .toList(growable: false);

class ChildSummary {
  ChildSummary.fromJson(Json json)
    : id = json['id'] as String,
      schoolId = json['schoolId'] as String,
      schoolName = json['schoolName'] as String,
      firstName = json['firstName'] as String,
      lastName = json['lastName'] as String,
      categoryName = json['categoryName'] as String?,
      teamName = json['teamName'] as String?,
      photoFilename = json['photoFilename'] as String?;

  final String id;
  final String schoolId;
  final String schoolName;
  final String firstName;
  final String lastName;
  final String? categoryName;
  final String? teamName;
  final String? photoFilename;

  String get fullName => '$firstName $lastName';
}

class ChildDetail {
  ChildDetail.fromJson(Json json)
    : summary = ChildSummary.fromJson(json),
      birthDate = json['birthDate'] as String?,
      enrolledOn = json['enrolledOn'] as String?,
      position = json['position'] as String?,
      dominantFoot = json['dominantFoot'] as String?,
      jerseySize = json['jerseySize'] as String?,
      bloodType = json['bloodType'] as String?,
      allergies = json['allergies'] as String?,
      emergencyName = json['emergencyName'] as String?,
      emergencyPhone = json['emergencyPhone'] as String?,
      scholarships = (json['scholarships'] as List<dynamic>).cast<String>(),
      stats = (json['stats'] as Json).cast<String, int>();

  final ChildSummary summary;
  final String? birthDate;
  final String? enrolledOn;
  final String? position;
  final String? dominantFoot;
  final String? jerseySize;
  final String? bloodType;
  final String? allergies;
  final String? emergencyName;
  final String? emergencyPhone;
  final List<String> scholarships;
  final Map<String, int> stats;
}

class Charge {
  Charge.fromJson(Json json)
    : id = json['id'] as String,
      checkoutStarted = json['checkoutStarted'] == true,
      studentId = json['studentId'] as String,
      childName = json['childName'] as String,
      schoolId = json['schoolId'] as String,
      schoolName = json['schoolName'] as String,
      description = json['description'] as String,
      period = json['period'] as String?,
      amountCents = json['amountCents'] as int,
      currency = json['currency'] as String,
      dueDate = json['dueDate'] as String?,
      status = json['status'] as String,
      overdue = json['overdue'] as bool,
      paidOn = json['paidOn'] as String?;

  final String id;
  final bool checkoutStarted;
  final String studentId;
  final String childName;
  final String schoolId;
  final String schoolName;
  final String description;
  final String? period;
  final int amountCents;
  final String currency;
  final String? dueDate;
  final String status;
  final bool overdue;
  final String? paidOn;

  String get statusLabel {
    if (overdue) return 'Vencido';
    return switch (status) {
      'pending' => amountCents > 0 ? 'Pendiente' : 'Sin importe por pagar',
      'paid' => 'Pagado',
      'failed' => 'Fallido',
      'canceled' => 'Cancelado',
      'refunded' => 'Reembolsado',
      _ => status,
    };
  }
}

class SchoolContact {
  SchoolContact.fromJson(Json json)
    : id = json['id'] as String,
      name = json['name'] as String,
      phone = json['phone'] as String?,
      email = json['email'] as String?,
      onlinePayments = json['onlinePayments'] as bool;

  final String id;
  final String name;
  final String? phone;
  final String? email;
  final bool onlinePayments;
}

class FamilyCharges {
  FamilyCharges.fromJson(Json json)
    : pending = _list(json['pending'], Charge.fromJson),
      history = _list(json['history'], Charge.fromJson),
      totals = _list(
        json['totals'],
        (item) => (
          currency: item['currency'] as String,
          amountCents: item['amountCents'] as int,
        ),
      ),
      schools = _list(json['schools'], SchoolContact.fromJson),
      autopay = _list(
        json['autopay'],
        (item) => (
          studentId: item['studentId'] as String,
          childName: item['childName'] as String,
          active: item['active'] as bool,
          schoolId: item['schoolId'] as String?,
          status: item['status'] as String? ?? 'off',
          canManage: item['canManage'] == true,
          onlinePayments: item['onlinePayments'] == true,
        ),
      );

  final List<Charge> pending;
  final List<Charge> history;
  final List<({String currency, int amountCents})> totals;
  final List<SchoolContact> schools;
  final List<
    ({
      String studentId,
      String childName,
      bool active,
      String? schoolId,
      String status,
      bool canManage,
      bool onlinePayments,
    })
  >
  autopay;
}

class PendingCallup {
  PendingCallup.fromJson(Json json)
    : callupId = json['callupId'] as String,
      childName = json['childName'] as String,
      teamName = json['teamName'] as String?,
      opponentName = json['opponentName'] as String,
      startsAt = SchoolLocalDateTime.parse(json['startsAtLocal'] as String);

  final String callupId;
  final String childName;
  final String? teamName;
  final String opponentName;
  final SchoolLocalDateTime startsAt;
}

class UpcomingEvent {
  UpcomingEvent.fromJson(Json json)
    : id = json['id'] as String,
      kindLabel = json['kindLabel'] as String,
      title = json['title'] as String,
      startsAt = SchoolLocalDateTime.parse(json['startsAtLocal'] as String),
      location = json['location'] as String?,
      teamName = json['teamName'] as String?,
      childNames = (json['childNames'] as List<dynamic>).cast<String>();

  final String id;
  final String kindLabel;
  final String title;
  final SchoolLocalDateTime startsAt;
  final String? location;
  final String? teamName;
  final List<String> childNames;
}

class FamilyHome {
  FamilyHome.fromJson(Json json)
    : children = _list(json['children'], ChildSummary.fromJson),
      nextCharge =
          json['nextCharge'] == null
              ? null
              : Charge.fromJson(json['nextCharge'] as Json),
      pendingCallup =
          json['pendingCallup'] == null
              ? null
              : PendingCallup.fromJson(json['pendingCallup'] as Json),
      upcoming = _list(json['upcoming'], UpcomingEvent.fromJson);

  final List<ChildSummary> children;
  final Charge? nextCharge;
  final PendingCallup? pendingCallup;
  final List<UpcomingEvent> upcoming;
}

class StandingRow {
  StandingRow.fromJson(Json json)
    : teamName = json['teamName'] as String,
      isOurs = json['isOurs'] as bool,
      won = json['won'] as int,
      drawn = json['drawn'] as int,
      lost = json['lost'] as int,
      goalDifference = json['goalDifference'] as int,
      points = json['points'] as int;

  final String teamName;
  final bool isOurs;
  final int won;
  final int drawn;
  final int lost;
  final int goalDifference;
  final int points;
}

class Competition {
  Competition.fromJson(Json json)
    : name = json['name'] as String,
      formatLabel = json['formatLabel'] as String,
      rows = _list(json['rows'], StandingRow.fromJson);

  static List<Competition> listFromJson(Json json) =>
      _list(json['competitions'], Competition.fromJson);

  final String name;
  final String formatLabel;
  final List<StandingRow> rows;
}

class FamilyNotice {
  FamilyNotice.fromJson(Json json)
    : id = json['id'] as String,
      title = json['title'] as String,
      body = json['body'] as String,
      link = json['link'] as String?,
      createdAt = DateTime.parse(json['createdAt'] as String),
      read = json['read'] as bool;

  final String id;
  final String title;
  final String body;
  final String? link;
  final DateTime createdAt;
  final bool read;
}

class FamilyNotices {
  FamilyNotices.fromJson(Json json)
    : unreadCount = json['unreadCount'] as int,
      items = _list(json['items'], FamilyNotice.fromJson);

  final int unreadCount;
  final List<FamilyNotice> items;
}

class InvitationPreview {
  InvitationPreview.fromJson(Json json)
    : childName = json['childName'] as String,
      schoolName = json['schoolName'] as String,
      categoryName = json['categoryName'] as String?,
      teamName = json['teamName'] as String?;

  final String childName;
  final String schoolName;
  final String? categoryName;
  final String? teamName;
}
