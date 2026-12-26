import 'package:flutter/material.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../core/network/api_error.dart';
import '../../../shared/format.dart';
import '../../../shared/open_external.dart';
import '../../../shared/widgets/panel.dart';
import '../../../shared/widgets/state_views.dart';
import '../data/family_payments_repository.dart';
import '../data/family_portal_models.dart';
import '../data/family_portal_repository.dart';
import 'charge_summary.dart';
import 'family_data_view.dart';

class PaymentsScreen extends StatefulWidget {
  const PaymentsScreen({
    super.key,
    required this.session,
    required this.repository,
    this.payments,
  });

  final SessionController session;
  final FamilyPortalRepository repository;

  final FamilyPaymentsRepository? payments;

  @override
  State<PaymentsScreen> createState() => _PaymentsScreenState();
}

class _PaymentsScreenState extends State<PaymentsScreen>
    with WidgetsBindingObserver {
  bool _busy = false;
  int _version = 0;
  ({String id, String schoolId, bool isAutopay, int epoch})? _browser;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final flow = _browser;
    if (state == AppLifecycleState.resumed && !_busy && flow != null) {
      _browser = null;
      if (flow.epoch == widget.session.contextEpoch) {
        _run(() => _status(flow.id, flow.schoolId, flow.isAutopay));
      }
    }
  }

  Future<void> _run(Future<String?> Function() action) async {
    if (_busy) return;
    final epoch = widget.session.contextEpoch;
    setState(() => _busy = true);
    String? message;
    try {
      message = await action();
    } on ApiException catch (error) {
      message = error.message;
    } catch (_) {
      message = 'No se pudo completar la consulta. Intenta de nuevo.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (epoch == widget.session.contextEpoch && message != null) _version++;
    });
    if (message != null && epoch == widget.session.contextEpoch) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
    }
  }

  Future<String?> _status(String id, String schoolId, bool autopay) async {
    final payments = widget.payments!;
    if (autopay) {
      final status = await payments.autopayStatus(id, schoolId);
      return switch (status) {
        'active' => 'Pago automático activo.',
        'pending' => 'La tarjeta sigue pendiente de confirmación.',
        _ => 'Pago automático desactivado.',
      };
    }
    final status = await payments.chargeStatus(id, schoolId);
    return switch (status) {
      'paid' => 'Pago confirmado.',
      'processing' => 'Stripe sigue confirmando el pago.',
      'canceled' => 'La escuela canceló el cargo.',
      _ => 'El cargo sigue pendiente.',
    };
  }

  Future<String?> _open(String id, String schoolId, bool autopay) async {
    final epoch = widget.session.contextEpoch;
    final payments = widget.payments!;
    final uri =
        autopay
            ? await payments.enableAutopay(id, schoolId)
            : await payments.checkout(id, schoolId);
    if (!mounted || epoch != widget.session.contextEpoch) return null;
    _browser = (id: id, schoolId: schoolId, isAutopay: autopay, epoch: epoch);
    await openExternal(context, uri);
    return null;
  }

  Future<void> _enable(String id, String schoolId) async {
    final epoch = widget.session.contextEpoch;
    final approved = await showDialog<bool>(
      context: context,
      builder:
          (context) => AlertDialog(
            title: const Text('Activar pago automático'),
            content: const Text(
              'Autorizas a la escuela a cobrar las cuotas mensuales de este alumno a la tarjeta que guardes en Stripe. Puedes cancelar el pago automático desde Pagos.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Cancelar'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Continuar en Stripe'),
              ),
            ],
          ),
    );
    if (approved == true && mounted && epoch == widget.session.contextEpoch) {
      await _run(() => _open(id, schoolId, true));
    }
  }

  @override
  Widget build(BuildContext context) {
    return FamilyDataView<FamilyCharges>(
      key: ValueKey(_version),
      session: widget.session,
      load: widget.repository.fetchCharges,
      builder: (context, data) {
        final contacts = <String, SchoolContact>{
          for (final school in data.schools) school.id: school,
        };
        return <Widget>[
          const ScreenTitle('Pagos'),
          const SizedBox(height: 14),
          if (data.pending.isEmpty && data.history.isEmpty)
            const EmptyStateView(
              icon: Icons.payments_outlined,
              title: 'Sin cargos por ahora',
              description:
                  'Cuando la escuela genere cuotas o cobros, aparecerán aquí.',
            )
          else
            _Balance(data: data),
          if (data.pending.isNotEmpty) ...<Widget>[
            const SectionTitle('Por pagar'),
            for (final charge in data.pending)
              _ChargeCard(
                charge: charge,
                showSchool: contacts.length > 1,
                onPay:
                    widget.payments != null &&
                            contacts[charge.schoolId]?.onlinePayments == true &&
                            !_busy
                        ? () =>
                            _run(() => _open(charge.id, charge.schoolId, false))
                        : null,
                onRefresh:
                    charge.checkoutStarted && widget.payments != null && !_busy
                        ? () => _run(
                          () => _status(charge.id, charge.schoolId, false),
                        )
                        : null,
              ),
            for (final school in contacts.values)
              if (data.pending.any((charge) => charge.schoolId == school.id))
                _HowToPay(school: school),
          ],
          if (data.history.isNotEmpty) ...<Widget>[
            const SectionTitle('Historial'),
            PanelGroup(
              children: <Widget>[
                for (final charge in data.history)
                  PanelRow(
                    key: Key('charge-${charge.id}'),
                    child: ChargeSummary(
                      charge: charge,
                      detail: _chargeDetail(charge, contacts.length > 1),
                    ),
                  ),
              ],
            ),
          ],
          if (data.autopay.isNotEmpty) ...<Widget>[
            const SectionTitle('Pago automático'),
            for (final entry in data.autopay)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Panel(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        entry.childName,
                        style: EscuelitasTheme.display(fontSize: 18),
                      ),
                      const SizedBox(height: 6),
                      Tag(
                        entry.active
                            ? 'Activo'
                            : entry.status == 'pending'
                            ? 'Pendiente de confirmación'
                            : 'Desactivado',
                        tone:
                            entry.active
                                ? TagTone.positive
                                : entry.status == 'pending'
                                ? TagTone.warning
                                : TagTone.neutral,
                      ),
                      if (!entry.canManage && entry.schoolId != null)
                        const SoftText(
                          'Otro tutor administra el pago automático.',
                        ),
                      if (entry.schoolId != null &&
                          entry.canManage &&
                          widget.payments != null)
                        Wrap(
                          children: [
                            if (!entry.active && entry.onlinePayments)
                              TextButton(
                                onPressed:
                                    _busy
                                        ? null
                                        : () => _enable(
                                          entry.studentId,
                                          entry.schoolId!,
                                        ),
                                child: Text(
                                  entry.status == 'pending'
                                      ? 'Continuar configuración'
                                      : 'Activar pago automático',
                                ),
                              ),
                            if (entry.status == 'pending')
                              TextButton(
                                onPressed:
                                    _busy
                                        ? null
                                        : () => _run(
                                          () => _status(
                                            entry.studentId,
                                            entry.schoolId!,
                                            true,
                                          ),
                                        ),
                                child: const Text('Consultar estado'),
                              ),
                            if (entry.status != 'off')
                              TextButton(
                                onPressed:
                                    _busy
                                        ? null
                                        : () => _run(() async {
                                          await widget.payments!.disableAutopay(
                                            entry.studentId,
                                            entry.schoolId!,
                                          );
                                          return 'Pago automático desactivado.';
                                        }),
                                child: const Text('Desactivar'),
                              ),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
          ],
        ];
      },
    );
  }
}

/// Adeudo total, el dato que se busca al abrir Pagos.
class _Balance extends StatelessWidget {
  const _Balance({required this.data});

  final FamilyCharges data;

  @override
  Widget build(BuildContext context) {
    const soft = TextStyle(
      color: EscuelitasColors.primaryContainer,
      fontSize: 15,
      fontWeight: FontWeight.w500,
    );
    final overdue = data.pending.where((charge) => charge.overdue).length;
    return PitchPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            data.pending.isEmpty ? 'Sin pagos pendientes' : 'Total por pagar',
            style: soft,
          ),
          for (final total in data.totals)
            Text(
              formatMoney(total.amountCents, total.currency),
              style: EscuelitasTheme.display(fontSize: 38, color: Colors.white),
            ),
          if (overdue > 0)
            Text(
              overdue == 1 ? '1 cargo vencido' : '$overdue cargos vencidos',
              style: soft.copyWith(color: Colors.white),
            ),
        ],
      ),
    );
  }
}

