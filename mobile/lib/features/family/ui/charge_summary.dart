import 'package:flutter/material.dart';

import '../../../app/theme.dart';
import '../../../shared/format.dart';
import '../../../shared/widgets/panel.dart';
import '../data/family_portal_models.dart';

/// Concepto e importe de un cargo, compartido por Inicio y Pagos.
class ChargeSummary extends StatelessWidget {
  const ChargeSummary({super.key, required this.charge, required this.detail});

  final Charge charge;
  final String detail;

  @override
  Widget build(BuildContext context) {
    final tone = switch (charge.status) {
      _ when charge.overdue => TagTone.danger,
      'paid' => TagTone.positive,
      'failed' => TagTone.danger,
      'pending' when charge.amountCents > 0 => TagTone.warning,
      _ => TagTone.neutral,
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        // Con texto ampliado el importe baja de renglón en vez de cortarse.
        SizedBox(
          width: double.infinity,
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 2,
            children: <Widget>[
              Text(
                charge.description,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                ),
              ),
              Text(
                formatMoney(charge.amountCents, charge.currency),
                style: EscuelitasTheme.display(fontSize: 19),
              ),
            ],
          ),
        ),
        const SizedBox(height: 2),
        SoftText(detail),
        const SizedBox(height: 8),
        Tag(charge.statusLabel, tone: tone),
      ],
    );
  }
}
