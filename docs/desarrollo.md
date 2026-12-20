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

Node.js 24 ejecuta directamente los archivos TypeScript de [`tests/`](../tests/).
Las pruebas requieren Chrome y los servicios de Docker Compose en ejecución.
Crean cuentas y sesiones en la base de datos activa.

```sh
docker compose exec backend flowtime seed
cd tests
npm ci
npm test
npm run test:clocks
```

Ambas suites ejecutan `npm run check` antes de abrir Chrome. Este comando también
permite verificar el [tipado estricto](../tests/tsconfig.json) de las pruebas y los
scripts de captura sin iniciar los servicios. Los tipos de la API se importan desde
[`frontend/src/lib/api.ts`](../frontend/src/lib/api.ts).

La suite general guarda las capturas en `artifacts/capturas/`. La prueba de relojes
verifica los cuatro estilos, el cambio de par y la detención en cero. Sus capturas
a 1100 y 400 px quedan en `artifacts/relojes/`.

| Variable opcional | Uso |
| --- | --- |
| `BASE` | URL de la aplicación. El valor predeterminado es `http://127.0.0.1:5180`. |
| `CHROME_PATH` | Ruta del ejecutable si Chrome está fuera de la ubicación habitual. |
| `DEMO=1` | Añade comprobaciones del historial original de la cuenta de ejemplo con diez sesiones. |

### Regresión visual

```sh
# Desde tests/
node capturas.ts ../artifacts/capturas revision
node proporciones.ts ../artifacts/capturas revision
node transicion.ts ../artifacts/capturas
```
