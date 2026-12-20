# Desarrollo

[Entorno local](../README.md#inicio-rápido) · [Variables de entorno](../.env.example) · [Maqueta](diseno/maqueta-flowtime.html)

La compilación de las imágenes ejecuta `go vet`, `go test` y `npm run check`.

## Migraciones y sqlc

Cada cambio de esquema requiere una [migración de goose](../db/migrations/) nueva.
Tras modificar el esquema o las [consultas SQL](../backend/queries/), se regenera
`backend/internal/store/` desde la raíz del repositorio.

```sh
docker run --rm -v "${PWD}:/src" -w /src/backend sqlc/sqlc:1.30.0 generate
```

## Pruebas de Go

```sh
docker run --rm -v "${PWD}/backend:/src" -w /src golang:1.26.7-alpine3.23 sh -c "go vet ./... && go test ./..."
```

## Pruebas de extremo a extremo

Las pruebas requieren Node.js 24, Chrome y los servicios de Docker Compose en ejecución.
Crean cuentas y sesiones en la base de datos activa.

```sh
docker compose exec backend flowtime seed
cd tests/e2e
npm ci
npm test
```

Capturas a 1100 y 400 px en `artifacts/capturas/`.

| Variable opcional | Uso |
| --- | --- |
| `BASE` | URL de la aplicación. El valor predeterminado es `http://127.0.0.1:5180`. |
| `CHROME_PATH` | Ruta del ejecutable si Chrome está fuera de la ubicación habitual. |
| `DEMO=1` | Añade comprobaciones del historial original de la cuenta de ejemplo con diez sesiones. |

### Regresión visual

```sh
# Desde tests/e2e/
node capturas.mjs ../../artifacts/capturas revision
node proporciones.mjs ../../artifacts/capturas revision
node transicion.mjs ../../artifacts/capturas
```
