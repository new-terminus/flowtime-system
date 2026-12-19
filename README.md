# Flowtime

Temporizador **Flowtime** (dos relojes que cuentan desde cero, con pares guía de trabajo y
descanso) y **Pomodoro** (cuenta atrás por ciclos), con historial, gráfico semanal y cuentas de
usuario. La interfaz reproduce la maqueta aprobada en
[`docs/diseno/maqueta-flowtime.html`](docs/diseno/maqueta-flowtime.html).

## Arranque rápido

Requisitos: Docker con Docker Compose. No hace falta tener Go ni Node instalados: todo se
compila dentro de los contenedores.

```sh
cp .env.example .env          # y cambia POSTGRES_PASSWORD
docker compose up -d --build
```

Abre <http://127.0.0.1:5180>. Para pararlo: `docker compose down` (con `-v` se borra también
la base de datos).

### Datos de ejemplo

Para cargar el usuario de la maqueta (**nora@ejemplo.com** / **flowtime**) con su historial:

```sh
docker compose exec backend flowtime seed
```

O pon `SEED_DEMO=true` en `.env` para que se cargue al arrancar. Si el usuario ya existe, no
hace nada.

## Servicios y puertos

Todos los puertos se publican solo en `127.0.0.1` y se cambian en `.env`.

| Servicio   | Qué es                                   | Puerto local | Puerto interno |
|------------|------------------------------------------|--------------|----------------|
| `frontend` | SvelteKit (Node) y proxy de `/api`       | `5180`       | `3000`         |
| `backend`  | API JSON en Go                           | `8095`       | `8080`         |
| `db`       | PostgreSQL 18 (volumen `db-data`)        | `55433`      | `5432`         |

El navegador solo habla con el frontend. El servidor de SvelteKit reenvía `/api/*` al backend
(`frontend/src/hooks.server.ts`), así que la cookie de sesión es del mismo origen y no hacen
falta CORS, nginx ni Caddy. Los tres servicios tienen healthcheck y arrancan en orden
(`db` → `backend` → `frontend`).

## Variables (`.env`)

| Variable             | Por defecto     | Uso                                                        |
|----------------------|-----------------|------------------------------------------------------------|
| `COMPOSE_PROJECT_NAME` | `flowtime`    | Prefijo de contenedores, red y volumen                     |
| `POSTGRES_DB`        | `flowtime`      | Base de datos                                              |
| `POSTGRES_USER`      | `flowtime`      | Usuario de Postgres                                        |
| `POSTGRES_PASSWORD`  | (obligatoria)   | Contraseña de Postgres                                     |
| `DB_PORT`            | `55433`         | Puerto local de Postgres                                   |
| `BACKEND_PORT`       | `8095`          | Puerto local de la API (útil para probar con curl)         |
| `FRONTEND_PORT`      | `5180`          | Puerto local de la app                                     |
| `SESSION_DAYS`       | `30`            | Días que dura una sesión iniciada                          |
| `COOKIE_SECURE`      | `false`         | `true` si se sirve por HTTPS                               |
| `SEED_DEMO`          | `false`         | Carga los datos de ejemplo al arrancar                     |
| `SEED_TIMEZONE`      | `America/Lima`  | Zona horaria del usuario de ejemplo                        |

## Estructura

```
flowtime-system/
  docker-compose.yml      servicios db, backend y frontend
  .env.example            plantilla de variables (.env no se versiona)
  backend/                API en Go
    cmd/flowtime/         main: serve | migrate | seed
    internal/api/         rutas y manejadores HTTP
    internal/auth/        Argon2id y tokens de sesión
    internal/store/       código generado por sqlc (no editar a mano)
    queries/              consultas SQL para sqlc
    sqlc.yaml  Dockerfile
  frontend/               SvelteKit 3 + Svelte 5 (runes) + TypeScript, PWA
    src/routes/           Inicio, /flowtime, /pomodoro, /configuracion
    src/lib/state/        estado global (cuenta, ajustes, historial) y relojes
    src/lib/components/   barra lateral, ventana de acceso, menú, iconos
    src/hooks.server.ts   proxy de /api al backend
    src/service-worker/   caché de la app para abrirla sin conexión
  db/migrations/          migraciones goose (SQL)
  db/seed/                datos de ejemplo (historial de la maqueta)
  docs/diseno/            maqueta aprobada
  docs/esquema-db.md      tablas y relaciones
  tests/e2e/              prueba en navegador sin interfaz (Puppeteer)
```

## Backend

Go con `net/http` estándar, pgx v5, consultas generadas con sqlc y migraciones con goose.

