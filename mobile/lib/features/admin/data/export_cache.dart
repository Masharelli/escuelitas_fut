import 'dart:io';

import 'package:path_provider/path_provider.dart';

const reportCachePrefix = 'escuelitas-cargos-';

/// Android share_plus deja una copia para el receptor hasta que éste puede abrirla.
Future<void> clearReportCache({bool afterRestart = false}) async {
  try {
    final cache = await getTemporaryDirectory();
    if (afterRestart) {
      await for (final entry in cache.list()) {
        if (entry is Directory &&
            entry.uri.pathSegments
                .where((part) => part.isNotEmpty)
                .last
                .startsWith(reportCachePrefix)) {
          await entry.delete(recursive: true);
        }
      }
    }
    if (!Platform.isAndroid) return;
    final shared = Directory('${cache.path}/share_plus');
    if (!await shared.exists()) return;
    await for (final entry in shared.list()) {
      if (entry is File &&
          entry.uri.pathSegments.last.startsWith(reportCachePrefix) &&
          entry.path.endsWith('.csv')) {
        await entry.delete();
      }
    }
  } on FileSystemException {
    // El sistema pudo limpiar la caché entre el listado y el borrado.
  }
}
