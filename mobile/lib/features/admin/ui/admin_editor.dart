import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_error.dart';
import '../../../app/theme.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/auth_form.dart';
import '../../../shared/widgets/panel.dart';
import '../data/admin_repository.dart';
import 'admin_meta.dart';

class AdminEditor extends StatefulWidget {
  const AdminEditor({
    super.key,
    required this.action,
    required this.form,
    required this.section,
    required this.repository,
    required this.schoolId,
    this.row,
    this.sheet = false,
  });

  static bool usesRoster(String action) =>
      action == 'saveAttendance' || action == 'saveResult';

  final String action, schoolId;
  final AdminForm form;
  final AdminSection section;
  final AdminRow? row;
  final AdminRepository repository;

  /// Confirmación breve en hoja inferior, sin campos que llenar.
  final bool sheet;

  @override
  State<AdminEditor> createState() => _AdminEditorState();
}

class _AdminEditorState extends State<AdminEditor> {
  final _formKey = GlobalKey<FormState>();
  final _inputs = <String, TextEditingController>{};
  final _values = <String, Object>{};
  Map<String, String>? _image;
  Uint8List? _photo;
  bool _saving = false;
  String? _error;
  String _studentQuery = '';

  @override
  void initState() {
    super.initState();
    final initial = {...widget.section.fixed, ...?widget.row?.values};
    final selected = {...widget.section.selected, ...?widget.row?.selected};
    for (final field in widget.form.fields) {
      if (field.type == 'multi') {
        _values[field.name] = [...?selected[field.name]];
      } else if (initial[field.name] case final String value) {
        _values[field.name] = value;
      }
    }
    if (_attendance || _stats) {
      for (final player in _players) {
        _values.addAll(player.values);
      }
    }
  }

  bool get _attendance => widget.action == 'saveAttendance';
  bool get _stats => widget.action == 'saveResult';
  bool get _oneOffCharge => widget.action == 'createOneOffCharge';
  List<AdminRow> get _players =>
      widget.section.rows.where((row) => row.values.isNotEmpty).toList();

  TextEditingController _input(String name) => _inputs.putIfAbsent(
    name,
    () => TextEditingController(text: _values[name]?.toString() ?? ''),
  );

  @override
  void dispose() {
    for (final input in _inputs.values) {
      input.dispose();
    }
    super.dispose();
  }

