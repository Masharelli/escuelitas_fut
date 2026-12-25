import 'package:flutter/material.dart';

import '../../../app/session_controller.dart';
import '../../../app/theme.dart';
import '../../../shared/format.dart';
import '../../../shared/open_external.dart';
import '../../../shared/widgets/panel.dart';
import '../../../shared/widgets/state_views.dart';
import '../data/family_portal_models.dart';
import '../data/family_portal_repository.dart';
import 'family_data_view.dart';

/// Consulta de cuotas. El cobro desde la app llega en M6.
class PaymentsScreen extends StatelessWidget {
  const PaymentsScreen({
    super.key,
    required this.session,
    required this.repository,
  });

  final SessionController session;
  final FamilyPortalRepository repository;

  @override
  Widget build(BuildContext context) {
    return FamilyDataView<FamilyCharges>(
      session: session,
      load: repository.fetchCharges,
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
            Panel(
              color: EscuelitasColors.primaryContainer,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    data.pending.isEmpty
                        ? 'Sin pagos pendientes'
                        : 'Total por pagar',
                    style: EscuelitasTheme.display(fontSize: 18),
                  ),
                  for (final total in data.totals)
                    Text(
                      formatMoney(total.amountCents, total.currency),
                      style: EscuelitasTheme.display(fontSize: 28),
                    ),
                ],
              ),
            ),
          if (data.pending.isNotEmpty) ...<Widget>[
            const SectionTitle('Por pagar'),
            for (final charge in data.pending)
              _ChargeCard(charge: charge, school: contacts[charge.schoolId]),
          ],
          if (data.history.isNotEmpty) ...<Widget>[
            const SectionTitle('Historial'),
            for (final charge in data.history) _ChargeCard(charge: charge),
          ],
          if (data.autopay.isNotEmpty) ...<Widget>[
            const SectionTitle('Pago automático'),
            Panel(
              child: SoftText(
                <String>[
                  for (final entry in data.autopay)
                    '${entry.childName}: ${entry.active ? 'activo' : 'sin tarjeta guardada'}',
                ].join('\n'),
              ),
            ),
          ],
        ];
      },
    );
  }
}

class _ChargeCard extends StatelessWidget {
  const _ChargeCard({required this.charge, this.school});

  final Charge charge;

  /// Presente solo en cargos por pagar.
  final SchoolContact? school;

  @override
  Widget build(BuildContext context) {
    final tone = switch (charge.status) {
      _ when charge.overdue => TagTone.danger,
      'paid' => TagTone.positive,
      'failed' => TagTone.danger,
      'pending' when charge.amountCents > 0 => TagTone.warning,
      _ => TagTone.neutral,
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Panel(
        key: Key('charge-${charge.id}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Tag(charge.statusLabel, tone: tone),
            const SizedBox(height: 6),
            Text(
              charge.description,
              style: EscuelitasTheme.display(fontSize: 18),
            ),
            SoftText(
              <String>[
                charge.childName,
                charge.schoolName,
                if (charge.period != null) formatDay(charge.period!),
                if (charge.paidOn != null)
                  'Pagado el ${formatDay(charge.paidOn!)}'
                else if (school != null && charge.dueDate != null)
                  '${charge.overdue ? 'Venció' : 'Vence'} el ${formatDay(charge.dueDate!)}',
              ].join(' · '),
            ),
            const SizedBox(height: 4),
            Text(
              formatMoney(charge.amountCents, charge.currency),
              style: EscuelitasTheme.display(fontSize: 21),
            ),
            if (school != null) _HowToPay(school: school!),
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
        const SizedBox(height: 8),
        SoftText(
          school.onlinePayments
              ? 'Puedes pagarla en el portal web o directamente con ${school.name}.'
              : 'Coordina el pago directamente con ${school.name}.',
        ),
        Wrap(
          spacing: 6,
          children: <Widget>[
            if (validPhone)
              TextButton.icon(
                onPressed:
                    () =>
                        openExternal(context, Uri(scheme: 'tel', path: phone)),
                icon: const Icon(Icons.call_outlined, size: 18),
                label: Text(school.phone!),
              ),
            if (school.email != null)
              TextButton.icon(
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
