# Cobertura y pruebas de aceptación

[Plan](README.md) · [Encargo](EJECUCION.md) · [API propuesta](openapi.yaml)

## Inventario de páginas

Base `c8992fc`. Cada ruta corresponde a una página en `src/app`. Se omite el grupo `(auth)`. Las entregas se definen en el plan. Las páginas públicas conservan su versión web aunque exista un destino en la app. Los controles de una pantalla deben respetar los permisos de cada acción.

| Rutas web | Entrega | Comportamiento previsto |
| --- | --- | --- |
| `/`, `/que-incluye` | Web | Presentación y marketing. La app abre sesión o el último portal permitido. |
| `/e/[slug]`, `/e/[slug]/temporada/[seasonId]` | Web y M8 | Perfil público y consulta compartible. Conservar contexto de escuela al entrar. |
| `/login` | M1, M3 | Credenciales y después proveedor opcional. Preservar destino familiar y escuela. |
| `/registro`, `/recuperar-contrasena`, `/restablecer-contrasena` | M3 | Cuenta, solicitud de correo y restablecimiento con token de un solo uso. |
| `/acceso-familias`, `/invitacion/[token]` | M3 | Revisar acceso, mostrar escuela, aceptar invitación y abrir ficha vinculada. |
| `/invitacion-coach/[token]` | M4 | Verificar destinatario para acceso de entrenador o administrador. |
| `/confirmar/[token]` | Web | Mantener confirmación por enlace sin sesión en navegador. En la app usar la convocatoria autenticada de M2. |
| `/padres` | M3 | Próximo cargo, convocatoria, dos próximos eventos, hijos y estado vacío. |
| `/padres/hijos`, `/padres/hijos/[id]` | M3 | Ficha, foto, equipo, becas y estadísticas de hijos vinculados. |
| `/padres/agenda`, `/padres/partidos`, `/padres/entrenamientos` | M2, M3 | Una sola agenda. Las dos últimas rutas aplican filtros. Convocatorias por alumno, sede, uniforme, resultados y clasificación. |
| `/padres/avisos` | M3 | Contador y lectura por escuela o todas las familiares. |
| `/padres/pagos` | M3, M6 | Consulta por hijo, pendientes e historial. Después, pago y autopago verificados. |
| `/coach`, `/coach/equipos/[teamId]` | M4 | Equipos asignados, plantel, semáforo y envío de avisos. |
| `/coach/avisos`, `/coach/sesiones/[id]`, `/coach/partidos/[id]` | M4 | Avisos, lista, convocatorias, horarios, edición y resultados según permisos. |
| `/estadistico/[matchId]` | M7a | Acceso por partido al tutor designado o al personal autorizado. Reloj de fases, goles, tarjetas y cierre. |
| `/admin`, `/admin/avisos` | M7, M8 | Inicio por rol, organización, periodo y acceso institucional. Bandeja del personal. |
| `/admin/alumnos`, `/admin/alumnos/nuevo`, `/admin/alumnos/[id]`, `/admin/alumnos/[id]/editar` | M7a | Directorio, alta, edición, estado, ficha, foto e invitaciones. Baja y borrado con las restricciones actuales. |
| `/admin/equipos`, `/admin/equipos/[teamId]` | M7a | Categorías, equipos, plantel, asignación e invitación de entrenador por el dueño. |
| `/admin/asistencias`, `/admin/asistencias/[id]`, `/admin/calendario` | M7a | Programación, lista y calendario. Reutilizar las vistas de M4. |
| `/admin/partidos`, `/admin/partidos/[id]`, `/admin/torneos`, `/admin/torneos/[id]` | M7a | Partidos, convocatorias, estadístico, resultados, clasificación e imagen oficial. |
| `/admin/pagos`, `/admin/gastos` | M7b | Operación de caja, correcciones, gastos y recordatorios. Separar privilegios de dueño. |
| `/admin/cuotas`, `/admin/becas` | M7b | Planes, calendario, cargos y descuentos del dueño. Conexión Stripe con flujo web autorizado. |
| `/admin/finanzas`, `/admin/finanzas/[studentId]` | M7b | Reportes, detalle, movimientos de caja y exportación del dueño. |
| `/admin/usuarios`, `/admin/escuela` | M7c | Perfil de la organización, personal, acceso doble y revocaciones. |
| `/admin/escuela/historial`, `/admin/movimientos` | M7c | Historial paginado. La segunda ruta es un alias de la primera. |
| `/admin/suscripcion` | M7c y web | Estado para el dueño. Contratación y gestión comercial se mantienen fuera de la app en esta propuesta. |
| `/onboarding`, `/onboarding/pago` | Web | Alta institucional y prueba con tarjeta. Una cuenta existente puede recuperar sus accesos al volver. |
| `/admin/liga/equipos`, `/admin/liga/equipos/[teamId]` | M8 | Equipos independientes, jugadores y plantillas. |
| `/admin/liga/temporadas`, `/admin/liga/temporadas/[seasonId]`, `/admin/liga/temporadas/[seasonId]/partido/[matchId]` | M8 | Temporadas, inscripciones, calendario, estadísticas según deporte, resultados y cobros. |
| `/pagar/[chargeId]` | Web | Inscripción pública de liga. Mantener separada de los cargos privados de los hijos. |

