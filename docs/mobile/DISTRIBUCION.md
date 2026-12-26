# Preparación de distribución móvil

## Configuración del entorno de pruebas

- Configura `APP_URL` con el origen HTTPS del entorno y `SUPPORT_EMAIL` con una dirección atendida. Para las fichas de tienda usa `/privacidad`, `/soporte` y `/cuenta/eliminar` del mismo sitio.
- Aplica primero las migraciones del backend y comprueba con la versión móvil anterior que inicio de sesión, agenda y convocatorias siguen funcionando.
- Usa cuentas de la academia y liga sintéticas del escenario de QA para las pruebas locales. Prepara cuentas de revisión en el entorno HTTPS con datos ficticios y credenciales en el canal privado de cada tienda.
- Para posponer cobros móviles, configura `MOBILE_DISABLED_MODULES='{"*":["family-payments"]}'`. Puedes desactivar también `admin`, `coach` y `league` por ID de organización. El siguiente inicio o recarga de la cuenta refleja el cambio. El servidor restringe las operaciones nuevas aun con una versión del cliente que conserve el menú. La consulta de un cobro en curso y la baja de autopago siguen disponibles.
- Conserva una copia de la compilación previa y registra versión, organización y dispositivo en cada prueba. Si deshabilitas un módulo, verifica el acceso a los demás antes de reactivarlo.

## HTTPS temporal y preparación de una base de QA

La prueba HTTPS usa una copia de trabajo y PostgreSQL local aislado detrás de un [túnel temporal](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). La URL cambia al reiniciar el túnel. La base contiene cuentas y escuelas sintéticas y el entorno restringe altas públicas, recuperación de contraseña, crons y webhooks. La configuración del servidor y las cuentas de QA quedan en `.local/`.

Para un entorno permanente, conecta un proyecto Supabase de QA con un proyecto Vercel dedicado a Escuelitas Fut QA. Usa credenciales de base, autenticación y almacenamiento propias de QA. Mantén el acceso de la app a las rutas de la API y comprueba que el dominio de QA funciona sin una sesión de Vercel. [Protección de despliegues en Vercel](https://vercel.com/docs/deployment-protection)

- Crea una base vacía en `us-east-1` y aplica las migraciones versionadas con `DIRECT_URL` directa o con el pooler en modo sesión. En Vercel configura `DATABASE_URL` con TLS y el pooler en modo transacción. [Conexiones de Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)
- Siembra datos desde un PostgreSQL local recién migrado que contenga solo el escenario sintético. El script `db:seed-mobile-qa` limita la escritura a localhost. Para la carga inicial exporta únicamente los datos de `public` de esa base local e impórtalos en la base de QA recién migrada con una conexión directa o en modo sesión.
- Configura `APP_URL` y `AUTH_URL` con el dominio estable de QA, genera un `AUTH_SECRET` propio y conserva el apagado de cobros móviles. Usa un bucket privado `images` en Supabase si se van a probar imágenes y conserva deshabilitados correo y crons hasta que exista un entorno de prueba para ellos.

La organización `Trentz` tiene plan Free y dos proyectos activos. Un proyecto Micro de QA en una organización Pro separada empieza en aproximadamente USD 25 al mes. Mantener tres proyectos Micro en la misma organización después de pasarla a Pro suma aproximadamente USD 45 al mes, antes de cargos adicionales. [Límite de proyectos Free](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Costo de proyectos Micro](https://supabase.com/docs/guides/platform/billing-faq) · [Separar organizaciones por plan](https://supabase.com/kb/troubleshooting/keeping-free-projects-after-pro-upgrade-Kf9Xm2)

## Datos para las fichas

| Información | Uso y destino |
| --- | --- |
| Nombre, correo, acceso y sesiones | Identidad de la cuenta y permisos en el backend. `flutter_secure_storage` guarda la sesión en almacenamiento seguro del dispositivo. |
| Datos escolares, fotos, avisos y agenda | Gestión por la institución y visualización según rol o vínculo familiar. `image_picker` permite al personal elegir fotos. El almacenamiento privado depende de la configuración del entorno. |
| Cuotas, historial y reportes | Operación escolar. `path_provider` habilita temporales de exportación y `share_plus` abre la hoja de compartir. El usuario elige el destino. |
| Enlaces de privacidad, soporte e invitaciones | `url_launcher` abre los enlaces en la aplicación del sistema. |
| Recuperación de acceso | El backend usa el proveedor de correo configurado para entregar enlaces de recuperación. |

La baja confirma la contraseña o un acceso reciente con Google en la web. La cuenta y sus sesiones se eliminan. Las fichas de alumnos y los registros institucionales de operación y pagos se conservan. Si la persona es la única dueña, primero debe transferir la dirección a un administrador vigente desde la web. Antes de publicar, revisar el aviso con el responsable de datos, confirmar plazos de conservación y completar los cuestionarios de datos, menores y clasificación por edad en cada consola. [Privacidad en App Store](https://developer.apple.com/app-store/app-privacy-details/) · [Baja de cuenta en App Store](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion) · [Baja de cuenta en Google Play](https://support.google.com/googleplay/android-developer/answer/13327111)

## Android

El identificador configurado es `mx.escuelitasfut.escuelitas_fut` y el objetivo es API 36. Coloca `storeFile`, `storePassword`, `keyAlias` y `keyPassword` en `mobile/android/key.properties` o indica la ruta del archivo con `MOBILE_SIGNING_PROPERTIES`. Una ruta relativa de `storeFile` se interpreta desde el directorio de ese archivo. Usa la clave de subida asignada al proyecto de Play para el AAB de distribución. [Guía de Flutter](https://docs.flutter.dev/deployment/android) · [API objetivo de Google Play](https://support.google.com/googleplay/android-developer/answer/11926878)

```sh
cd mobile
flutter build appbundle --release --dart-define="API_BASE_URL=$API_BASE_URL"
jarsigner -verify -certs build/app/outputs/bundle/release/app-release.aab
```

Comprueba instalación y actualización desde la pista interna de Play en un teléfono, reinicia la app, prueba el cierre de sesión y conserva capturas en español con cuentas ficticias. Usa como recorridos de captura el inicio familiar, la agenda y la administración de equipos o ligas.

## iOS

El identificador configurado es `mx.escuelitasfut.escuelitasFut` y la versión mínima es iOS 13 en el proyecto. Configura equipo y firma en Xcode, revisa los manifiestos de privacidad de los SDK incluidos en el archivo y genera el IPA con la URL HTTPS de pruebas. Valida el archivo firmado desde TestFlight en un iPhone. [Guía de Flutter](https://docs.flutter.dev/deployment/ios) · [Requisitos de Apple](https://developer.apple.com/support/upcoming-requirements/)

```sh
cd mobile
flutter build ipa --release --dart-define="API_BASE_URL=$API_BASE_URL"
```
