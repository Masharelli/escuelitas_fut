# Escuelitas Fut para iPhone y Android

**Plan de implementación · Base revisada `c8992fc` · 24 de diciembre de 2026**

Construir una sola aplicación Flutter en `mobile/`, con portales según los accesos de cada cuenta. Mantener la web operativa y usar la misma base de datos, usuarios, cobros y reglas. Una convocatoria respondida desde el teléfono debe aparecer al actualizar la web, y viceversa.

**Para delegar** copia el [encargo de ejecución](EJECUCION.md) en una sesión con acceso a este repositorio. La [matriz de cobertura](COBERTURA.md) asigna las 60 páginas actuales a entregas o a la web. El [contrato OpenAPI](openapi.yaml) y el cliente Flutter incluyen los recorridos de familias y entrenadores. El [registro de avances](EJECUCION.md#registro-para-continuar-entre-sesiones) documenta el alcance pendiente por plataforma.

## Qué entregar primero

| Hito | Alcance | Prueba para darlo por terminado |
| --- | --- | --- |
| A · Prueba integral | M0–M2. Una familia existente inicia sesión, ve su agenda y responde una convocatoria. | Instalar en simulador iOS y emulador Android. Cambiar la respuesta desde los dos clientes y comprobar el resultado en la web local. |
| B · Piloto | M3–M5 y los controles de M9 para ese alcance. Familias y entrenadores de academias, avisos internos y consulta de cuotas. | Una familia se vincula por invitación. Un entrenador pasa lista y envía un aviso que llega a la familia. Probar en un iPhone y un Android físicos con datos de prueba. |
| C · Operación escolar | M6–M7. Cobros familiares, administración, dirección, torneos y captura en vivo. | Completar una jornada de escuela y conciliar un pago de prueba en web y móvil. |
| D · Cobertura completa acordada | M8, cierre de M9 y revisión de todas las filas de la matriz. | Probar también una liga, validar instalación y actualización desde canales de prueba y preparar las dos fichas de tienda. |

**Prioridad propuesta.** Empezar por familias y entrenadores permite comprobar en cancha el valor de agenda, avisos y asistencia antes de abordar finanzas. Dueños, administradores y ligas permanecen en el alcance. Para el piloto usar conexión a internet, refresco al volver a la app y reintento explícito. Dejar la sincronización sin conexión y las notificaciones push como ampliaciones. Mantener en web el sitio público, la contratación institucional y los enlaces públicos que deban funcionar sin instalar nada.

## Arquitectura y límites

```text
Web Next.js → páginas y Server Actions ────────┐
                                               ├→ servicios TypeScript → Drizzle → PostgreSQL
Flutter → HTTPS /api/mobile/v1 → Route Handlers ┘                      → Storage privado
                                                                      → Stripe y correo
Webhooks y tareas programadas existentes ────────→ mismos servicios
```

**Situación actual.** Next.js 16.5.3 usa App Router, Auth.js con JWT en la web, credenciales y Google opcional. `src/app/api/` contiene autenticación, imágenes, dos tareas programadas y dos webhooks. Los portales combinan lecturas de servidor y acciones de formulario. Supabase aloja PostgreSQL y Storage. La identidad la resuelve Auth.js. La migración `0023_supabase_security` limita el acceso directo de clientes. Conservarlo.

**Servidor.** Crear `src/app/api/mobile/v1/**/route.ts` con validación Zod, respuestas JSON y servicios en `src/lib/` organizados por área. Hacerlo por flujo. Extraer primero el caso de uso si está dentro de una página o acción. Las dos entradas web y móvil llaman al mismo servicio con un actor verificado. Cookies, `redirect`, `revalidatePath` y `FormData` pertenecen al adaptador web. La API debe invalidar las vistas web afectadas cuando usen caché. No consumir Server Actions desde Dart, analizar HTML ni duplicar reglas contables. En la versión instalada, leer `node_modules/next/dist/docs/app/getting-started/route-handlers.md` y `node_modules/next/dist/docs/app/guides/backend-for-frontend.md`.

**Cliente.** Seguir las [recomendaciones de Flutter](https://docs.flutter.dev/app-architecture/recommendations). Usar vistas y modelos de vista, repositorios con interfaces, un cliente HTTP común y navegación con `go_router`. Propuesta inicial de estado con `ChangeNotifier` y dependencias por constructor. Prescindir de una segunda capa de estado mientras baste esta. Elegir versiones compatibles con el SDK instalado y guardar `pubspec.lock`.

| Ruta propuesta | Responsabilidad |
| --- | --- |
| `mobile/lib/app/` | Inicio, restauración de sesión, enrutador, accesos y tema. |
| `mobile/lib/core/` | HTTP, renovación, almacenamiento seguro, errores, fechas, dinero y configuración pública por ambiente. |
| `mobile/lib/features/{auth,family,coach,admin,league,scorekeeper,notifications}/` | Cada módulo con `data/` y `ui/`. Agregarlo al implementar su primera función. |
| `mobile/lib/shared/` | Controles comunes, avatar privado, estados de carga, error, vacío y conexión. |
| `mobile/test/`, `mobile/integration_test/` | Contrato, repositorios, vistas, navegación, sesión y recorridos con servidor de prueba. |

**Interfaz.** Usar español de México, `src/app/globals.css` y `src/app/layout.tsx` como referencia. Verde `#216142`, fondo `#F8FAF5`, tinta `#17251D`, acento `#FF6A2B`, Bricolage Grotesque e Inter con licencias verificadas. Aplicar el escudo y color permitido por escuela con contraste legible. Preservar la navegación inferior de familias con Inicio, Mis hijos, Agenda y Pagos, más campana de avisos. Para entrenamiento priorizar Mis equipos, pase de lista y Avisos. En administración usar Inicio, Alumnos, Equipos, Pagos y Más según permisos. Mostrar escuela y portal activos. Usar controles Flutter, áreas seguras, texto ampliado, etiquetas para lectores de pantalla y estados con texto además de color. Sustituir tablas anchas por listas filtrables y fichas. Ocultar módulos pendientes sin dejar botones inertes.

## Decisiones que comparten todas las entregas

### Identidad y acceso

1. Para el primer hito, reutilizar la validación de correo, bcrypt y `sessionVersion` de `src/auth.ts`. Extraer una función compartida que lea hash y versión juntos. Preservar Auth.js y sus cookies en web. Evitar que un restablecimiento simultáneo produzca una sesión válida con una contraseña anterior.
2. Proponer sesiones móviles revocables por dispositivo. Emitir tokens opacos de alta entropía con bibliotecas estándar, acceso breve (15 minutos) y renovación rotatoria (máximo absoluto de 30 días como punto de partida). Guardar en servidor solo huellas, expiraciones, usuario, versión, familia de rotación y revocación. Conservar huellas consumidas hasta la expiración para detectar reutilización. Rotar en transacción, revocar la familia ante reutilización y serializar las renovaciones en el cliente. Usar una migración aditiva con RLS y revocaciones de acceso directo, siguiendo las existentes. Nunca exponer JWT de Auth.js como contrato móvil. Ver [RFC 9700, sección 4.14](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14).
3. Guardar renovación en almacenamiento seguro respaldado por Keychain y Android Keystore, acceso en memoria. Limpiar al salir, al cambiar de cuenta o ante revocación. Al cerrar sesión sin red borrar el estado local y distinguirlo de una revocación remota confirmada. Validar vigencia, usuario y `sessionVersion` en cada solicitud. Renovar una vez ante 401 de acceso, nunca repetir a ciegas una escritura. Aplicar límites de intentos persistentes y errores genéricos de login. Seguir [OWASP MASVS](https://mas.owasp.org/MASVS/controls/MASVS-STORAGE-1/).
4. `src/proxy.ts` excluye `/api`. Cada ruta privada debe comprobar sesión, escuela, permiso de la operación y recurso en servidor. Extraer comprobaciones sin redirección de `tenant.ts`, `coach.ts` y `guardians.ts`. Usar `tenantDb(schoolId)` donde corresponda. Para personal exigir escuela concreta, sin elegir otra silenciosamente. Verificar `hasInstitutionAccess` en las operaciones donde aplica. Conservar las excepciones de entrenador y los estados históricos de `plan.ts`.
5. En `/me` calcular los portales por escuela con membresías, `alsoCoach` y vínculos familiares. Una persona puede tener hijos en la misma escuela donde trabaja. Para familias admitir `all` solo en lecturas agregadas de escuelas autorizadas. Validar cada vínculo aunque exista rol `parent`. La selección móvil es independiente de las cookies `active_school` y `family_school`. Al cambiar contexto, cancelar o descartar respuestas anteriores, limpiar vistas, fotos y datos en memoria. Al retirar un permiso, bloquear la siguiente operación y recargar accesos.
6. Para usuarios con Google, si está activo, añadir en M3 inicio en navegador del sistema, código de un solo uso con PKCE S256, estado y retorno verificado. Reutilizar la identidad de proveedor vinculada en `accounts`. No fusionar cuentas por coincidencia de correo. Verificar con una cuenta existente sin contraseña. Auth.js actual no ofrece por sí solo un intercambio móvil. Elegir una integración mantenida y documentar el flujo antes de implementarlo. Revisar [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html) y [Apple 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services). Si aplica, incluir una opción equivalente como Iniciar sesión con Apple o documentar la excepción antes de distribuir.

### Datos y comunicaciones

- El [contrato inicial](openapi.yaml) es la fuente de nombres y tipos de M1–M2. Extenderlo antes de cada nuevo flujo con ejemplos sintéticos, errores y respuestas mínimas. Solo HTTPS fuera del desarrollo local. Usar `Cache-Control: private, no-store` para respuestas privadas. Identificadores opacos, listas acotadas y paginación por cursor estable. Añadir campos compatibles en v1 y reservar v2 para cambios incompatibles.
- Responder 401 si falta sesión válida, 403 por operación prohibida, 404 para recursos ajenos o inexistentes, 409 por conflicto, 422 por validación y 429 por límite. Incluir `requestId` sin cuerpos sensibles. Usar claves de idempotencia para crear pagos, avisos o eventos y control de versión para escrituras concurrentes. Conservar los registros de actividad que ya genera la web.
- **Hora de escuela.** `src/lib/calendar.ts` trata sesiones y partidos como horas civiles. Enviar `startsAtLocal` sin sufijo Z junto con `timeZone: America/Mexico_City`. Un partido a las 18:00 debe verse a las 18:00 de la escuela aunque el teléfono viaje. Reservar UTC con Z para instantes como `paidAt` y `createdAt`. Usar `YYYY-MM-DD` para vencimientos y enteros en centavos con moneda para importes. Calcular becas, mora, calendarios y totales por moneda en servidor.
- **Privacidad.** Devolver campos permitidos explícitamente. Nunca serializar una relación Drizzle completa. Evitar datos de menores, datos financieros, enlaces privados y tokens en consola, analítica, notificaciones de bloqueo y evidencias. Mantener fotos fuera de cachés persistentes. Extraer la autorización de `src/app/api/images/[filename]/route.ts` para Bearer. Usar URL firmada por 60 segundos, renovar solo tras verificar el acceso y nunca reenviar Bearer al host de Storage. Subidas por servidor, máximo 4 MB, PNG/JPEG/WebP. Revisar la ruta local `public/uploads` con imágenes ficticias exclusivamente.
- **Enlaces.** Configurar [Universal Links y Android App Links](https://docs.flutter.dev/ui/navigation/deep-linking) para rutas admitidas, con asociación de dominio, certificados por ambiente y alternativa web. Conservar el destino validado al iniciar sesión. Probar app cerrada, abierta y ausente. Al recibir un enlace, pedir confirmación antes de modificar datos. No aceptar URLs arbitrarias de retorno ni guardar tokens de invitación en logs.

## Entregas ejecutables

Cada entrega incluye servidor, interfaz y pruebas salvo donde se indique otra cosa. No iniciar una reescritura global. Registrar el resultado en [EJECUCION.md](EJECUCION.md).

### M0 · Preparar entornos y datos

- [x] Leer `AGENTS.md`, guías locales, README raíz, `package.json`, `src/db/schema` y migraciones. Comparar la matriz con las rutas actuales. Ejecutar la línea base indicada en el encargo y anotar fallos previos.
- [ ] Revisar `flutter doctor -v`, `flutter devices`, Xcode, simulador, SDK Android, JDK y emulador. En esta revisión no se encontraron `flutter`, `dart` ni `adb` en PATH y solo estaban seleccionadas las Command Line Tools de Xcode. Preparar las herramientas siguiendo la [instalación de Flutter](https://docs.flutter.dev/install). Si falta un SDK, avanzar con el contrato, servidor y pruebas locales.
- [ ] En la raíz, si `mobile/` no existe, crear con `flutter create --platforms=ios,android --project-name escuelitas_fut mobile`. Reservar identificadores definitivos antes de firmar. Configurar URL pública por ambiente mediante `--dart-define=API_BASE_URL=...`. Separar desarrollo, pruebas y producción. Mantener llaves privadas solo en servidor o sistema de firma. Revisar exclusiones en `.vercelignore`, ESLint y Git para builds y credenciales.
- [ ] Preparar datos reproducibles en PostgreSQL local según la matriz y un comando para restaurarlos. No usar datos reales. Confirmar la web operativa y el arranque de Flutter en ambas plataformas.

### M1 · API y sesión

- [x] Implementar las cuatro operaciones de sesión y contexto del contrato, migración aditiva y pruebas de integración. Para la vinculación automática reutilizar `claimStudentsByEmail` solo con identidad verificada. Ejecutarla al establecer o sincronizar cuenta, sin mutar en `GET /me`.
- [x] Conectar acceso Flutter, recuperación de sesión, selector de portal y escuela, estado de cuenta sin acceso y cierre. Conservar la ruta familiar `/login?next=%2Fpadres` y la selección por `e` cuando corresponda.
- [ ] Verificar que web y móvil usan el mismo usuario, que cambiar contraseña invalida ambos, que cerrar un dispositivo conserva el otro y que una renovación paralela no expone otra cuenta.

### M2 · Primera prueba de cancha

- [x] Implementar las dos operaciones familiares de OpenAPI. Adaptar `src/app/padres/agenda/data.ts` para filtrar intervalo y escuela en la consulta, obtener las convocatorias de cada hijo y conservar identificadores de convocatoria. `home-data.ts` hoy devuelve el partido pendiente sin el identificador de convocatoria.
- [x] Crear la primera vista Agenda con filtros de escuela, horario, sede, equipo, hijo y respuesta Sí/No. Reutilizar la regla de `respondToCallup` y reforzar el alcance de escuela, alumno y evento en una escritura atómica compartida. Si se repite la misma respuesta, conservar el resultado sin duplicar efectos. Mostrar guardado solo al confirmar el servidor.
- [ ] Probar dos hermanos en un equipo. Responder por uno y verificar que el otro sigue pendiente. Cambiar desde web y refrescar en el segundo teléfono. Rechazar una convocatoria ajena sin alterar filas. Guardar evidencia del hito A.

### M3 · Acceso y experiencia completa de familias

- [ ] Registro, recuperación, restablecimiento, Google si corresponde, aceptación de invitación y cuenta sin vínculo. Adaptar `src/app/(auth)/`, `password-reset.ts`, `invitations.ts` y `staff-invitations.ts`. Conservar los 15 minutos de restablecimiento y los siete días de invitación. Las invitaciones del personal exigen correo destinatario. Las de tutor se consumen por token válido con sesión. Evitar equiparar las dos reglas.
- [x] Completar Inicio, fichas, estadísticas, becas, agenda con filtros, mapas, uniforme, resultados y tablas. Añadir bandeja, contador y marcar leídos por alcance con `notifications.ts`. Implementar Pagos en consulta con cargos, vencimientos, historial, estado de autopago y contacto de escuela.
- [ ] Verificar enlaces recibidos por correo y WhatsApp, dos escuelas, hijo sin equipo, usuario sin hijos y cuenta con doble función. Probar sesión vencida, invitación revocada y token ya usado. Incluir gestión de cuenta y privacidad de M9 antes de permitir altas en una distribución.

### M4 · Entrenadores y personal

- [x] Implementar aceptación de invitación del personal, equipos asignados, semáforo de pagos sin montos, entrenamientos, partidos, resultados, convocatorias, avisos individuales y grupales. Compartir acciones de `admin/asistencias`, `admin/partidos`, `admin/callups-actions.ts` y `coach/equipos/[teamId]/notice-actions.ts`.
- [x] Para el pase de lista usar los cuatro estados existentes y validar el plantel completo. `replaceForSession` reemplaza la lista. Usar versión compartida con la web y 409 si cambió mientras se editaba. Ofrecer recarga sin sobrescribir a otro entrenador.
- [ ] Completar en iOS la verificación de cambios de portal con `alsoCoach`, acceso retirado, equipo ajeno y pérdida de conexión durante el guardado. Verificar en el dispositivo que la familia recibe el aviso y ve la asistencia autorizada.

### M5 · Validar el piloto

La [validación local de M5](../qa/mobile/m5-piloto.md) documenta los casos que pasaron, la cobertura parcial y los bloqueos para distribuir.

- [ ] Ejecutar pruebas A–F de la matriz, revisar accesibilidad, permisos y privacidad de M9 y medir errores por versión sin información personal. Mantener en web las funciones aún no implementadas, sin enlazar a compras institucionales.
- [ ] Instalar una compilación firmada por plataforma en dispositivos físicos de prueba. Ensayar actualización y cierre de sesión. Preparar TestFlight y pista interna de Play. No distribuir a terceros sin autorización. Corregir bloqueos antes de expandir.

### M6 · Cobros familiares

- [ ] Separar los cargos de servicios deportivos presenciales de la suscripción digital institucional y de las inscripciones de liga. Revisar [Apple 3.1](https://developer.apple.com/app-store/review/guidelines/#payments) y [Google Play Pagos](https://support.google.com/googleplay/android-developer/answer/9858738?hl=es) por producto y territorio. Mantener contratación y renovación institucional en web, sin botones de compra ni redirección comercial en móvil hasta definir el tratamiento aplicable.
- [ ] Extraer `payCharge`, alta y baja de autopago de `src/app/padres/pagos/actions.ts`. Usar Stripe Connect de la escuela, importe recalculado por servidor y Checkout alojado abierto en navegador del sistema. Definir retorno HTTPS fijo por ambiente. No depender de `Origin` del móvil, cookies web ni una URL aportada por el cliente.
- [ ] Conservar bloqueo del cargo, reutilización de sesión abierta y confirmación idempotente por webhook firmado o consulta verificada desde `src/lib/stripe.ts`. Al volver, mostrar pendiente y consultar servidor. [Stripe recomienda webhooks](https://docs.stripe.com/checkout/fulfillment) para cubrir cierres sin retorno. Para autopago persistir la relación entre usuario, alumno, cuenta y sesión de configuración. Reconciliar también si no vuelve al móvil. Probar dos tutores del mismo hijo antes de habilitar cambios de tarjeta.
- [ ] Superar prueba G. Mantener `/api/cron/billing`, `/api/cron/callup-reminders` y ambos webhooks en servidor. No programar cobros en el teléfono.

### M7 · Administración y dirección de academias

- [x] **M7a**. Alumnos, fotos, categorías, equipos, invitaciones de tutores, calendario, entrenamientos, partidos, torneos y designación de estadístico. Reutilizar M4. Añadir captura en vivo para el tutor designado o el personal autorizado en ese partido, con eventos, corrección y cierre único mediante `match-events.ts`.
- [x] **M7b**. Pagos manuales y correcciones, gastos, recordatorios compartibles por WhatsApp, cuotas, becas, cargos, finanzas, reportes y exportación autorizada. Reutilizar `billing.ts`, `billing-rules.ts`, `finance.ts` y `recurring-billing.ts`. Restringir por acción. Eliminar temporales de exportación tras compartir.
- [ ] **M7c**. Perfil, personal, permisos, historial y estado de suscripción. Conservar auditoría con `activity.ts`. Validar estados pendiente, prueba, activo, inactivo y organización existente. Completar pruebas H–I y comparar cifras con la web.

### M8 · Ligas y cierre de cobertura

- [x] Detectar `kind=league` en accesos existentes. Adaptar equipos, plantillas, temporadas, inscripciones, calendario, marcadores, estadísticas, posiciones y registro manual de cobros según permisos. Mantener los enlaces públicos compartibles.
- [ ] Probar al menos dos deportes con criterios de clasificación distintos, separar los cargos de alumnos de los de liga y completar J. Conciliar toda la matriz con el repositorio actualizado.

### M9 · Preparar distribución y recuperación

Aplicar estos controles al piloto y repetirlos al cierre.

El [procedimiento de distribución](DISTRIBUCION.md) reúne la configuración del entorno, el inventario de datos y la compilación por plataforma.

- [ ] Privacidad y soporte accesibles, declaración de datos de SDK, clasificación por edad, revisión de tratamiento de datos de menores y permisos mínimos. Si se permite crear cuentas, ofrecer eliminación desde la app y recurso web para solicitarla. Definir verificación, traspaso del único dueño, retención justificada, borrado y revocación con datos de prueba. Revisar [Apple 5.1.1](https://developer.apple.com/app-store/review/guidelines/#privacy) y [Google Play](https://support.google.com/googleplay/android-developer/answer/13327111?hl=es).
- [ ] Confirmar dominio HTTPS, identificadores de app, versiones mínimas compatibles, certificados, cuentas de tiendas, iconos, capturas en español, notas y cuentas sintéticas de revisión. Verificar requisitos vigentes antes de subir.
- [ ] **Android**. Verificar acceso a internet en el manifiesto de producción y configurar firma sin versionar llaves. Usar APK para instalación local y `flutter build appbundle --release` con configuración del ambiente para Play. Validar instalación desde la pista interna según la [guía Android](https://docs.flutter.dev/deployment/android).
- [ ] **iPhone**. En macOS con Xcode completo, configurar equipo, Bundle ID, perfiles y firma. Ejecutar `flutter build ipa --release` con configuración del ambiente y verificar instalación desde TestFlight según la [guía iOS](https://docs.flutter.dev/deployment/ios). Un simulador no valida distribución.
- [ ] Desplegar primero cambios aditivos de servidor en pruebas, luego cliente. Mantener compatibilidad con la versión previa. Habilitar por escuela y módulo. Ante errores de acceso, datos cruzados o cobros duplicados, desactivar el módulo en servidor, conservar web y conciliación, revisar auditoría y emitir corrección. No revertir datos financieros ni requerir que todos actualicen para cortar el incidente. Registrar qué se instaló y qué sigue sin verificarse.

## Ampliaciones opcionales

**Push.** Después del piloto, integrar FCM con APNs para iOS, registro y baja de dispositivos, preferencia voluntaria y deduplicación por aviso. Conservar la bandeja como fuente de verdad. Un aviso de bloqueo solo indica que hay novedades. Al abrir, revalidar sesión y alcance.

**Sin conexión.** Medir cortes reales en cancha antes de guardar datos localmente. De ser necesario, empezar con borradores cifrados y caducables de asistencia, control de conflictos y confirmación de envío. Nunca encolar cargos ni mostrar una operación pendiente como completada.
