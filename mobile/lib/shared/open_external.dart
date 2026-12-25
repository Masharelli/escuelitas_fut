import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// Abre teléfono, correo o mapa fuera de la app y avisa si no es posible.
Future<void> openExternal(BuildContext context, Uri uri) async {
  final messenger = ScaffoldMessenger.of(context);
  var opened = false;
  try {
    opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    // Sin una aplicación capaz de abrirlo se informa abajo.
  }
  if (!opened) {
    messenger.showSnackBar(
      const SnackBar(content: Text('No pudimos abrirlo en este teléfono.')),
    );
  }
}
