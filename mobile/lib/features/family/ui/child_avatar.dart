import 'package:flutter/material.dart';

import '../../../app/theme.dart';
import '../data/family_portal_models.dart';
import '../data/family_portal_repository.dart';

/// Foto privada del hijo. Pide una URL firmada y la descarga sin credenciales;
/// solo queda en la memoria de imágenes, que se vacía al cerrar sesión.
class ChildAvatar extends StatefulWidget {
  const ChildAvatar({
    super.key,
    required this.child,
    required this.repository,
    this.size = 52,
  });

  final ChildSummary child;
  final FamilyPortalRepository repository;
  final double size;

  @override
  State<ChildAvatar> createState() => _ChildAvatarState();
}

class _ChildAvatarState extends State<ChildAvatar> {
  String? _url;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(ChildAvatar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.child.photoFilename != widget.child.photoFilename) {
      _url = null;
      _load();
    }
  }

  Future<void> _load() async {
    final filename = widget.child.photoFilename;
    if (filename == null) return;
    try {
      final url = await widget.repository.fetchImageUrl(filename);
      if (mounted && filename == widget.child.photoFilename) {
        setState(() => _url = url);
      }
    } catch (_) {
      // Sin foto disponible se conserva la inicial.
    }
  }

  @override
  Widget build(BuildContext context) {
    final initial = Center(
      child: Text(
        widget.child.firstName.characters.firstOrNull?.toUpperCase() ?? '?',
        style: EscuelitasTheme.display(
          fontSize: widget.size * 0.38,
          color: EscuelitasColors.onPrimaryContainer,
        ),
      ),
    );
    return ExcludeSemantics(
      child: ClipOval(
        child: Container(
          width: widget.size,
          height: widget.size,
          color: EscuelitasColors.primaryContainer,
          child:
              _url == null
                  ? initial
                  : Image.network(
                    _url!,
                    fit: BoxFit.cover,
                    errorBuilder: (_, _, _) => initial,
                  ),
        ),
      ),
    );
  }
}
