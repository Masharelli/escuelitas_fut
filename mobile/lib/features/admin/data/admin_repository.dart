import '../../../core/network/api_client.dart';

typedef Json = Map<String, dynamic>;

List<Json> objects(Object? raw) => (raw as List? ?? const []).cast<Json>();
List<String> strings(Object? raw) => (raw as List? ?? const []).cast<String>();
Map<String, String> fields(Object? raw) =>
    (raw as Json? ?? const {}).cast<String, String>();
Map<String, List<String>> selections(Object? raw) => (raw as Json? ?? const {})
    .map((key, value) => MapEntry(key, strings(value)));

class AdminOption {
  const AdminOption(this.value, this.label);
  AdminOption.fromJson(Json json)
    : this(json['value'] as String, json['label'] as String);

  final String value;
  final String label;
}

class AdminRow {
  AdminRow(Json json)
    : id = json['id'] as String,
      title = json['title'] as String,
      subtitle = json['subtitle'] as String?,
      detail = json['detail'] as String?,
      destination = json['destination'] as String?,
      link = json['link'] as String?,
      linkLabel = json['linkLabel'] as String?,
      external = json['external'] == true,
      image = json['image'] as String?,
      amount = json['amountCents'] as int?,
      currency = json['currency'] as String? ?? 'MXN',
      actions = strings(json['actions']),
      values = fields(json['values']),
      selected = selections(json['selected']);

  final String id, title, currency;
  final String? subtitle, detail, destination, link, linkLabel, image;
  final int? amount;
  final bool external;
  final Map<String, String> values;
  final Map<String, List<String>> selected;
  final List<String> actions;
}

class AdminField {
  AdminField(Json json)
    : name = json['name'] as String,
      label = json['label'] as String,
      type = json['type'] as String? ?? 'text',
      options = json['options'] as String?,
      required = json['required'] == true;

  final String name, label, type;
  final String? options;
  final bool required;
}

class AdminForm {
  AdminForm(Json json)
    : label = json['label'] as String,
      confirm = json['confirm'] as String?,
      fields = objects(json['fields']).map(AdminField.new).toList();

  final String label;
  final String? confirm;
  final List<AdminField> fields;
}

class AdminSection {
  AdminSection(Json json)
    : title = json['title'] as String,
      subtitle = json['subtitle'] as String?,
      period = json['period'] as String?,
      search = json['search'] == true,
      export = json['export'] == true,
      rows = objects(json['rows']).map(AdminRow.new).toList(),
      actions = strings(json['actions']),
      forms = (json['forms'] as Json).map(
        (key, value) => MapEntry(key, AdminForm(value as Json)),
      ),
      options = (json['options'] as Json? ?? {}).map(
        (key, value) =>
            MapEntry(key, objects(value).map(AdminOption.fromJson).toList()),
      ),
      fixed = fields(json['fixed']),
      selected = selections(json['selected']),
      nextOffset = json['nextOffset'] as int?;

  final String title;
  final String? subtitle, period;
  final bool search, export;
  final List<AdminRow> rows;
  final List<String> actions;
  final Map<String, AdminForm> forms;
  final Map<String, List<AdminOption>> options;
  final Map<String, String> fixed;
  final Map<String, List<String>> selected;
  final int? nextOffset;
}

class OneOffChargePreview {
  OneOffChargePreview(Json json)
    : version = json['version'] as String,
      concept = json['concept'] as String,
      audience = json['audience'] as String,
      recipientCount = json['recipientCount'] as int,
      amountCents = json['amountCents'] as int,
      totalCents = json['totalCents'] as int,
      studentNames = strings(json['studentNames']);

  final String version, concept, audience;
  final int recipientCount, amountCents, totalCents;
  final List<String> studentNames;
}

class AdminRepository {
  const AdminRepository(this.api, {this.isLeague = false});

  final MobileApiClient api;
  final bool isLeague;

  String _root(String school) =>
      '/schools/${Uri.encodeComponent(school)}/${isLeague ? 'league' : 'admin'}';

  Future<AdminSection> section(
    String school,
    String section, {
    Map<String, String> filters = const {},
    int offset = 0,
  }) async => AdminSection(
    await api.getJson(
      '${_root(school)}/sections/${Uri.encodeComponent(section)}',
      queryParameters: {...filters, if (offset > 0) 'offset': '$offset'},
    ),
  );

  Future<void> run(
    String school,
    String action,
    Map<String, Object> values, {
    Map<String, String>? image,
  }) => api.postJson(
    '${_root(school)}/actions/${Uri.encodeComponent(action)}',
    authenticated: true,
    body: {'values': values, if (image != null) 'image': image},
  );

  Future<OneOffChargePreview> previewOneOffCharge(
    String school,
    Map<String, Object> values,
  ) async {
    final response = await api.postJson(
      '${_root(school)}/actions/previewOneOffCharge',
      authenticated: true,
      body: {'values': values},
    );
    return OneOffChargePreview(response['preview'] as Json);
  }

  Future<String> export(String school, Map<String, String> filters) async =>
      (await api.getJson(
            '${_root(school)}/finance/export',
            queryParameters: filters,
          ))['csv']
          as String;

  Future<String> image(String path) async {
    if (path.startsWith('/uploads/') && !api.config.baseUri.isScheme('https')) {
      return api.config.baseUri.resolve(path).toString();
    }
    final filename = Uri.parse(path).pathSegments.last;
    return (await api.getJson(
          '/images/${Uri.encodeComponent(filename)}',
        ))['url']
        as String;
  }
}
