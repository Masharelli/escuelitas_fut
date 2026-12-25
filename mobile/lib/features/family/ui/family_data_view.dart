import 'package:flutter/material.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../core/network/api_error.dart';
import '../../../shared/widgets/state_views.dart';

/// Carga datos de la escuela activa y cubre lo común de las pantallas de
/// familia: espera, error, deslizar para actualizar y volver a la app.
/// Descarta respuestas tardías cuando cambia la escuela o la cuenta.
class FamilyDataView<T> extends StatefulWidget {
  const FamilyDataView({
    super.key,
    required this.session,
    required this.load,
    required this.builder,
  });

  final SessionController session;
  final Future<T> Function(String schoolId) load;
  final List<Widget> Function(BuildContext context, T data) builder;

  @override
  State<FamilyDataView<T>> createState() => _FamilyDataViewState<T>();
}

class _FamilyDataViewState<T> extends State<FamilyDataView<T>>
    with WidgetsBindingObserver {
  T? _data;
  String? _error;
  int _request = 0;
  late int _epoch = widget.session.contextEpoch;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.session.addListener(_onSessionChanged);
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.session.removeListener(_onSessionChanged);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _load();
  }

  void _onSessionChanged() {
    if (_epoch == widget.session.contextEpoch) return;
    _epoch = widget.session.contextEpoch;
    setState(() {
      _data = null;
      _error = null;
    });
    _load();
  }

  Future<void> _load() async {
    final request = ++_request;
    final schoolId = widget.session.activeSchoolId;
    if (!widget.session.isAuthenticated || schoolId == null) return;

    T? data;
    String? error;
    try {
      data = await widget.load(schoolId);
    } on ApiException catch (e) {
      if (!mounted || request != _request) return;
      if (e.isForbidden) {
        await widget.session.reloadAccount();
        return;
      }
      error = e.message;
    } catch (_) {
      error = 'No pudimos leer la respuesta. Inténtalo de nuevo.';
    }
    if (!mounted || request != _request) return;
    setState(() {
      _error = error;
      if (error == null) _data = data;
    });
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    if (data == null) {
      final error = _error;
      if (error == null) return const LoadingStateView();
      return ErrorStateView(
        title: 'No pudimos cargar esta sección',
        message: error,
        onRetry: () {
          setState(() => _error = null);
          _load();
        },
      );
    }
    return RefreshIndicator(
      color: EscuelitasColors.pitch,
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
        children: <Widget>[
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(
                'Mostrando la última información. $_error',
                style: const TextStyle(
                  color: EscuelitasColors.onDangerContainer,
                ),
              ),
            ),
          ...widget.builder(context, data),
        ],
      ),
    );
  }
}