String _chargeDetail(Charge charge, bool showSchool) => <String>[
  charge.childName,
  if (showSchool) charge.schoolName,
  if (charge.paidOn != null)
    'pagado el ${formatDay(charge.paidOn!)}'
  else if (charge.status == 'pending' && charge.dueDate != null)
    '${charge.overdue ? 'venció' : 'vence'} el ${formatDay(charge.dueDate!)}'
  else if (charge.period != null)
    formatDay(charge.period!),
].join(', ');

class _ChargeCard extends StatelessWidget {
  const _ChargeCard({
    required this.charge,
    required this.showSchool,
    this.onPay,
    this.onRefresh,
  });

  final Charge charge;
  final bool showSchool;
  final VoidCallback? onPay;
  final VoidCallback? onRefresh;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Panel(
        key: Key('charge-${charge.id}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            ChargeSummary(
              charge: charge,
              detail: _chargeDetail(charge, showSchool),
            ),
            if (onPay != null || onRefresh != null) ...[
              const SizedBox(height: 14),
              Wrap(
                spacing: 8,
                children: [
                  if (onPay != null)
                    FilledButton(
                      onPressed: onPay,
                      child: Text(
                        charge.checkoutStarted
                            ? 'Continuar en Stripe'
                            : 'Pagar en línea',
                      ),
                    ),
                  if (onRefresh != null)
                    TextButton(
                      onPressed: onRefresh,
                      child: const Text('Consultar estado'),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _HowToPay extends StatelessWidget {
  const _HowToPay({required this.school});

  final SchoolContact school;

  @override
  Widget build(BuildContext context) {
    final phone = school.phone?.replaceAll(RegExp(r'[^+\d]'), '');
    final validPhone =
        phone != null && RegExp(r'^\+?\d{7,15}$').hasMatch(phone);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        const SizedBox(height: 6),
        SoftText(
          school.onlinePayments
              ? 'También puedes coordinar el pago con ${school.name}.'
              : 'Coordina el pago directamente con ${school.name}.',
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: <Widget>[
            if (validPhone)
              OutlinedButton.icon(
                onPressed:
                    () =>
                        openExternal(context, Uri(scheme: 'tel', path: phone)),
                icon: const Icon(Icons.call_outlined, size: 18),
                label: Text(school.phone!),
              ),
            if (school.email != null)
              OutlinedButton.icon(
                onPressed:
                    () => openExternal(
                      context,
                      Uri(scheme: 'mailto', path: school.email),
                    ),
                icon: const Icon(Icons.mail_outline_rounded, size: 18),
                label: Text(school.email!),
              ),
          ],
        ),
      ],
    );
  }
}