## API después del primer hito

Propuestas relativas a `/api/mobile/v1`. Ampliar OpenAPI al iniciar cada entrega. Definir por operación campos permitidos, autorización, concurrencia y casos de error. Revisar los archivos en `src/lib` y las acciones web antes de fijar cada contrato.

| Entrega | Recursos a añadir | Regla que debe comprobar el servidor |
| --- | --- | --- |
| M3 | `/auth/register`, `/auth/password/*`, `/auth/provider/*`, `/family/invitations/accept`, `/me/deletion-requests` | Identidad, caducidad, consumo atómico y recuperación de acceso. Tokens sensibles en el cuerpo al enviarlos a la API. |
| M3 | `/family/home`, `/family/children/{id}`, `/family/charges`, `/images/{filename}`, `/notifications`, `/notifications/read` | Lista de hijos desde vínculos. Filtrar avisos por usuario y alcance autorizado. Autorizar también la foto. |
| M4 | `/staff/invitations/accept`, `/schools/{id}/coach/teams`, `/schools/{id}/coach/notices`, `/schools/{id}/teams/{teamId}/notices` | Correo del destinatario en invitación. Equipo asignado y destinatarios vinculados para avisos. |
| M4, M7a | `/schools/{id}/sessions`, `/schools/{id}/sessions/{sessionId}/attendance`, `/schools/{id}/matches`, `/schools/{id}/matches/{matchId}/callups` y `/result` | Equipo en la escuela, plantel actual, versión de lista y actor efectivo. |
| M6 | `/family/charges/{id}/checkout`, `/family/charges/{id}/status`, `/family/children/{id}/autopay` | Hijo vinculado, escuela, importe y cuenta de cobro correctos. Procesar retornos una sola vez. |
| M7a | `/schools/{id}/students`, `/schools/{id}/teams`, `/schools/{id}/tournaments`, `/matches/{id}/events` | Privilegios por acción. Para eventos usar `getMatchForScorekeeper` y revalidar tras reasignación. |
| M7b, M7c | Bajo `/schools/{id}` añadir gastos, caja, planes, becas, informes, configuración, personal e historial. | Proteger operaciones de dueño y registrar actividad. La exportación web en `src/app/admin/finanzas/export/route.ts` depende de la sesión web. Compartir su servicio con la API. |
| M8 | `/schools/{id}/league/sections/{section}` y `/schools/{id}/league/actions/{action}` | Equipos, plantillas, temporadas, partidos e inscripciones con alcance por liga. La cuota y la generación de cargos requieren rol de dueño. |
| M9 | `/me/deletion-requests` y página web `/cuenta/eliminar` | Verificar identidad, preservar la dirección de cada organización y revocar sesiones. |

## Escenario reproducible para pruebas

Crear datos sintéticos con un script local idempotente. Partir de la cuenta de prueba del README raíz o de usuarios de prueba independientes. El script debe rechazar hosts remotos. No enviar correo, WhatsApp ni cobros reales. Usar reloj controlado en pruebas para evitar que caduquen los casos.

