import 'package:flutter/material.dart';

import '../../../app/session_controller.dart';
import '../../../core/network/api_error.dart';
import '../../../shared/widgets/state_views.dart';
import '../../../shared/widgets/auth_form.dart';

class CoachLoad<T> extends StatefulWidget {
  const CoachLoad({
    super.key,
    required this.session,
    required this.load,
    required this.builder,
  });

  final SessionController session;
  final Future<T> Function() load;
  final Widget Function(
    BuildContext context,
    T data,
    Future<void> Function() reload,
  )
  builder;

  @override
  State<CoachLoad<T>> createState() => _CoachLoadState<T>();
}

class _CoachLoadState<T> extends State<CoachLoad<T>> {
  late Future<T> _future = _load();

  Future<T> _load() async {
    final epoch = widget.session.contextEpoch;
    try {
      return await widget.load();
    } on ApiException catch (error) {
      if (mounted &&
          epoch == widget.session.contextEpoch &&
          error.isForbidden) {
        await widget.session.reloadAccount(bannerMessage: error.message);
      }
      rethrow;
    }
  }

  Future<void> _reload() async {
    if (!mounted) return;
    final next = _load();
    setState(() {
      _future = next;
    });
    try {
      await next;
    } catch (_) {
      // FutureBuilder muestra el error de la carga.
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<T>(
    future: _future,
    builder: (context, snapshot) {
      if (snapshot.connectionState != ConnectionState.done) {
        return const LoadingStateView();
      }
      if (snapshot.hasError) {
        return ErrorStateView(
          title: 'No pudimos abrir esta pantalla',
          message: coachError(snapshot.error!),
          onRetry: _reload,
        );
      }
      return widget.builder(context, snapshot.data as T, _reload);
    },
  );
}

String coachError(Object error) =>
    error is ApiException
        ? error.message
        : 'No pudimos completar la operación. Inténtalo de nuevo.';

class CoachForm extends StatefulWidget {
  const CoachForm({
    super.key,
    required this.session,
    required this.label,
    required this.save,
    required this.children,
    this.onConflict,
    this.onMissing,
    this.enabled = true,
  });

  final SessionController session;
  final String label;
  final Future<bool> Function() save;
  final List<Widget> children;
  final Future<void> Function()? onConflict;
  final VoidCallback? onMissing;
  final bool enabled;

  @override
  State<CoachForm> createState() => _CoachFormState();
}

class _CoachFormState extends State<CoachForm> {
  final _key = GlobalKey<FormState>();
  String? _error;
  bool _busy = false;
  bool _conflict = false;

  Future<void> _save() async {
    if (!_key.currentState!.validate()) return;
    FocusManager.instance.primaryFocus?.unfocus();
    final epoch = widget.session.contextEpoch;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final saved = await widget.save();
      if (saved && mounted && epoch == widget.session.contextEpoch) {
        Navigator.of(context).pop(true);
        return;
      }
    } catch (error) {
      if (!mounted || epoch != widget.session.contextEpoch) return;
      if (error is ApiException && error.isForbidden) {
        await widget.session.reloadAccount(bannerMessage: error.message);
      } else if (error is ApiException &&
          error.isNotFound &&
          widget.onMissing != null) {
        widget.onMissing!();
        return;
      } else {
        _error = coachError(error);
        _conflict =
            error is ApiException && error.code == 'ATTENDANCE_CONFLICT';
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: Form(
      key: _key,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
        children: [
          IgnorePointer(
            ignoring: _busy || _conflict,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: widget.children,
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            AlertBanner(message: _error!, isError: true),
          ],
          const SizedBox(height: 16),
          if (_conflict)
            OutlinedButton(
              onPressed: widget.onConflict,
              child: const Text('Recargar pase de lista'),
            )
          else
            FilledButton(
              onPressed: _busy || !widget.enabled ? null : _save,
              child: Text(_busy ? 'Guardando…' : widget.label),
            ),
        ],
      ),
    ),
  );
}