  Future<void> _pickImage() async {
    try {
      final picked = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        requestFullMetadata: false,
        maxWidth: 1800,
        maxHeight: 1800,
        imageQuality: 86,
      );
      if (picked == null) return;
      if (await picked.length() > 4 * 1024 * 1024) {
        if (mounted) {
          setState(() => _error = 'La imagen debe pesar hasta 4 MB.');
        }
        return;
      }
      final suffix = picked.name.toLowerCase().split('.').last;
      final mime = switch (suffix) {
        'jpg' || 'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
        _ => null,
      };
      if (mime == null) {
        if (mounted) {
          setState(() => _error = 'Elige una imagen JPEG, PNG o WebP.');
        }
        return;
      }
      final bytes = await picked.readAsBytes();
      if (mounted) {
        setState(() {
          _image = {
            'name': picked.name,
            'mime': mime,
            'base64': base64Encode(bytes),
          };
          _photo = bytes;
          _error = null;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'No pudimos abrir la biblioteca.');
    }
  }

  Future<void> _save() async {
    if (_saving) return;
    final invalid = _formKey.currentState!.validateGranularly();
    if (invalid.isNotEmpty) {
      await Scrollable.ensureVisible(
        invalid.first.context,
        alignment: 0.2,
        duration: const Duration(milliseconds: 250),
      );
      return;
    }
    if (widget.form.fields.any((f) => f.type == 'image' && f.required) &&
        _image == null) {
      setState(() => _error = 'Selecciona una imagen.');
      return;
    }
    if (_oneOffCharge) FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _saving = true;
      _error = null;
    });
    final payload = {..._values};
    for (final entry in _inputs.entries) {
      payload[entry.key] = entry.value.text.trim();
    }
    try {
      if (_oneOffCharge) {
        final preview = await widget.repository.previewOneOffCharge(
          widget.schoolId,
          payload,
        );
        if (!mounted) return;
        final confirmed = await _confirmCharge(preview);
        if (!mounted) return;
        if (confirmed != true) {
          setState(() => _saving = false);
          return;
        }
        payload['previewVersion'] = preview.version;
      }
      await widget.repository.run(
        widget.schoolId,
        widget.action,
        payload,
        image: _image,
      );
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error =
            error is ApiException
                ? error.message
                : 'No pudimos guardar el cambio.';
      });
    }
  }

  Future<bool?> _confirmCharge(OneOffChargePreview preview) => showDialog<bool>(
    context: context,
    builder:
        (dialogContext) => AlertDialog(
          title: const Text('Vista previa del cobro'),
          content: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  preview.concept,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                SoftText(preview.audience),
                const SizedBox(height: 12),
                Text('Alumnos: ${preview.recipientCount}'),
                Text(
                  'Importe por alumno: ${formatMoney(preview.amountCents, 'MXN')}',
                ),
                const Divider(),
                Text(
                  'Total a cobrar: ${formatMoney(preview.totalCents, 'MXN')}',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                if (preview.studentNames.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  for (final student in preview.studentNames) SoftText(student),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Editar'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Confirmar cobro'),
            ),
          ],
        ),
  );

  Future<void> _pickDate(AdminField field) async {
    // Sin esto, el teclado del campo anterior reaparece al cerrar el calendario.
    FocusManager.instance.primaryFocus?.unfocus();
    final now = DateTime.now();
    final birth = field.name == 'birthDate';
    final current =
        DateTime.tryParse(_values[field.name]?.toString() ?? '') ??
        (birth ? DateTime(now.year - 8, now.month) : now);
    final date = await showDatePicker(
      context: context,
      confirmText: 'Aceptar',
      initialDate: current,
      firstDate: DateTime(1900),
      lastDate: birth && !current.isAfter(now) ? now : DateTime(2150),
      initialDatePickerMode: birth ? DatePickerMode.year : DatePickerMode.day,
    );
    if (date == null || !mounted) return;
    var result = DateFormat('yyyy-MM-dd').format(date);
    if (field.type == 'datetime') {
      final time = await showTimePicker(
        context: context,
        confirmText: 'Aceptar',
        initialTime: TimeOfDay.fromDateTime(current),
      );
      if (time == null || !mounted) return;
      result +=
          'T${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';
    }
    setState(() => _values[field.name] = result);
  }

  /// Etiqueta fuera de la caja: siempre legible y sin encimarse con el borde.
  Widget _labeled(String label, Widget child, {bool merge = true}) {
    final field = Semantics(label: label, child: child);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ExcludeSemantics(
          child: Text(
            label,
            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
          ),
        ),
        const SizedBox(height: 6),
        merge ? MergeSemantics(child: field) : field,
      ],
    );
  }

  static AdminOption _same(String value) => AdminOption(value, value);

  /// ponytail: mismas listas que el formulario web, porque la API pide texto
  /// libre. Si cambian allá, conviene que el servidor las envíe como opciones.
  static final _choices = <String, List<AdminOption>>{
    'sex': const [
      AdminOption('masculino', 'Masculino'),
      AdminOption('femenino', 'Femenino'),
      AdminOption('otro', 'Otro'),
    ],
    'position': const [
      AdminOption('portero', 'Portero'),
      AdminOption('defensa', 'Defensa'),
      AdminOption('mediocampista', 'Mediocampista'),
      AdminOption('delantero', 'Delantero'),
    ],
    'jerseySize':
        [
          '4', '6', '8', '10', '12', '14', '16', //
          'Ad. S', 'Ad. M', 'Ad. L',
        ].map(_same).toList(),
  };

  static const _hints = {
    'nationality': 'Mexicana',
    'address': 'Calle, número y colonia',
    'bloodType': 'Ej. O+',
    'allergies': 'Alergias, medicamentos o condiciones',
    'guardianEmail': 'correo@ejemplo.com',
  };

  Widget _field(AdminField field) {
    final fieldOptions =
        widget.section.options[field.options] ?? const <AdminOption>[];
    if (_student) {
      if (field.name == 'photo') return _photoField(field);
      if (_choices[field.name] case final List<AdminOption> choices) {
        final current = _values[field.name]?.toString() ?? '';
        return _dropdown(field.name, field.label, [
          ...choices,
          // Un valor escrito antes a mano se conserva.
          if (current.isNotEmpty && !choices.any((o) => o.value == current))
            _same(current),
        ], field.required);
      }
    }
    switch (field.type) {
      case 'hidden':
        return const SizedBox.shrink();
      case 'image':
        return Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: _saving ? null : _pickImage,
            icon: const Icon(Icons.photo_library_outlined),
            label: Text(
              _image?['name'] ?? field.label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        );
      case 'check':
        return SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(field.label),
          value: _values[field.name] == 'on',
          onChanged:
              _saving
                  ? null
                  : (on) => setState(() {
                    if (on) {
                      _values[field.name] = 'on';
                    } else {
                      _values.remove(field.name);
                    }
                  }),
        );
      case 'select':
        return _dropdown(
          field.name,
          field.label,
          fieldOptions,
          field.required || (_oneOffCharge && field.name == 'teamId'),
        );
      case 'multi':
        final picked = _values[field.name] as List<String>;
        if (_oneOffCharge && field.name == 'studentIds') {
          return _chargeStudentSelection(fieldOptions, picked);
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${field.label} (${picked.length})',
              style: EscuelitasTheme.display(fontSize: 19),
            ),
            if (fieldOptions.isEmpty)
              const SoftText('Sin opciones disponibles'),
            for (final option in fieldOptions)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(option.label),
                value: picked.contains(option.value),
                onChanged:
                    _saving
                        ? null
                        : (checked) => setState(() {
                          if (checked == true) {
                            picked.add(option.value);
                          } else {
                            picked.remove(option.value);
                          }
                        }),
              ),
          ],
        );
      case 'date' || 'datetime':
        final value = _values[field.name]?.toString() ?? '';
        final parts = value.split('T');
        return _labeled(
          field.label,
          TextFormField(
            key: ValueKey('${field.name}-$value'),
            initialValue: [formatDay(parts.first), ...parts.skip(1)].join(', '),
            enabled: !_saving,
            readOnly: true,
            canRequestFocus: false,
            onTap: () => _pickDate(field),
            decoration: InputDecoration(
              hintText: 'Elegir fecha',
              suffixIcon:
                  field.required || value.isEmpty
                      ? const Icon(Icons.event_outlined)
                      : IconButton(
                        tooltip: 'Quitar ${field.label}',
                        onPressed:
                            _saving
                                ? null
                                : () =>
                                    setState(() => _values[field.name] = ''),
                        icon: const Icon(Icons.close_rounded),
                      ),
            ),
            validator:
                (_) =>
                    field.required && value.isEmpty
                        ? 'Completa este campo.'
                        : null,
          ),
          // El botón de quitar se anuncia aparte.
          merge: value.isEmpty,
        );
      default:
        final long = field.name == 'notes' || field.name == 'allergies';
        final phone = field.name.toLowerCase().endsWith('phone');
        return _labeled(
          field.label,
          TextFormField(
            // El aviso desaparece en cuanto se corrige el campo.
            autovalidateMode: AutovalidateMode.onUserInteraction,
            enabled: !_saving,
            controller: _input(field.name),
            minLines: long ? 2 : 1,
            maxLines: long ? 4 : 1,
            textInputAction:
                long ? TextInputAction.newline : TextInputAction.next,
            textCapitalization: switch (field.name) {
              _ when field.type == 'email' => TextCapitalization.none,
              'curp' || 'bloodType' => TextCapitalization.characters,
              _ when field.name.toLowerCase().endsWith('name') =>
                TextCapitalization.words,
              _ => TextCapitalization.sentences,
            },
            keyboardType: switch (field.type) {
              'number' => const TextInputType.numberWithOptions(decimal: true),
              'email' => TextInputType.emailAddress,
              _ when phone => TextInputType.phone,
              _ when long => TextInputType.multiline,
              _ => TextInputType.text,
            },
            inputFormatters:
                phone
                    ? [FilteringTextInputFormatter.allow(RegExp(r'[\d+\s()-]'))]
                    : null,
            decoration: InputDecoration(
              hintText: _student ? _hints[field.name] : null,
            ),
            validator:
                (value) =>
                    field.required && (value ?? '').trim().isEmpty
                        ? 'Completa este campo.'
                        : null,
          ),
        );
    }
  }

  Widget _chargeStudentSelection(
    List<AdminOption> options,
    List<String> picked,
  ) {
    final query = _studentQuery.trim().toLowerCase();
    final matches =
        options
            .where((option) => option.label.toLowerCase().contains(query))
            .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          decoration: const InputDecoration(
            labelText: 'Buscar alumno',
            prefixIcon: Icon(Icons.search),
          ),
          onChanged:
              _saving ? null : (value) => setState(() => _studentQuery = value),
          enabled: !_saving,
        ),
        const SizedBox(height: 8),
        SoftText(
          '${picked.length} ${picked.length == 1 ? 'alumno seleccionado' : 'alumnos seleccionados'}',
        ),
        if (matches.isEmpty)
          SoftText(
            options.isEmpty ? 'No hay alumnos activos' : 'Sin coincidencias',
          )
        else
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 240),
            child: ListView.builder(
              shrinkWrap: true,
              primary: false,
              padding: EdgeInsets.zero,
              itemCount: matches.length,
              itemBuilder: (_, index) {
                final option = matches[index];
                return CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(option.label),
                  value: picked.contains(option.value),
                  onChanged:
                      _saving
                          ? null
                          : (checked) => setState(() {
                            if (checked == true) {
                              picked.add(option.value);
                            } else {
                              picked.remove(option.value);
                            }
                          }),
                );
              },
            ),
          ),
      ],
    );
  }

  bool _showField(AdminField field) {
    if (field.type == 'hidden') return false;
    if (!_oneOffCharge) return true;
    return switch (field.name) {
      'categoryId' => _values['target'] == 'category',
      'teamId' => _values['target'] == 'team',
      'studentId' => _values['target'] == 'student',
      'studentIds' => _values['target'] == 'students',
      _ => true,
    };
  }

  Widget _photoField(AdminField field) => Center(
    child: Column(
      children: [
        CircleAvatar(
          radius: 44,
          backgroundColor: EscuelitasColors.primaryContainer,
          backgroundImage:
              _photo == null
                  ? null
                  : ResizeImage(MemoryImage(_photo!), width: 264),
          child:
              _photo == null
                  ? const Icon(
                    Icons.person_outline_rounded,
                    size: 40,
                    color: EscuelitasColors.onPrimaryContainer,
                  )
                  : null,
        ),
        TextButton.icon(
          onPressed: _saving ? null : _pickImage,
          icon: const Icon(Icons.photo_library_outlined, size: 18),
          label: Text(
            _photo != null || widget.action == 'updateStudent'
                ? 'Cambiar fotografía'
                : 'Agregar fotografía',
          ),
        ),
      ],
    ),
  );

  Widget _dropdown(
    String name,
    String label,
    List<AdminOption> options,
    bool required,
  ) {
    final current =
        options.any((o) => o.value == _values[name])
            ? _values[name] as String
            : null;
    return _labeled(
      label,
      DropdownButtonFormField<String>(
        autovalidateMode: AutovalidateMode.onUserInteraction,
        value: current ?? (required ? null : ''),
        isExpanded: true,
        // La altura compacta recorta el texto con letra grande.
        isDense: MediaQuery.textScalerOf(context).scale(10) <= 13,
        hint: const Text('Selecciona una opción'),
        items: [
          if (!required)
            const DropdownMenuItem(value: '', child: Text('Sin seleccionar')),
          for (final option in options)
            DropdownMenuItem(
              value: option.value,
              child: Text(option.label, overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged:
            _saving
                ? null
                : (value) => setState(() => _values[name] = value ?? ''),
        validator:
            (value) =>
                required && (value == null || value.isEmpty)
                    ? 'Selecciona una opción.'
                    : null,
      ),
    );
  }

  static const _marks = <(String, String, Color, Color)>[
    ('present', 'Presente', EscuelitasColors.pitch, Colors.white),
    ('late', 'Retardo', EscuelitasColors.onTertiaryContainer, Colors.white),
    ('absent', 'Falta', EscuelitasColors.onDangerContainer, Colors.white),
    ('excused', 'Justificada', EscuelitasColors.inkSoft, Colors.white),
  ];

  final _openNotes = <String>{};

  Widget _attendanceRow(AdminRow row) {
    final status = 'status_${row.id}';
    final note = 'note_${row.id}';
    final showNote =
        _openNotes.contains(row.id) ||
        (_values[note]?.toString().isNotEmpty ?? false);
    return PanelRow(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      row.title,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (row.subtitle?.isNotEmpty == true)
                      SoftText('Convocatoria: ${row.subtitle}'),
                  ],
                ),
              ),
              if (!showNote)
                IconButton(
                  tooltip: 'Agregar nota a ${row.title}',
                  onPressed:
                      _saving
                          ? null
                          : () => setState(() => _openNotes.add(row.id)),
                  icon: const Icon(Icons.edit_note_rounded),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final (value, label, bg, fg) in _marks)
                ChoiceChip(
                  key: Key('$status-$value'),
                  label: Text(label),
                  showCheckmark: false,
                  selected: _values[status] == value,
                  selectedColor: bg,
                  backgroundColor: EscuelitasColors.surface,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  labelPadding: const EdgeInsets.symmetric(horizontal: 2),
                  labelStyle: TextStyle(
                    fontFamily: EscuelitasTheme.bodyFont,
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: _values[status] == value ? fg : EscuelitasColors.ink,
                  ),
                  side: BorderSide(
                    color:
                        _values[status] == value
                            ? bg
                            : EscuelitasColors.outlineVariant,
                  ),
                  shape: const StadiumBorder(),
                  onSelected:
                      _saving
                          ? null
                          : (_) => setState(() => _values[status] = value),
                ),
            ],
          ),
          if (showNote) ...[
            const SizedBox(height: 10),
            _playerField(note, 'Nota', false),
          ],
        ],
      ),
    );
  }

  Widget _statsRow(AdminRow row) => PanelRow(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          row.title,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 12),
        LayoutBuilder(
          builder: (context, constraints) {
            final columns =
                MediaQuery.textScalerOf(context).scale(10) > 13 ? 2 : 3;
            final width = (constraints.maxWidth - 8 * (columns - 1)) / columns;
            return Wrap(
              spacing: 8,
              runSpacing: 12,
              children: [
                for (final MapEntry(:key, :value)
                    in const {
                      'goals': 'Goles',
                      'assists': 'Pases gol',
                      'min': 'Minutos',
                      'yellow': 'Amarillas',
                      'red': 'Rojas',
                    }.entries)
                  SizedBox(
                    width: width,
                    child: _playerField('${key}_${row.id}', value, true),
                  ),
              ],
            );
          },
        ),
      ],
    ),
  );

  Widget _playerField(String name, String label, bool numeric) => TextFormField(
    controller: _input(name),
    enabled: !_saving,
    keyboardType: numeric ? TextInputType.number : TextInputType.text,
    decoration: InputDecoration(
      labelText: label,
      floatingLabelBehavior: numeric ? FloatingLabelBehavior.always : null,
    ),
  );

  Widget _attendanceSummary() {
    final counts = <String, int>{};
    for (final player in _players) {
      final mark = _values['status_${player.id}'] as String? ?? '';
      counts[mark] = (counts[mark] ?? 0) + 1;
    }
    return Semantics(
      liveRegion: true,
      child: Text(
        '${counts['present'] ?? 0} de ${_players.length} presentes',
        style: EscuelitasTheme.display(fontSize: 22),
      ),
    );
  }

  bool get _student => widget.form.fields.any((f) => f.name == 'guardianName');

  /// Lo opcional de la ficha, plegado. Lo que no aparece aquí queda arriba.
  static const _groups = <(String, IconData, List<String>)>[
    (
      'Tutor',
      Icons.family_restroom_outlined,
      ['guardianName', 'guardianPhone', 'guardianEmail'],
    ),
    (
      'Salud y emergencia',
      Icons.medical_information_outlined,
      ['bloodType', 'allergies', 'emergencyName', 'emergencyPhone'],
    ),
    (
      'Inscripción y beca',
      Icons.event_available_outlined,
      ['enrolledOn', 'reenrolledOn', 'discountId', 'scholarshipPaymentDay'],
    ),
    (
      'Datos deportivos',
      Icons.sports_soccer,
      ['position', 'dominantFoot', 'jerseySize'],
    ),
    (
      'Datos personales',
      Icons.badge_outlined,
      ['sex', 'nationality', 'curp', 'address', 'city', 'school'],
    ),
    ('Notas internas', Icons.sticky_note_2_outlined, ['notes']),
  ];

  bool _filled(String name) =>
      (_inputs[name]?.text ?? _values[name]?.toString() ?? '')
          .trim()
          .isNotEmpty;

  Widget _spaced(Widget child) =>
      Padding(padding: const EdgeInsets.only(bottom: 20), child: child);

  List<Widget> _studentFields(List<AdminField> fields) {
    final byName = {for (final field in fields) field.name: field};
    final optional = {for (final group in _groups) ...group.$3};
    return [
      if (byName['photo'] case final AdminField photo) _spaced(_field(photo)),
      for (final field in fields)
        if (field.name != 'photo' && !optional.contains(field.name))
          _spaced(_field(field)),
      const SectionTitle('Más datos'),
      const SoftText('Son opcionales. Puedes completarlos después.'),
      const SizedBox(height: 14),
      for (final (title, icon, names) in _groups)
        if (names.any(byName.containsKey))
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: _group(title, icon, [
              for (final name in names)
                // El día de pago solo aplica al elegir una beca.
                if (name != 'scholarshipPaymentDay' || _filled('discountId'))
                  if (byName[name] case final AdminField field) field,
            ]),
          ),
    ];
  }

  Widget _group(String title, IconData icon, List<AdminField> fields) {
    final filled = fields.where((field) => _filled(field.name)).length;
    return Material(
      color: EscuelitasColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: EscuelitasColors.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        key: Key('group-$title'),
        maintainState: true,
        shape: const Border(),
        collapsedShape: const Border(),
        tilePadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        childrenPadding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        leading: Icon(icon, color: EscuelitasColors.pitch),
        title: Text(
          title,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
        ),
        subtitle:
            filled == 0
                ? null
                : SoftText('$filled de ${fields.length} con datos'),
        // Actualiza el conteo de datos al plegar.
        onExpansionChanged: (_) => setState(() {}),
        children: [for (final field in fields) _spaced(_field(field))],
      ),
    );
  }

  String get _title =>
      adminActionLabel(widget.action, widget.form, onRow: widget.row != null);

  Widget _saveButton() => FilledButton(
    key: const Key('admin-save-button'),
    style:
        isDestructive(widget.action)
            ? FilledButton.styleFrom(
              backgroundColor: EscuelitasColors.onDangerContainer,
            )
            : null,
    onPressed: _saving ? null : _save,
    child: Text(
      _oneOffCharge
          ? (_saving ? 'Procesando…' : 'Revisar cobro')
          : _saving
          ? 'Guardando…'
          : widget.form.confirm != null
          ? 'Confirmar'
          : widget.sheet
          ? _title
          : 'Guardar',
    ),
  );

  Widget _sheetBody() {
    final row = widget.row;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_title, style: EscuelitasTheme.display(fontSize: 24)),
              const SizedBox(height: 8),
              if (widget.form.confirm case final String message)
                Text(message, style: const TextStyle(fontSize: 15)),
              if (row != null) ...[
                const SizedBox(height: 16),
                Panel(
                  color: EscuelitasColors.surfaceContainer,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        row.title,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      if (row.subtitle?.isNotEmpty == true)
                        SoftText(row.subtitle!),
                      if (row.amount case final int amount)
                        Text(
                          formatMoney(amount, row.currency),
                          style: EscuelitasTheme.display(fontSize: 24),
                        ),
                    ],
                  ),
                ),
              ],
              if (_error case final String message) ...[
                const SizedBox(height: 12),
                AlertBanner(message: message, isError: true),
              ],
              const SizedBox(height: 20),
              _saveButton(),
              TextButton(
                onPressed: _saving ? null : () => Navigator.of(context).pop(),
                child: const Text('Volver'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.sheet) return PopScope(canPop: !_saving, child: _sheetBody());
    final fields = widget.form.fields.where(_showField).toList();
    return PopScope(
      canPop: !_saving,
      child: Scaffold(
        appBar: AppBar(title: Text(_title)),
        // Guardar siempre a la vista, también en listas largas.
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Junto al botón: en un formulario largo, arriba no se vería.
                if (_error case final String message) ...[
                  AlertBanner(message: message, isError: true),
                  const SizedBox(height: 10),
                ],
                _saveButton(),
              ],
            ),
          ),
        ),
        body: SafeArea(
          bottom: false,
          child: Form(
            key: _formKey,
            // Column conserva y valida también los campos fuera de pantalla.
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (widget.form.confirm case final String message) ...[
                    AlertBanner(message: message, isError: false),
                    const SizedBox(height: 16),
                  ],
                  if (_student)
                    ..._studentFields(fields)
                  else
                    for (final field in fields) _spaced(_field(field)),
                  if (_attendance) ...[
                    _attendanceSummary(),
                    const SizedBox(height: 12),
                    PanelGroup(
                      children: [
                        for (final player in _players) _attendanceRow(player),
                      ],
                    ),
                  ],
                  if (_stats && _players.isNotEmpty) ...[
                    const SectionTitle('Estadísticas por jugador'),
                    PanelGroup(
                      children: [
                        for (final player in _players) _statsRow(player),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
