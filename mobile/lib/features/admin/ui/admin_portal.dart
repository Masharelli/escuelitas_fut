import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../core/network/api_error.dart';
import '../../../shared/format.dart';
import '../../../shared/open_external.dart';
import '../../../shared/widgets/auth_form.dart';
import '../../../shared/widgets/panel.dart';
import '../../../shared/widgets/portal_header.dart';
import '../../../shared/widgets/state_views.dart';
import '../data/admin_repository.dart';
import '../data/export_cache.dart';
import 'admin_editor.dart';
import 'admin_meta.dart';
import 'admin_widgets.dart';

class AdminPortal extends StatefulWidget {
  const AdminPortal({
    super.key,
    required this.session,
    required this.repository,
    required this.schoolId,
    required this.section,
    this.id,
    this.period,
    this.status,
  });

  final SessionController session;
  final AdminRepository repository;
  final String schoolId, section;
  final String? id, period, status;

  @override
  State<AdminPortal> createState() => _AdminPortalState();
}

class _AdminPortalState extends State<AdminPortal> {
  final _search = TextEditingController();
  final _rows = <AdminRow>[];
  AdminSection? _view;
  Object? _error;
  bool _loading = false, _sharing = false;
  int? _next;
  String? _period, _status, _kind;

  /// Resumen del inicio. Es secundario: si falla, solo no se muestra.
  AdminSection? _finance, _overdue;

  bool get _home => widget.section == 'inicio';
  bool get _charges => widget.section == 'pagos';

  Map<String, String> get _filters => {
    if (widget.id case final String id) 'id': id,
    if (_period case final String period) 'period': period,
    if (_search.text.trim().isNotEmpty) 'q': _search.text.trim(),
    if (_status case final String status) 'status': status,
    if (_kind case final String kind) 'kind': kind,
  };

  @override
  void initState() {
    super.initState();
    _period = widget.period;
    _status = widget.status;
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load({bool more = false}) async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final view = await widget.repository.section(
        widget.schoolId,
        widget.section,
        filters: _filters,
        offset: more ? _next ?? 0 : 0,
      );
      if (!mounted) return;
      setState(() {
        _view = view;
        _next = view.nextOffset;
        if (!more) _rows.clear();
        _rows.addAll(view.rows);
      });
      if (_home) _loadSummary();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        if (error is ApiException &&
            (error.isForbidden || error.isNotFound || error.isUnauthorized)) {
          _rows.clear();
          _view = null;
        }
        _error = error;
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadSummary() async {
    Future<AdminSection?> load(
      String section, [
      Map<String, String> filters = const {},
    ]) async {
      if (!_rows.any((row) => row.id == section)) return null;
      try {
        return await widget.repository.section(
          widget.schoolId,
          section,
          filters: filters,
        );
      } catch (_) {
        return null;
      }
    }

    final (finance, overdue) =
        await (
          load('finanzas'),
          load('pagos', const {'status': 'vencido'}),
        ).wait;
    if (!mounted) return;
    setState(() {
      _finance = finance;
      _overdue = overdue;
    });
  }

  Future<void> _navigate(AdminRow row, {String? status}) async {
    final section = row.destination!;
    final path =
        section == 'live'
            ? '/administracion/en-vivo/${Uri.encodeComponent(row.id)}'
            : '/administracion/${Uri.encodeComponent(section)}';
    await context.push(
      Uri(
        path: path,
        queryParameters: {
          's': widget.schoolId,
          if (const {
            'alumno',
            'equipo',
            'sesion',
            'partido',
            'torneo',
            'cuenta',
            'equipo-liga',
            'temporada',
            'posiciones-liga',
            'inscripciones-liga',
            'partido-liga',
          }.contains(section))
            'id': row.id,
          if ((section == 'gastos' || section == 'pagos') &&
              _view?.period != null)
            'period': _view!.period!,
          if (status != null) 'status': status,
        },
      ).toString(),
    );
    if (mounted) await _load();
  }

  Future<void> _edit(String action, [AdminRow? row]) async {
    final view = _view;
    final form = view?.forms[action];
    if (view == null || form == null) return;
    AdminEditor editor({bool sheet = false}) => AdminEditor(
      action: action,
      form: form,
      section: view,
      row: row,
      repository: widget.repository,
      schoolId: widget.schoolId,
      sheet: sheet,
    );
    final fitsSheet =
        !AdminEditor.usesRoster(action) &&
        form.fields.every((field) => field.type == 'hidden');
    final Future<bool?> result;
    if (fitsSheet) {
      result = showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        useRootNavigator: true,
        useSafeArea: true,
        enableDrag: false,
        builder: (_) => editor(sheet: true),
      );
    } else {
      result = Navigator.of(
        context,
      ).push<bool>(MaterialPageRoute(builder: (_) => editor()));
    }
    final changed = await result;
    if (!mounted || changed != true) return;
    if (row == null &&
        const {
          'deleteStudent',
          'deleteTeam',
          'deleteSession',
          'deleteMatch',
          'deleteTournament',
          'deleteLeagueTeam',
          'deleteSeason',
        }.contains(action)) {
      context.pop();
      return;
    }
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Cambio guardado.')));
    await _load();
  }

