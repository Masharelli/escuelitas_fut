# M5 · Validación local del piloto móvil

**25 de diciembre de 2026. Estado parcial.** Base `7ff2851` en `app-movil`. Alcance de familias y entrenadores. Las pruebas usaron datos sintéticos en una base PostgreSQL separada, con Next.js en el equipo local y un emulador de QA independiente del de demostración.

**Entorno.** macOS 27.0.1, Node 26.15.0, Next.js 16.5.3, Flutter 3.29.2 y Dart 3.7.2. Pixel 7 virtual con Android 15 ARM64, API 35. La repetición del recorrido Android se ejecutó con el dispositivo en `Asia/Tokyo`. Para accesibilidad se usó TalkBack 15 y texto al 150 %.

## Matriz de resultados

| Caso | Evidencia obtenida | Cobertura pendiente |
| --- | --- | --- |
| A · Sesión | Acceso en Android, restauración tras detener el proceso y conservación al pasar del APK de prueba 1 al 2. Cerrar sesión, volver atrás y reiniciar llevan al acceso. Por HTTP, revocar una de dos sesiones conserva la otra. La prueba de API verifica que el servicio de restablecimiento invalida el acceso móvil y la renovación. | Restablecimiento desde la interfaz web con ambos dispositivos abiertos, iOS y teléfonos físicos. |
| B · Escuela | La app cambia a una escuela autorizada. Las consultas simultáneas de A, B y todas devuelven el alcance correspondiente. La API rechaza con 404 la ficha y la foto ajenas en sus pruebas. La prueba Flutter↔web cambia a B y comprueba que desaparece el partido de A. | Probar una foto autorizada real del entorno de pruebas y repetir el cambio de cuenta con almacenamiento real y fotos cargadas. |
| C · Convocatoria | En Android, responder Sí por un hermano deja al otro pendiente. El partido conserva las 18:00 con la zona del emulador en Tokio. Flutter y la web local coinciden al volver de Sí a No. Por HTTP, el reenvío mantiene la respuesta y la fecha. `all` devuelve 422, escuela errónea y tutor ajeno devuelven 404. | Repetir el intercambio en iOS y teléfonos físicos. |
| D · Invitación | Familia por enlace pegado en Flutter y personal en Android. Dos cuentas enviaron a la vez la misma invitación familiar por HTTP, con un 200 y un 404. El reintento de la ganadora devuelve 200. Las vencidas, revocadas y dirigidas a otro correo quedan cubiertas por la suite de API. | Abrir desde WhatsApp y correo con la app instalada, cerrada o ausente en el dominio de pruebas. |
| E · Entrenamiento | Android guarda asistencia, pierde de forma simulada la respuesta HTTP y reintenta sin duplicar el aviso. El cliente del tutor recibe la ausencia del hijo y solo los datos de los dos hermanos. La API comprueba los cuatro estados, devuelve 409 tras una edición web y rechaza equipo ajeno o permiso retirado. El plantel del entrenador solo incluye estados de cuotas. | Reproducir un corte de red en teléfonos, revisar la recarga del conflicto en cada plataforma y repetir retiro de permisos en la app instalada. |
| F · Avisos y acceso | Los avisos individuales y grupales llegan al alcance previsto. Marcar A como leída conserva los pendientes de B. Al 150 % se completó el pase de lista en Android. Con TalkBack activo se vio el foco y se abrió Agenda desde la barra de navegación. | Recorrido completo con TalkBack y VoiceOver, incluidas selección de escuela, lectura y pase de lista, y revisión auditiva de los anuncios. |
| K · Distribución | Instalación, actualización de `0.1.0+1` a `0.1.0+2`, reinicio y cierre en Android. Los dos APK eran compilaciones de la misma revisión y se verificó que compartían el certificado de depuración. El APK ARM64 `release` de 9.1 MB compiló con URL HTTPS ficticia. La página web local de invitación respondió. En Android el intent web se resolvió a Chrome y el paquete Flutter no ofreció un destino. | Firma de distribución, HTTPS de pruebas, App Links y Universal Links, instalación desde Play y TestFlight, pruebas físicas y apagado de módulos desde el servidor. |

## Privacidad y preparación de distribución

