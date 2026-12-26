# Encargo para el modelo que creará la aplicación

Dar al modelo acceso a la raíz completa del repositorio, incluidas estas instrucciones. Copiar el siguiente bloque para empezar. Para una ejecución supervisada por hitos, añadir al final «En esta sesión completa solo el hito A» y elegir el siguiente hito al reanudar.

## Prompt listo para copiar

```text
Implementa la aplicación Flutter de Escuelitas Fut para iPhone y Android en este repositorio. Lee primero AGENTS.md, README.md, docs/mobile/README.md, docs/mobile/COBERTURA.md, docs/mobile/openapi.yaml y el registro de docs/mobile/EJECUCION.md. Lee las guías relevantes de la versión de Next.js instalada antes de escribir código. Trabaja sobre la revisión actual y conserva los cambios del usuario.

Tu tarea es crear y probar la aplicación y su API. Inspecciona lo que ya existe, retoma la primera entrega pendiente y avanza en orden M0–M9. Aplica los controles de privacidad y distribución de M9 desde el piloto. Cumple los criterios de cada hito y registra la evidencia antes de marcarlo terminado. Si algo depende de herramientas o cuentas externas ausentes, indica exactamente qué falta, deja la prueba pendiente y continúa el trabajo independiente.

Empieza con una prueba de principio a fin. Un tutor de prueba inicia sesión con su cuenta existente, selecciona escuela, ve un partido y responde por uno de dos hermanos. La web refleja el cambio y el otro hermano sigue pendiente. Verifica además que un tutor ajeno no puede leer ni cambiar esa convocatoria. Usa las seis operaciones de openapi.yaml. No inventes endpoints incompatibles ni declares completada una integración con datos simulados.

Crea el cliente en mobile/ y la API en src/app/api/mobile/v1/. Conserva la web y comparte las reglas TypeScript de negocio, autorización y auditoría. Usa PostgreSQL local con datos sintéticos y Stripe en modo de prueba. No muevas la base, no entregues claves de servidor a Flutter, no publiques en tiendas ni modifiques producción. Conserva una sola app con accesos según escuela y portal. Adapta los flujos a controles Flutter y español de México.

Para cada entrega implementa contratos, servidor, cliente y pruebas que correspondan. Ejecuta las verificaciones aplicables de docs/mobile/EJECUCION.md. Mantén el contrato y el registro actualizados. Al terminar la sesión informa qué funciona, qué probaste realmente en cada plataforma, qué quedó bloqueado, dónde están las evidencias y cuál es la siguiente tarea concreta. No afirmes que una compilación se instaló si solo la generaste.
```

## Primer recorrido técnico