- **Migraciones:** se aplican solas al arrancar (`MIGRATE_ON_START=true`). A mano:
  `docker compose exec backend flowtime migrate`.
- **Contraseñas:** Argon2id (`golang.org/x/crypto/argon2`), formato PHC.
- **Sesiones:** token aleatorio de 32 bytes en una cookie `flowtime_session` (`httpOnly`,
  `SameSite=Lax`, `Secure` opcional). En `user_sessions` solo se guarda su SHA-256. Cambiar la
  contraseña cierra las demás sesiones del usuario.
- Las peticiones con cuerpo deben ser `application/json`.
- **Regenerar sqlc** tras cambiar `backend/queries/` o las migraciones:

  ```sh
  docker run --rm -v "$PWD:/src" -w /src/backend sqlc/sqlc:1.30.0 generate
  ```

### API (`/api`)

| Método y ruta                 | Descripción                                                    |
|-------------------------------|----------------------------------------------------------------|
| `GET /health`                 | Estado del servicio y de la base                               |
| `POST /auth/signup`           | `{name, email, password, timezone?}`: crea cuenta y sesión     |
| `POST /auth/login`            | `{email, password}`                                            |
| `POST /auth/logout`           | Cierra la sesión actual                                        |
| `GET /me` · `PATCH /me`       | Ver o cambiar `{name?, email?}`                                |
| `POST /me/password`           | `{current, new}` (mínimo 6 caracteres)                         |
| `GET /settings` · `PATCH /settings` | Ajustes (cambios parciales)                             |
| `GET /pairs` · `POST /pairs`  | Pares de Flowtime; el nuevo queda seleccionado                 |
| `PATCH /pairs/{id}`           | `{work_min?, rest_min?, position?, is_selected?: true}`        |
| `DELETE /pairs/{id}`          | No permite borrar el último par (409)                          |
| `GET /sessions?limit=`        | Historial (`{items, total}`, por defecto 50, máximo 500)       |
| `GET /sessions/week`          | Trabajo por día de los últimos 7 días en la zona del usuario   |
| `POST /sessions`              | Guarda una sesión terminada                                    |
| `GET /sessions/export`        | Historial completo en CSV                                      |
| `DELETE /sessions`            | Borra el historial                                             |

Las rutas de pares devuelven siempre la lista completa. Los errores llegan como
`{"error": "mensaje en español"}`. No hay ruta para eliminar la cuenta.

Ejemplo con curl:

```sh
B=http://127.0.0.1:8095/api
curl -c c.txt -H 'Content-Type: application/json' \
  -d '{"name":"Ana","email":"ana@ejemplo.com","password":"secreto1"}' $B/auth/signup
curl -b c.txt $B/sessions/week
```

## Frontend

- Los relojes se calculan en el cliente a partir de marcas de tiempo, no sumando ticks. El
  estado en curso se guarda en `localStorage`, sobrevive a una recarga y, al terminar, la sesión
  se envía con `POST /sessions`. Si el Pomodoro llega a cero con la pestaña cerrada, las fases se
  recalculan al volver.
- Sin sesión iniciada la app funciona igual: ajustes y pares se guardan en el navegador y las
  sesiones terminadas quedan pendientes; al entrar o crear la cuenta se suben solas.
- La zona horaria del usuario se actualiza sola con la del navegador; el gráfico semanal usa esa
  zona.
- PWA: `static/manifest.webmanifest`, iconos y service worker (no guarda en caché `/api`).

Desarrollo sin Docker (necesita Node 24 y el backend en marcha en el puerto 8095):

```sh
cd frontend && npm install && npm run dev
```

## Pruebas

- Backend: `go vet` y `go test` se ejecutan al construir la imagen.
- Frontend: `npm run check` (svelte-check) se ejecuta al construir la imagen.
- Punta a punta en navegador (necesita Chrome instalado y la app en marcha; usa
  `--remote-debugging-pipe`, así que no abre puertos de depuración):

  ```sh
  docker compose exec backend flowtime seed   # opcional, para las capturas con datos de ejemplo
  cd tests/e2e && npm install && DEMO=1 npm test
  ```

  Recorre registro, Flowtime, Pomodoro, historial, gráfico, edición de cuenta y cierre de
  sesión a 1100 px y a 400 px, y deja las capturas en `artifacts/capturas/`.

## Limitaciones conocidas

- El selector de idioma guarda la preferencia, pero la interfaz solo está en español.
- "Inicio de semana" se guarda, pero el gráfico muestra siempre los últimos 7 días, como la
  maqueta.
- No incluye despliegue, proxy inverso, Spotify ni alarmas sonoras.