  Future<void> _export() async {
    if (_sharing) return;
    final box = context.findRenderObject();
    final origin =
        box is RenderBox && box.hasSize
            ? box.localToGlobal(Offset.zero) & box.size
            : null;
    setState(() => _sharing = true);
    Directory? directory;
    try {
      final csv = await widget.repository.export(widget.schoolId, {
        ..._filters,
        if (_view?.period case final String period) 'period': period,
      });
      if (!mounted) return;
      final cache = await getTemporaryDirectory();
      directory = await cache.createTemp(reportCachePrefix);
      final file = await File(
        '${directory.path}/$reportCachePrefix${DateTime.now().microsecondsSinceEpoch}.csv',
      ).writeAsBytes(utf8.encode(csv));
      if (!mounted) return;
      final result = await SharePlus.instance.share(
        ShareParams(
          files: [XFile(file.path, mimeType: 'text/csv')],
          sharePositionOrigin: origin,
        ),
      );
      if (result.status == ShareResultStatus.dismissed) {
        await clearReportCache();
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              error is ApiException
                  ? error.message
                  : 'No pudimos compartir el archivo.',
            ),
          ),
        );
      }
    } finally {
      if (directory != null) {
        try {
          await directory.delete(recursive: true);
        } on FileSystemException {
          // El sistema puede haber eliminado la caché.
        }
      }
      if (mounted) setState(() => _sharing = false);
    }
  }

  Future<void> _link(String url, bool external) async {
    final uri = Uri.tryParse(url);
    if (uri == null || !const {'https', 'http'}.contains(uri.scheme)) return;
    if (external || uri.host == 'wa.me') {
      await openExternal(context, uri);
    } else {
      final box = context.findRenderObject();
      await SharePlus.instance.share(
        ShareParams(
          text: url,
          sharePositionOrigin:
              box is RenderBox && box.hasSize
                  ? box.localToGlobal(Offset.zero) & box.size
                  : null,
        ),
      );
    }
  }

  void _shiftMonth(int delta) {
    final current =
        DateTime.tryParse('${_period ?? _view?.period ?? ''}-01') ??
        DateTime.now();
    setState(
      () =>
          _period = DateFormat(
            'yyyy-MM',
          ).format(DateTime(current.year, current.month + delta)),
    );
    _load();
  }

  Widget _periodBar(AdminSection view) => Row(
    children: [
      Expanded(
        child: Text(
          view.period == null ? 'Todos los periodos' : formatDay(view.period!),
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
        ),
      ),
      if (_charges && _period != null)
        TextButton(
          onPressed:
              _loading
                  ? null
                  : () {
                    setState(() => _period = null);
                    _load();
                  },
          child: const Text('Ver todos'),
        ),
      IconButton(
        tooltip: 'Mes anterior',
        onPressed: _loading ? null : () => _shiftMonth(-1),
        icon: const Icon(Icons.chevron_left_rounded),
      ),
      IconButton(
        tooltip: 'Mes siguiente',
        onPressed: _loading ? null : () => _shiftMonth(1),
        icon: const Icon(Icons.chevron_right_rounded),
      ),
    ],
  );

  Widget _searchField() => TextField(
    controller: _search,
    textInputAction: TextInputAction.search,
    maxLength: 100,
    buildCounter:
        (_, {required currentLength, required isFocused, maxLength}) => null,
    onSubmitted: (_) => _load(),
    decoration: InputDecoration(
      hintText: _charges ? 'Buscar concepto' : 'Buscar alumno',
      suffixIcon: IconButton(
        tooltip: 'Buscar',
        onPressed: _loading ? null : _load,
        icon: const Icon(Icons.search_rounded),
      ),
    ),
  );

  Widget _chargeFilters(AdminSection view) {
    Widget pill(
      String label,
      bool selected,
      VoidCallback select, [
      IconData? icon,
    ]) => Padding(
      padding: const EdgeInsets.only(right: 8),
      child: FilterPill(
        label: label,
        selected: selected,
        icon: icon,
        onTap: () {
          if (_loading) return;
          setState(select);
          _load();
        },
      ),
    );
    final kinds = view.options['chargeKinds'] ?? const <AdminOption>[];
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      clipBehavior: Clip.none,
      child: Row(
        children: [
          for (final (value, label) in const [
            (null, 'Todos'),
            ('vencido', 'Vencidos'),
            ('pending', 'Pendientes'),
            ('paid', 'Pagados'),
            ('canceled', 'Cancelados'),
          ])
            pill(label, _status == value, () => _status = value),
          for (final kind in kinds)
            pill(
              kind.label,
              _kind == kind.value,
              () => _kind = _kind == kind.value ? null : kind.value,
              Icons.sell_outlined,
            ),
        ],
      ),
    );
  }

  /// Acción principal primero; lo destructivo vive en el menú de la barra.
  List<String> _buttons(AdminSection view) {
    final actions = view.actions.where((a) => !isDestructive(a)).toList();
    for (final main in const ['saveResult', 'saveAttendance']) {
      if (actions.remove(main)) actions.insert(0, main);
    }
    return actions;
  }

  Widget _actions(List<String> actions, AdminSection view) => Wrap(
    spacing: 8,
    runSpacing: 8,
    children: [
      for (final (index, action) in actions.indexed)
        if (index == 0)
          FilledButton.icon(
            onPressed: _loading ? null : () => _edit(action),
            icon: Icon(_actionIcon(action), size: 19),
            label: Text(adminActionLabel(action, view.forms[action]!)),
          )
        else
          OutlinedButton(
            onPressed: _loading ? null : () => _edit(action),
            child: Text(adminActionLabel(action, view.forms[action]!)),
          ),
    ],
  );

  IconData _actionIcon(String action) => switch (action) {
    'saveAttendance' => Icons.fact_check_outlined,
    'saveResult' || 'saveLeagueResult' => Icons.scoreboard_outlined,
    'inviteStaff' || 'inviteCoach' => Icons.person_add_alt_outlined,
    'markAdminNoticesRead' => Icons.done_all_rounded,
    _ when action.startsWith('update') || action.startsWith('set') =>
      Icons.edit_outlined,
    _ => Icons.add_rounded,
  };

  AdminRow? _row(AdminSection? view, String id) =>
      view?.rows.where((row) => row.id == id).firstOrNull;

  Widget? _summaryPanel(AdminSection view) {
    if (widget.section == 'finanzas') {
      final profit = _row(view, 'utilidad');
      if (profit == null) return null;
      return MoneyPanel(
        title: 'Utilidad del mes',
        main: profit,
        others: [
          for (final id in const ['ingresos', 'egresos'])
            if (_row(view, id) case final AdminRow row) row,
        ],
        onOther: _navigate,
      );
    }
    if (widget.section == 'cuenta') {
      // Las páginas siguientes ya no repiten los totales.
      final pending = _rows.where((row) => row.id == 'pendiente').firstOrNull;
      if (pending == null) return null;
      return MoneyPanel(
        title: pending.title,
        main: pending,
        others: _rows.where((row) => row.id == 'pagado').toList(),
      );
    }
    if ((widget.section == 'partido' || widget.section == 'partido-liga') &&
        view.subtitle?.isNotEmpty == true) {
      return MatchPanel(view.subtitle!);
    }
    return null;
  }

  List<Widget> _dashboard() {
    final finance = _finance;
    final profit = _row(finance, 'utilidad');
    final module = _rows.where((row) => row.id == 'finanzas').firstOrNull;
    final charges = _rows.where((row) => row.id == 'pagos').firstOrNull;
    final overdue = _overdue;
    return [
      if (profit != null && module != null) ...[
        MoneyPanel(
          title: 'Utilidad de ${formatDay(finance!.period ?? '')}',
          main: profit,
          others: [
            for (final id in const ['ingresos', 'egresos'])
              if (_row(finance, id) case final AdminRow row) row,
          ],
          onTap: () => _navigate(module),
        ),
        const SizedBox(height: 12),
      ],
      if (overdue != null && charges != null)
        overdue.rows.isEmpty
            ? const Panel(
              child: Row(
                children: [
                  Icon(
                    Icons.check_circle_rounded,
                    color: EscuelitasColors.pitch,
                  ),
                  SizedBox(width: 10),
                  Expanded(child: Text('Sin cargos vencidos.')),
                ],
              ),
            )
            : _overduePanel(overdue, charges),
    ];
  }

  Widget _overduePanel(AdminSection overdue, AdminRow charges) {
    final count = overdue.rows.length;
    final more = overdue.nextOffset != null;
    // Con más páginas o monedas mezcladas, un total sería engañoso.
    final currencies = overdue.rows.map((row) => row.currency).toSet();
    final total =
        more || currencies.length > 1
            ? null
            : overdue.rows.fold<int>(0, (sum, row) => sum + (row.amount ?? 0));
    return Panel(
      key: const Key('overdue-summary'),
      onTap: () => _navigate(charges, status: 'vencido'),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Tag(
                  more
                      ? 'Más de $count cargos vencidos'
                      : count == 1
                      ? '1 cargo vencido'
                      : '$count cargos vencidos',
                  tone: TagTone.danger,
                ),
                const SizedBox(height: 6),
                if (total != null)
                  Text(
                    formatMoney(total, currencies.first),
                    style: EscuelitasTheme.display(fontSize: 22),
                  ),
                const SoftText('Registra el pago o envía un recordatorio.'),
              ],
            ),
          ),
          const Icon(
            Icons.chevron_right_rounded,
            color: EscuelitasColors.inkSoft,
          ),
        ],
      ),
    );
  }

  /// Filas visibles: sin las que ya aparecen en el panel o la barra inferior.
  List<AdminRow> get _listed => [
    for (final row in _rows)
      if (switch (widget.section) {
        'finanzas' =>
          !const {'ingresos', 'egresos', 'utilidad'}.contains(row.id),
        'cuenta' => !const {'pendiente', 'pagado'}.contains(row.id),
        'mas' => !_tabs.contains(row.id),
        _ => true,
      })
        row,
  ];

  /// Grupos consecutivos con el mismo título.
  List<(String?, List<AdminRow>)> get _groups {
    final groups = <(String?, List<AdminRow>)>[];
    for (final row in _listed) {
      final title = adminGroup(widget.section, row);
      if (groups.isEmpty || groups.last.$1 != title) {
        groups.add((title, [row]));
      } else {
        groups.last.$2.add(row);
      }
    }
    return groups;
  }

  Widget _group(List<AdminRow> rows, AdminSection view) => DecoratedSliver(
    decoration: BoxDecoration(
      color: EscuelitasColors.surface,
      borderRadius: BorderRadius.circular(18),
      border: Border.all(color: EscuelitasColors.outlineVariant),
    ),
    sliver: SliverList.separated(
      itemCount: rows.length,
      separatorBuilder:
          (_, _) => const Divider(
            height: 1,
            indent: 16,
            endIndent: 16,
            color: EscuelitasColors.outlineVariant,
          ),
      itemBuilder: (context, index) {
        final row = rows[index];
        return AdminRecord(
          key: ValueKey((row.destination, row.id)),
          row: row,
          section: widget.section,
          forms: view.forms,
          loadImage: widget.repository.image,
          onAction: (action) => _edit(action, row),
          onLink: _link,
          onOpen: row.destination == null ? null : () => _navigate(row),
        );
      },
    ),
  );

  Widget _empty(AdminSection view) {
    final filtered =
        _search.text.trim().isNotEmpty || _status != null || _kind != null;
    final blindExpenses =
        widget.section == 'gastos' &&
        widget.session.selectedConcreteSchool?.isOwner != true;
    return EmptyStateView(
      icon: adminIcons[widget.section] ?? Icons.inbox_outlined,
      title: filtered ? 'Sin coincidencias' : 'Sin registros para mostrar',
      description:
          blindExpenses
              ? 'Registra un gasto de la escuela. Solo la dirección consulta el listado.'
              : filtered
              ? 'Prueba con otra búsqueda o quita los filtros.'
              : 'Aquí aparecerá la información cuando se registre.',
    );
  }

  Widget _content(AdminSection view) {
    final error = _error;
    final panel = _summaryPanel(view);
    final buttons = _buttons(view);
    final subtitle = view.subtitle ?? '';
    final showSubtitle =
        subtitle.isNotEmpty &&
        subtitle != widget.session.activeSchoolLabel &&
        panel is! MatchPanel;
    final meta = AdminMeta.parse(subtitle);
    final header = <Widget>[
      if (_home) ScreenTitle(view.title),
      if (showSubtitle)
        SoftText(
          [
            ...meta.text,
            for (final status in meta.statuses) status.label,
            if (meta.date case final EventDate date)
              '${date.weekday} ${date.day} ${date.month}, ${date.time}',
            if (meta.score case final String score) score,
          ].join(' · '),
        ),
      if (view.period != null || _charges) _periodBar(view),
      if (_home) ..._dashboard(),
      if (panel != null) panel,
      if (view.search) _searchField(),
      if (_charges) _chargeFilters(view),
      if (buttons.isNotEmpty) _actions(buttons, view),
      if (error != null)
        AlertBanner(
          message:
              error is ApiException
                  ? error.message
                  : 'No pudimos actualizar los datos.',
          isError: true,
        ),
      if (_listed.isEmpty && panel == null && !_loading && error == null)
        _empty(view),
    ];
    return CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          sliver: SliverList.separated(
            itemCount: header.length,
            separatorBuilder: (_, _) => const SizedBox(height: 12),
            itemBuilder: (_, index) => header[index],
          ),
        ),
        for (final (index, (title, rows)) in _groups.indexed) ...[
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            sliver: SliverToBoxAdapter(
              child:
                  title == null
                      ? SizedBox(height: index == 0 && header.isEmpty ? 0 : 16)
                      : SectionTitle(title),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            sliver:
                // Con pocos módulos la lista explica mejor que la cuadrícula.
                _home && _rows.length > 4
                    ? SliverToBoxAdapter(
                      child: ModuleGrid(rows: rows, onOpen: _navigate),
                    )
                    : _group(rows, view),
          ),
        ],
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          sliver: SliverToBoxAdapter(
            child:
                _next == null
                    ? null
                    : OutlinedButton(
                      onPressed: _loading ? null : () => _load(more: true),
                      child: const Text('Cargar más'),
                    ),
          ),
        ),
      ],
    );
  }

  Widget? _navigation(AdminSection? view) {
    final index = _tabs.indexOf(widget.section);
    if (index < 0 ||
        view == null ||
        (_home && !view.rows.any((row) => row.id == 'alumnos'))) {
      return null;
    }
    return NavigationBar(
      selectedIndex: index,
      destinations: const [
        NavigationDestination(
          icon: Icon(Icons.home_outlined),
          selectedIcon: Icon(Icons.home_rounded),
          label: 'Inicio',
        ),
        NavigationDestination(
          icon: Icon(Icons.badge_outlined),
          selectedIcon: Icon(Icons.badge_rounded),
          label: 'Alumnos',
        ),
        NavigationDestination(
          icon: Icon(Icons.groups_outlined),
          selectedIcon: Icon(Icons.groups_rounded),
          label: 'Equipos',
        ),
        NavigationDestination(
          icon: Icon(Icons.payments_outlined),
          selectedIcon: Icon(Icons.payments_rounded),
          label: 'Pagos',
        ),
        NavigationDestination(icon: Icon(Icons.more_horiz), label: 'Más'),
      ],
      onDestinationSelected: (next) {
        if (index == next) return;
        if (next == 0) {
          context.go('/administracion');
        } else {
          context.go(
            Uri(
              path: '/administracion/${_tabs[next]}',
              queryParameters: {'s': widget.schoolId},
            ).toString(),
          );
        }
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final view = _view;
    final error = _error;
    final destructive =
        view?.actions.where(isDestructive).toList() ?? const <String>[];
    return Scaffold(
      bottomNavigationBar: _navigation(view),
      appBar:
          _home
              ? null
              : AppBar(
                title: Text(view?.title ?? 'Administración'),
                actions: [
                  if (view?.export == true)
                    IconButton(
                      tooltip: 'Exportar cargos CSV',
                      onPressed: _sharing || _loading ? null : _export,
                      icon: const Icon(Icons.ios_share_rounded),
                    ),
                  if (destructive.isNotEmpty)
                    AdminActionMenu(
                      tooltip: 'Más opciones',
                      actions: destructive,
                      forms: view!.forms,
                      onSelected: _edit,
                    ),
                ],
              ),
      body: SafeArea(
        child: Column(
          children: [
            if (_home) PortalHeader(session: widget.session),
            if ((_loading && view != null) || _sharing)
              const LinearProgressIndicator(minHeight: 2),
            Expanded(
              child:
                  view == null
                      ? error == null
                          ? const LoadingStateView()
                          : ErrorStateView(
                            title: 'No pudimos cargar la sección',
                            message:
                                error is ApiException
                                    ? error.message
                                    : 'Inténtalo de nuevo.',
                            onRetry: _load,
                          )
                      : RefreshIndicator(
                        color: EscuelitasColors.pitch,
                        onRefresh: _load,
                        child: _content(view),
                      ),
            ),
          ],
        ),
      ),
    );
  }
}

const _tabs = ['inicio', 'alumnos', 'equipos', 'pagos', 'mas'];
