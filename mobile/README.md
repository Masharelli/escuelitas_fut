# Escuelitas Fut · app móvil

Cliente Flutter para iPhone y Android. Consume `/api/mobile/v1` del servidor Next.js de este repositorio.

- [Plan](../docs/mobile/README.md)
- [Verificaciones y registro de avances](../docs/mobile/EJECUCION.md)
- [Contrato de la API](../docs/mobile/openapi.yaml)

Desde la raíz del repositorio, con PostgreSQL local activo:

```sh
npm run db:seed-mobile-qa   # cuentas y partido de prueba
npm run dev
cd mobile
flutter pub get
flutter run
```

En depuración usa `127.0.0.1:3000` en iOS y `10.0.2.2:3000` en Android. Para otro servidor agrega `--dart-define=API_BASE_URL=https://…/api/mobile/v1`. Las compilaciones `release` exigen esa variable con HTTPS.

## Pruebas de integración

Con el servidor local activo y la base sintética recién sembrada, ejecuta desde `mobile/`:

```sh
flutter devices
QA_PASSWORD=$(node -p "require('../.local/mobile-qa-scenario.json').password")
flutter test integration_test -d "$DEVICE_ID" --dart-define="QA_PASSWORD=$QA_PASSWORD"
```

El recorrido de entrenadores cubre el cambio de portal, el reintento del pase de lista después de perder la respuesta, el aviso a los tutores de un alumno y la aceptación de una invitación de personal.