- **Cuenta y soporte.** El registro está expuesto y la app aún carece de una opción de baja, de un enlace accesible a la política de privacidad y de una entrada de soporte. Antes de abrir el piloto con cuentas reales, definir la retención de datos y resolver la baja desde la app y su recurso web. [Apple App Review Guidelines, sección 5.1.1](https://developer.apple.com/app-store/review/guidelines/#privacy) · [Requisitos de eliminación de cuentas de Google Play](https://support.google.com/googleplay/android-developer/answer/13327111?hl=es)
- **Android.** En el manifiesto empaquetado de `release`, Internet es el único permiso de sistema declarado y HTTP sin cifrar está deshabilitado. La otra declaración es el permiso interno para receptores no exportados. El APK aún está firmado con Android Debug. El manifiesto no contiene reglas de exclusión de respaldo para las preferencias de sesión. Esto se identificó por inspección y no se probó copiar ni restaurar un respaldo. [Guía de distribución Android de Flutter](https://docs.flutter.dev/deployment/android) · [Auto Backup de Android](https://developer.android.com/identity/data/autobackup) · [Documentación de flutter_secure_storage 9.2.4](https://pub.dev/packages/flutter_secure_storage/versions/9.2.4)
- **iOS.** Se revisó que el `Info.plist` deshabilita cargas arbitrarias y permite redes locales. La Mac tiene solo las Command Line Tools y no hay un teléfono de QA conectado. Faltan Xcode completo, simulador, CocoaPods y firma configurada.
- **Datos y alcance.** La prueba de API comprobó `Cache-Control: private, no-store`, los rechazos de acceso y las proyecciones de datos del entrenador. Pagos familiares sigue en consulta y el piloto no enlaza a la contratación institucional. El contrato incluye `requestId` para errores. No hay medición operativa por versión en el alcance revisado. Las evidencias de esta ronda son de QA y no representan uso en escuelas.
- **Accesibilidad.** Se midieron cuatro pares del tema, texto principal 15.15:1, texto secundario 7.10:1, botón principal 7.36:1 y error 8.85:1. Las cuotas y la asistencia muestran estados con texto. A 150 % se trunca el nombre largo de la escuela en el encabezado y el selector muestra el nombre completo. La jerarquía de accesibilidad repite la etiqueta de algunos filtros de Agenda, como `Todos` y `Partidos`. [WCAG 2.2, contraste mínimo](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

## Verificaciones de compilación y regresión

Pasaron ESLint, TypeScript, los scripts de Supabase y seguridad, las pruebas de API con PostgreSQL y rollback, la compilación web y Redocly. Pasaron el formato y análisis de Dart, 16 pruebas de Flutter, el recorrido Flutter↔web y tres pruebas de integración Android. El limitador local devolvió 429 al agotar los intentos en ejecuciones consecutivas. Para repetir el recorrido se usó otra base desechable con el limitador activo.

## Cómo repetir la validación

La base debe estar en el equipo local. Aplicar las migraciones a la instancia de QA, sembrar el escenario antes de cada recorrido que escribe datos y arrancar Next.js solo en loopback. Mantener deshabilitado el envío real de correos y los cobros. Para el emulador Android, `10.0.2.2` apunta al servidor local.

```sh
npm run lint
npx tsc --noEmit
npm run check:supabase
npm run check:security
npm run test:mobile-api
npm run build
npx --yes @redocly/cli lint --extends=minimal docs/mobile/openapi.yaml

cd mobile
dart format --output=none --set-exit-if-changed lib test integration_test
flutter analyze
flutter test
flutter test test/live_backend_e2e_test.dart \
  --dart-define=RUN_LIVE_E2E=true --dart-define=QA_ORIGIN=http://127.0.0.1:3003
```

Antes de correr el recorrido en Android, volver a sembrar en la base de QA y configurar `DEVICE_ID` para el emulador elegido. Para el ensayo de actualización, compilar dos veces con `flutter build apk --debug --build-number=1` y `--build-number=2`, usando la misma URL. Instalar 1, entrar con la cuenta sintética, detener la app y abrirla. Instalar 2 encima con `adb install -r`, abrir, cerrar sesión y volver a abrir.

```sh
QA_PASSWORD=$(node -p "require('../.local/mobile-qa-scenario.json').password")
flutter test integration_test -d "$DEVICE_ID" \
  --dart-define="QA_PASSWORD=$QA_PASSWORD" \
  --dart-define=API_BASE_URL=http://10.0.2.2:3003/api/mobile/v1
```

En la primera ejecución, la prueba del pase de lista apuntó a un botón fuera del área táctil. Se centró el control antes de tocar y se exigió que fuera alcanzable. La repetición pasó los tres recorridos y añadió la comprobación de asistencia desde el cliente del tutor. El recorrido Flutter↔web admite un puerto local de QA para evitar cambiar la base del emulador de demostración.