1. **M0.** Comprobar la revisión y el estado de Git. Confirmar que la base apunta a una instancia de prueba local sin imprimir credenciales. Preparar las cuentas, dos hermanos y un partido del [escenario reproducible](COBERTURA.md#escenario-reproducible-para-pruebas). Guardar comandos repetibles y registrar las herramientas disponibles.
2. **M1.** Crear el servicio de identidad y una migración aditiva para las sesiones móviles. Añadir pruebas de API reales además de los scripts actuales, que sustituyen partes del entorno web. Implementar `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` y `GET /me`. Conectar login, restauración y cambio de escuela en Flutter.
3. **M2.** Implementar `GET /family/agenda` y `PUT /family/callups/{callupId}/response`. Filtrar hijos autorizados antes de obtener eventos. Devolver los hermanos dentro del mismo evento, cada uno con su propio identificador de convocatoria. Probar un hijo sin convocatoria además de los dos convocados.
4. Abrir la misma familia en móvil y web. Responder Sí en Flutter. Actualizar `/padres/agenda` y confirmar el resultado. Responder No desde web y refrescar Flutter. Conservar el segundo hermano pendiente en ambos sentidos. Repetir en iOS y Android, incluidos los rechazos de la matriz.
5. Registrar el resultado del hito A. Continuar con acceso por invitaciones, navegación familiar y el resto del plan. Evitar construir todos los módulos con pantallas vacías antes de que funcione este recorrido.

## Cómo comprobar cada entrega

Ejecutar desde la raíz donde están `package.json` y `AGENTS.md`. Si faltan dependencias web, instalar con `npm ci`. Preparar el entorno local según el README raíz. Aplicar migraciones únicamente a la base local verificada. Los comandos de validación de base no sustituyen las pruebas HTTP de las rutas móviles.

```sh
git status --short
git rev-parse --short HEAD
node --version
npm run lint
npm run check:supabase
npm run check:security
npm run build
npx --yes @redocly/cli lint --extends=minimal docs/mobile/openapi.yaml
```

- Crear en M1 un script `npm run test:mobile-api` para pruebas de integración con PostgreSQL local. Ejecutarlo desde entonces. Probar esquemas, cabeceras, caducidad, revocación, autorización y errores además del caso exitoso. Conservar las validaciones de la web.
- Si el servidor de desarrollo se encuentra activo, evitar que el build compita por los mismos archivos. Usar una copia de trabajo aislada para la compilación si hace falta. Probar el flujo con el backend local en ejecución mediante `npm run dev`.
- En el cliente, usar una URL alcanzable por el dispositivo. La variable `API_BASE_URL` incluye `/api/mobile/v1`. Para [Android Emulator](https://developer.android.com/studio/run/emulator-networking-address) suele utilizarse el host `10.0.2.2`, para iOS Simulator el host local y para dispositivos físicos un servidor de pruebas HTTPS accesible. Cualquier excepción HTTP local debe limitarse al modo de depuración.

En `mobile/`, después de crear el proyecto y las pruebas, definir `DEVICE_ID` con el dispositivo seleccionado y `API_BASE_URL` con la URL de prueba. Repetir las [pruebas de integración](https://docs.flutter.dev/testing/integration-tests) para ambos sistemas.

```sh
flutter doctor -v
flutter devices
flutter pub get
dart format --output=none --set-exit-if-changed lib test integration_test
flutter analyze
flutter test
flutter test integration_test -d "$DEVICE_ID" --dart-define="API_BASE_URL=$API_BASE_URL"
flutter run -d "$DEVICE_ID" --dart-define="API_BASE_URL=$API_BASE_URL"
```

Para compilar en pruebas usar la URL HTTPS de ese ambiente. Verificar primero identificadores, firma y permisos. Un archivo AAB sirve para distribución por Play. Para una instalación Android directa usar el APK. En iOS probar también el archivo firmado mediante TestFlight cuando se autorice su carga.

```sh
flutter build apk --release --dart-define="API_BASE_URL=$API_BASE_URL"
flutter build appbundle --release --dart-define="API_BASE_URL=$API_BASE_URL"
flutter build ipa --release --dart-define="API_BASE_URL=$API_BASE_URL"
```

## Registro para continuar entre sesiones

Actualizar esta tabla y las casillas del [plan](README.md) al terminar cada entrega. Usar «Pendiente», «En curso», «Parcial» o «Verificada». Separar simulador, dispositivo físico y canal de prueba. Un bloqueo en iOS no impide registrar el resultado real de Android.

| Entrega | Estado | Evidencia pendiente |
| --- | --- | --- |
| M0 | Parcial | Arranque en iOS. Faltan Xcode completo, un runtime de simulador y CocoaPods. Android 15 configurado. |
| M1 | Parcial | Android Keystore verificado en emulador. Falta probar Keychain y el recorrido en teléfonos. |
| M2 | Parcial | Recorrido A–C completo en iOS y dos teléfonos. El emulador Android cubre acceso, selección de escuela y respuesta por un hermano. |
| M3 | Parcial | Recorrido familiar completo en dispositivos, acceso con Google, baja de cuenta y enlaces que abran la app. La invitación del personal está en M4. |
| M4 | Parcial | Ejecución en iOS y validación con dispositivos físicos. |
| M5 | Parcial | QA local de A–F y actualización Android. Faltan iOS, teléfonos físicos, enlaces verificados y controles de publicación. |
| M6 | Parcial | Stripe simulado en la suite de API. La prueba G con el sandbox de Stripe queda pospuesta. |
| M7 | Parcial | H–I verificados en API y recorrido de administración en Android. Quedan pruebas en iOS y dispositivos físicos. |
| M8 | Parcial | Caso J con registro manual verificado en API para fútbol y básquetbol. Quedan iOS y el pago de inscripción con Stripe. |
| M9 | Parcial | Baja de cuenta, revocación, recuperación por módulo, AAB de QA y recorridos en Android con HTTPS temporal. Faltan el entorno permanente, iOS, pruebas físicas y canales de tiendas. |

Al pie de cada avance registrar revisión, archivos y migraciones, comandos con resultado, ambiente y versión de sistema, dispositivo, evidencia anonimizada, decisiones o discrepancias, bloqueos y siguiente paso. Guardar material de QA en `docs/qa/mobile/` solo tras eliminar información sensible. No versionar binarios de distribución, llaves ni credenciales.

### Avance del 24 de diciembre de 2026 · Hito A (M0–M2)

**Revisión.** Rama `app-movil`, sobre `c8992fc`.

**Ambiente.** macOS 27.0.1, Node 26.15.0, Flutter 3.29.2 con Dart 3.7.2, PostgreSQL local y `next dev` en `127.0.0.1:3000`. Solo datos sintéticos. No se tocó producción.

**Archivos principales.**

- Servidor: `src/app/api/mobile/v1/`, `src/lib/mobile/`, `src/lib/credentials.ts` (compartido con Auth.js) y `respondToFamilyCallup` en `src/lib/callups.ts` (compartido con la web).
- Migración aditiva `drizzle/0031_mobile_sessions.sql`, aplicada solo a la base local.
- Cliente: `mobile/`. Datos y pruebas: `scripts/seed-mobile-qa.mjs` y `scripts/test-mobile-api.mjs`.

| Comprobación | Resultado |
| --- | --- |
| `npm run lint`, `npx tsc --noEmit` | Sin errores |
| `npm run check:supabase`, `npm run check:security` | Pasan |
| `npm run test:mobile-api` | Pasa. Handlers reales con PostgreSQL local y rollback |
| `npm run build` en copia aislada | Pasa. Incluye las seis rutas móviles |
| Redocly sobre `openapi.yaml` | Válido |
| `dart format`, `flutter analyze` | Sin cambios ni avisos |
| `flutter test` | 12 pasan. El recorrido en vivo se omite sin `RUN_LIVE_E2E` y cuenta como aprobado |
| Recorrido en vivo | Pasa contra Next.js y PostgreSQL locales |
| `flutter test integration_test` | **No ejecutado.** No hay simulador ni emulador |

El recorrido en vivo ejecuta la interfaz Flutter en la máquina virtual de pruebas de macOS, no en un teléfono, con almacenamiento de sesión en memoria. Comprueba: acceso, selección de escuela, Sí por Alex con Sam pendiente, reflejo en `/padres/agenda`, No desde el formulario web, actualización en Flutter, cambio de escuela, renovación, rechazo 404 al tutor ajeno, cierre de sesión y límite de intentos en paralelo. Para repetirlo, con `npm run dev` activo:

```sh
npm run db:seed-mobile-qa
cd mobile && flutter test test/live_backend_e2e_test.dart --dart-define=RUN_LIVE_E2E=true
```

**Defectos corregidos en esta sesión.**

- El límite de intentos se podía superar en paralelo: de 30 accesos fallidos simultáneos pasaban 15 con un límite de 8. Ahora la fila se bloquea antes de contar.
- Abrir la app sin red llevaba al acceso o borraba la sesión guardada. Ahora la conserva y ofrece reintentar. Solo un 401 la cierra.
- La prueba en vivo enviaba mal el formulario web (sin `$ACTION_ID` y como urlencoded). Era un error de la prueba, no del producto.

**Bloqueos.** Este equipo solo tiene las Command Line Tools: faltan Xcode completo con un simulador iOS, CocoaPods, y Android Studio o el SDK con un emulador. Quedan unos 22 GB libres en disco, conviene liberar espacio antes de instalar ambos.

**Por decidir.** Los identificadores `mx.escuelitasfut.escuelitasFut` (iOS) y `mx.escuelitasfut.escuelitas_fut` (Android) son provisionales. La versión `release` de Android firma con la llave de depuración. Ambos deben definirse antes de distribuir.

**Siguiente paso.** Con las herramientas instaladas, ejecutar `flutter test integration_test -d "$DEVICE_ID"` en ambos sistemas y repetir A–C para cerrar el hito A. Sin depender de eso puede comenzar M3 por el contrato y servidor de invitaciones familiares (`/family/invitations/accept`), seguido de `/family/home`.

### Avance del 25 de diciembre de 2026 · M3 familias

**Revisión.** Rama `app-movil`, servidor en `20eb717`. Mismo ambiente que el avance anterior. Sin migraciones nuevas.

**Servidor.** `auth/register`, `auth/password/forgot`, `family/{home,children,charges,standings}`, `family/invitations/{preview,accept}`, `notifications`, `notifications/read` e `images`. La web y la API comparten alta de cuentas, firma de imágenes y consulta de agenda.

**App.** Navegación Inicio, Mis hijos, Agenda y Pagos, campana de avisos, ficha del hijo, tabla de posiciones, registro, recuperación e invitación. La agenda agrega estado del partido, marcador, uniforme y mapa.

| Comprobación | Resultado |
| --- | --- |
| `npm run lint`, `npx tsc --noEmit`, `check:supabase`, `check:security` | Pasan |
| `npm run test:mobile-api` | Pasa. Aislamiento familiar, invitación vigente, repetida, ajena, vencida y revocada, y cierre de la sesión móvil al restablecer la contraseña (a nivel de servicio) |
| `npm run build` en copia aislada | Pasa |
| Redocly sobre `openapi.yaml` | Válido, con 5 advertencias |
| `dart format`, `flutter analyze` | Sin cambios ni avisos |
| `flutter test` | 16 pasan. El recorrido en vivo se omite sin `RUN_LIVE_E2E` y cuenta como aprobado |
| Recorrido en vivo | Pasa. Agrega Inicio, Pagos, ficha, avisos y una cuenta sin escuelas que acepta una invitación |
| Revisión visual | Diez pantallas renderizadas a 360 × 760 con texto a 100 % y 160 %, sin desbordes. No sustituye al teléfono |
| `flutter test integration_test` | **No ejecutado.** No hay simulador ni emulador |

**Decisiones.**

- La ficha móvil omite CURP, domicilio y notas internas. La web sí muestra CURP y domicilio.
- Pagos es solo consulta. El cobro llega en M6.
- La invitación se vincula solo tras confirmar. El enlace se pega en la app: los enlaces de correo y WhatsApp aún abren la web. El de restablecer contraseña también.
- La invitación pendiente vive en memoria: si se cierra la app antes de aceptarla hay que volver a pegar el enlace.

**Falta en M3.** Acceso con Google (decidir si se activa. En iOS puede obligar a ofrecer una alternativa equivalente), baja de cuenta desde la app (definir qué se conserva, obligatoria antes de distribuir), invitación del personal (M4) y Universal Links y App Links (requieren dominio y certificados). La foto privada se probó en la API, no con una imagen real en la app.

**Siguiente paso.** M4 por el contrato de equipos asignados y pase de lista. En paralelo, instalar simuladores para cerrar A–C y M3.

### Avance del 25 de diciembre de 2026 · M4 entrenadores

**Revisión.** Rama `app-movil`, sobre `41260fd`. La API v1 amplía el contrato a 0.3.0. Se conservó el esquema de PostgreSQL.

**Servidor.** Invitación de personal ligada al correo destinatario, plantel activo de equipos asignados, semáforo de cuotas, entrenamientos, partidos, edición de horarios, convocatorias, resultado y estadísticas por jugador, y avisos internos individuales y grupales. Las escrituras registran el actor efectivo. El portal de entrenadores limita a los equipos asignados incluso si la cuenta también es administradora.

**Flutter.** Mis equipos, plantel, agenda por equipo, pase de lista, convocatoria, resultado y avisos. Se puede pegar la invitación de personal y confirmarla desde la cuenta destinataria. La familia ve el estado registrado de sus hijos en la agenda. Las notas de asistencia son internas.

**Pase de lista.** La web y Flutter envían la misma versión del plantel y la lista. PostgreSQL serializa los guardados por sesión y valida que lleguen todos los alumnos activos. La app y la web ofrecen recarga si otra edición cambió la versión. Si se pierde la respuesta y se reenvía una lista idéntica a la ya guardada, se confirma sin duplicar los avisos de ausencia.

| Comprobación | Resultado |
| --- | --- |
| `npm run lint`, `npx tsc --noEmit`, `check:supabase`, `check:security`, `npm run build` | Pasan. La compilación web se ejecutó en una copia aislada con las rutas de M4. |
| `npm run test:mobile-api` | Pasa con PostgreSQL local y rollback. Cubre correo destinatario, invitaciones usadas, revocadas y vencidas, equipo ajeno, retiro de permisos, cuatro estados, conflicto entre la acción web y el handler móvil, aviso sin duplicados, destinatarios, convocatorias y marcador. |
| Redocly sobre `openapi.yaml` | Válido sin advertencias. |
| `dart format`, `flutter analyze`, `flutter test` | Sin cambios de formato ni avisos. 16 pruebas pasan. |
| Regresión con el servidor activo | Flutter y la web local coinciden al responder una convocatoria. También pasan la agenda, la invitación familiar y los avisos. |
| `flutter test integration_test` en emulador Android 15 ARM64 | Pasan tres recorridos. Acceso familiar y respuesta de un hermano, cambio al portal de entrenador con `alsoCoach`, pase de lista con pérdida simulada de la respuesta HTTP y reintento, aviso al tutor y aceptación de invitación de personal. El pase de lista se probó con texto al 150 %. |
| Simulador iOS y teléfonos físicos | Pendientes. |

**Ambiente.** macOS 27.0.1, Flutter 3.29.2, Dart 3.7.2 y PostgreSQL local con datos sintéticos. Se instaló OpenJDK 17 y el SDK de Android con un emulador Pixel 7, API 35. El proyecto fija el NDK 27.0.12077973 que requieren los plugins Flutter. El SDK instaló y compiló las dependencias aunque Flutter 3.29.2 reporta como desconocido el estado general de licencias con la herramienta instalada.

**Correcciones durante QA.** La recarga de la agenda tras guardar reasignaba su Future dentro de un callback que devolvía ese Future. Ahora actualiza el estado de forma síncrona. La prueba del hito A desplaza la agenda hasta el partido para acomodar la pantalla del emulador.

**Pendientes.** Xcode completo, el runtime del simulador y CocoaPods. Las invitaciones de correo y WhatsApp siguen abriendo la web. La aceptación móvil usa el enlace pegado o una ruta ya entregada a Flutter. Completar en M5 los controles de privacidad, VoiceOver y TalkBack, y las pruebas físicas del piloto. El piloto y la distribución siguen pendientes.

### Avance del 25 de diciembre de 2026 · M5 validación del piloto

**Revisión.** Rama `app-movil`, sobre `7ff2851`. Validación con PostgreSQL aislado, datos sintéticos, Next.js local y un segundo emulador Android 15. Se ajustaron las pruebas y la documentación. El alcance y el detalle de cada prueba están en el [informe M5](../qa/mobile/m5-piloto.md).

**Resultado.** Pasan tres recorridos en Android y el recorrido Flutter ↔ web. Se comprobaron el guardado y lectura de asistencia, la invitación concurrente, los avisos por alcance, la conservación de sesión al actualizar dos APK de depuración y el cierre de sesión. Se compiló e inspeccionó un APK `release` local.

**Para cerrar M5.** Probar en iOS y teléfonos físicos, habilitar enlaces verificados en el dominio de pruebas, preparar privacidad, soporte y baja de cuenta, y verificar firma de distribución y controles de piloto antes de habilitar canales de tiendas.

### M7 y M8 · Administración y ligas

Rama `app-movil`, sobre `806e173`. Las ligas usan el portal de administración de Flutter con secciones de equipos, plantillas, temporadas, calendario, marcadores, estadísticas por deporte, posiciones e inscripciones. Los propietarios definen la cuota por equipo y generan cargos. Los administradores pueden registrar pagos manuales. Cada cargo de liga se guarda en `league_charges`.

- `npm run test:mobile-api` y `npm run check:security` pasaron con PostgreSQL local aislado. M7 cubre el registro y la corrección de pagos, becas, renovación anual, exportación por rol, acceso institucional y captura en vivo con reasignación y cierre repetido. M8 cubre inscripción y calendario idempotentes, permisos por liga, estadísticas en la consulta pública, posiciones de fútbol y básquetbol y cobro manual.
- El recorrido M7 abrió el estado de cuenta, registró un pago manual y cerró un partido en un emulador Android 15. El recorrido M8 generó el calendario, guardó un marcador de 3–1 y consultó las posiciones en Android 15. La página pública de esa temporada en Next.js mostró el mismo marcador.
- La prueba con Stripe, las pruebas en teléfonos físicos e iOS y la distribución siguen pendientes.

### M9 · Privacidad, baja de cuenta y preparación de distribución

**Baja y accesos.** Probé la baja desde `/cuenta/eliminar` en Chrome y desde Cuenta en el emulador Android 15. La app regresó al acceso y una segunda sesión recibió `401`. En PostgreSQL aislado se verificaron contraseña incorrecta, revocación de renovación, bloqueo del único dueño, traspaso a un administrador y conservación de los cobros. La revalidación reciente de Google requiere una cuenta de ese proveedor en el entorno de pruebas.

**Recuperación.** La suite de API verificó el apagado por organización para `admin`, `league` y el inicio de cobros, así como la reactivación y la consulta de cobros ya iniciados. La configuración incluye `coach` para el apagado del portal de entrenadores. ESLint, TypeScript, el análisis y las pruebas de Flutter y la validación OpenAPI pasaron.

**Artefactos.** Los AAB de QA se compilaron con Android API 36 y certificado local. `bundletool` validó el AAB y generó APK de prueba con el mismo certificado. En un emulador Android 15 limpio se instaló `0.1.0+1`, se actualizó a `0.1.0+2` y ambas versiones abrieron el inicio de sesión. El manifiesto de producción declara Internet, deshabilita HTTP sin cifrar y excluye las preferencias de sesión del respaldo y transferencia. Se verificó la alineación de 16 KB del paquete y de las librerías de 64 bits. La Mac tiene Command Line Tools. Sigue pendiente compilar iOS con Xcode completo.

**Antes de publicar.** Configurar el dominio HTTPS, el correo de soporte y las cuentas de tiendas, confirmar sus identificadores y la retención de datos, revisar las fichas de privacidad y validar instalación y actualización en un iPhone y un Android físicos. El [procedimiento de distribución](DISTRIBUCION.md) incluye la configuración y los comandos. La prueba con Stripe sigue pospuesta.

### M9 · HTTPS temporal y evaluación de Supabase

La compilación de producción de Next.js pasó con las migraciones aplicadas a una base PostgreSQL local aislada. El túnel HTTPS sirvió datos sintéticos. Verifiqué el inicio de sesión móvil y web, la cookie `Secure`, la agenda, Privacidad, Soporte, la página de baja y el bloqueo del inicio de Checkout.

En Android 15 pasaron los recorridos de agenda y confirmación de convocatoria, baja de cuenta y revocación de otra sesión usando la URL HTTPS. Instalé el APK ARM64 firmado con la clave de QA en el emulador, inicié sesión y abrí el portal familiar. El APK quedó en `.local/` y la URL dura mientras el proceso del túnel esté activo.

Para un HTTPS permanente falta una base de QA separada. El proyecto Vercel actual conserva el dominio de producción y Supabase no tiene una rama de QA. El [procedimiento de distribución](DISTRIBUCION.md#https-temporal-y-preparación-de-una-base-de-qa) incluye la evaluación de costo y el esquema de conexión.