- Escuelas A y B, una liga L, dos equipos A1 y A2, uno B1. En A, dos hermanos en A1 con convocatorias independientes al mismo partido. Una sesión con cuatro alumnos para probar los cuatro estados. Añadir otro hijo en B1 y un alumno ajeno en A2.
- Tutor T con los tres hijos y un segundo tutor del primer hijo. Tutor ajeno, cuenta nueva sin vínculos, cuenta con correo sin verificar, dueño, administrador, entrenador solo de A1 y administrador con `alsoCoach` que también es tutor. Una identidad de proveedor sin contraseña si se habilita Google.
- Partido programado a las 18:00, un partido cancelado, entrenamiento, evento, torneo, dos avisos, una cuota pendiente, una cubierta por beca y una pagada. Variantes de invitaciones vigentes, consumidas, caducadas y revocadas. Para M6 usar Stripe en modo de prueba y una escuela sin cobros en línea.

## Pruebas de salida

| Caso | Acción | Resultado exigido |
| --- | --- | --- |
| A · Sesión | Acceso con contraseña, reiniciar app, renovar, cerrar un dispositivo, restablecer desde web y probar una sesión previa. | La sesión persiste hasta revocación. Tras restablecer, las sesiones anteriores fallan. Tras salir, volver atrás no muestra datos. |
| B · Escuela | T cambia de todas a A y a B con solicitudes todavía en curso. Intentar abrir la ficha de otro alumno y su foto. | Ninguna respuesta tardía mezcla escuelas. Recurso ajeno devuelve 404. Sin fotos ni avisos de otra cuenta tras salir. |
| C · Convocatoria | Cambiar solo al primer hermano a Sí, repetir, pasar a No en web y actualizar la app. Probar `all` en escritura, escuela incorrecta y tutor ajeno. | El segundo sigue pendiente. Repetir no cambia la fecha. La web y ambos teléfonos coinciden. Rechazos sin cambios. Hora escolar estable con el teléfono en otra zona. |
| D · Invitación | Abrir desde WhatsApp con y sin sesión, con app cerrada y sin instalar. Probar dos consumidores simultáneos, vencimiento, revocación y correo distinto para personal. | Solo una cuenta consume el enlace. Un reintento de esa misma cuenta no duplica vínculos. El correo escrito sin verificar por sí solo no vincula a menores. |
| E · Entrenamiento | Guardar presente, ausente, retardo y justificado. Cortar red tras enviar. Editar en paralelo desde web. Probar equipo A2 y retirar el acceso a A1. | Sin listas parciales ni avisos repetidos por reintento. Conflicto visible. El entrenador no ve montos ni puede operar equipos ajenos. El rol administrativo independiente se conserva. |
| F · Avisos y acceso | Enviar a un alumno y después al equipo. Marcar leídos en A. Ampliar texto y recorrer con VoiceOver y TalkBack. | Solo destinatarios previstos. B conserva pendientes. Foco, contraste y etiquetas permiten completar el flujo sin depender del color. |
| G · Pago | Pago correcto, cancelación, autenticación adicional, doble toque, webhook repetido o tardío, app cerrada, cargo ya cubierto y autopago con dos tutores. | Un solo pago por cargo. Importe, cuenta y moneda coinciden. Sin comprobante falso ni sustitución accidental de la tarjeta de otro tutor. |
| H · Finanzas | Registrar, corregir y auditar un pago manual. Aplicar beca, vencimiento y renovación anual. Intentar exportación como administrador. Simular prueba vencida. | Totales iguales a web. Exportación restringida al dueño. Acceso institucional aplicado según operación y rol. |
| I · Captura en vivo | Tutor designado agrega y corrige un gol, se cambia de estadístico y se intenta finalizar dos veces. Probar personal autorizado. | Accesos actualizados por partido. Marcador, tabla, estadísticas y avisos se consolidan una sola vez. |
| J · Ligas | Comparar clasificación de futbol y basquetbol, registro de equipo y pago de inscripción. | Mismos criterios que la web. La inscripción se mantiene separada del saldo familiar. |
| K · Distribución | Instalar, actualizar desde la versión anterior, abrir enlaces, reiniciar y desactivar un módulo desde servidor en ambos sistemas. | La app sigue operando en módulos habilitados. La web continúa disponible. Guardar versión, dispositivo, ambiente y evidencia sin información personal. |

M2 exige A–C en lo implementado. M5 completa A–F y K para el piloto. En la primera versión, registrar que todavía no existe una entrega previa para la prueba de actualización y ensayarla entre dos compilaciones internas. M9 repite A–K. Cada fallo debe incluir pasos para reproducirlo y evidencia de corrección.
