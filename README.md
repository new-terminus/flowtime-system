# Flowtime

Temporizador **Flowtime** (dos relojes que cuentan desde cero, con pares guía de trabajo y
descanso) y **Pomodoro** (cuenta atrás por ciclos), con historial, gráfico semanal y cuentas de
usuario, en español e inglés. La interfaz reproduce la maqueta aprobada en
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
hace nada. El historial de ejemplo cubre los últimos 10 días, así que la semana actual del
gráfico se ve con datos tanto si empieza en lunes como en domingo.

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
| `GET /settings` · `PATCH /settings` | Ajustes (cambios parciales); `lang` solo `es` o `en`    |
| `GET /pairs` · `POST /pairs`  | Pares de Flowtime; el nuevo queda seleccionado                 |
| `PATCH /pairs/{id}`           | `{work_min?, rest_min?, position?, is_selected?: true}`        |
| `DELETE /pairs/{id}`          | No permite borrar el último par (409)                          |
| `GET /sessions?limit=`        | Historial (`{items, total}`, por defecto 50, máximo 500)       |
| `GET /sessions/week`          | Semana actual según `week_start`, en la zona del usuario       |
| `POST /sessions`              | Guarda una sesión terminada                                    |
| `GET /sessions/export?lang=`  | Historial completo en CSV (`es` o `en`; por defecto, el de los ajustes) |
| `DELETE /sessions`            | Borra el historial                                             |

Las rutas de pares devuelven siempre la lista completa. No hay ruta para eliminar la cuenta.

Los errores llegan como `{"code": "email_taken", "error": "Ya hay una cuenta con ese correo"}`.
`code` es estable y es lo que la interfaz traduce (`frontend/src/lib/i18n.svelte.ts`, sección
`errors`); `error` es un texto en español para quien use la API a mano. Algunos códigos:
`invalid_email`, `password_too_short`, `email_taken`, `invalid_credentials`, `wrong_password`,
`session_expired`, `invalid_lang`, `last_pair`, `invalid_json`, `internal`.

`GET /sessions/week` calcula la semana que contiene hoy en `settings.timezone`, empezando en
lunes o en domingo según `settings.week_start`, y devuelve siempre los 7 días en orden:

```json
{"timezone": "America/Lima", "week_start": "mon", "total_seconds": 1500,
 "days": [{"date": "2026-12-14", "work_seconds": 0, "future": false, "today": false},
          {"date": "2026-12-19", "work_seconds": 1500, "future": false, "today": true},
          {"date": "2026-12-20", "work_seconds": 0, "future": true, "today": false}]}
```

(en el ejemplo se omiten días intermedios).

Ejemplo con curl:

```sh
B=http://127.0.0.1:8095/api
curl -c c.txt -H 'Content-Type: application/json' \
  -d '{"name":"Ana","email":"ana@ejemplo.com","password":"secreto1"}' $B/auth/signup
curl -b c.txt $B/sessions/week
curl -b c.txt -X PATCH -H 'Content-Type: application/json' -d '{"lang":"pt"}' $B/settings   # 400 invalid_lang
curl -b c.txt -X PATCH -H 'Content-Type: application/json' -d '{"week_start":"sun"}' $B/settings
curl -b c.txt "$B/sessions/export?lang=en"
```

## Frontend

- **Tamaño en pantallas grandes:** la app ocupa toda la ventana y todas las medidas de
  `src/app.css` van en `rem`, con 1rem = 1px de la maqueta × 10. El tamaño de fuente raíz crece
  con el ancho: escala 1 hasta 1100 px, 1.15 a 1440 px y 1.3 desde 1920 px, así que a 1100 y a
  400 px todo mide como en la maqueta. El gráfico, los relojes y el anillo de Pomodoro crecen
  algo más (variable `--x`) y el contenido no pasa de unos 1430 px de ancho y se centra.
- **Tipografía:** Geist (variable), autoalojada con `@fontsource-variable/geist` y precargada;
  no usa ninguna CDN, así que funciona sin conexión como PWA. Relojes y duraciones con cifras
  tabulares (`tabular-nums`); los relojes grandes, en Geist 300 con espaciado ajustado, igual en
  Flowtime y Pomodoro. Una sola escala en variables de `app.css`: `--fs-title` (título de
  pantalla), `--fs-section` (título de sección, en versalitas), `--fs-body`, `--fs-small` y
  `--fs-num` (cifra grande), con sus pesos `--fw-*`.
- **Retícula y componentes comunes:** las cuatro pantallas tienen la misma cabecera (título a la
  izquierda, acciones por icono a la derecha) y el contenido alineado arriba. Inicio, Flowtime y
  Pomodoro usan columna principal + columna lateral del mismo ancho (`--side`) y separación
  (`--gap`); Configuración ocupa la columna principal de esa retícula. Todas las secciones son
  la misma tarjeta (radio, borde, fondo, relleno y brillo violeta si está activa) con el título
  en versalitas dentro. Los dos relojes comparten cabecera, grosor de anillo (`--ring`), cifra y
  botones. Espaciado con una sola escala (`--s-1` … `--s-8`: 4/8/12/16/24/32 px de la maqueta).
- **Transiciones:** al cambiar de vista solo se anima el contenido (fundido y 8 px de
  desplazamiento, unos 220 ms) con View Transitions desde `onNavigate`; sin soporte, una
  animación CSS equivalente. La barra lateral no se mueve y su indicador de sección activa se
  desliza entre elementos. Con `prefers-reduced-motion: reduce` el cambio es inmediato. Los
  relojes no se reinician: su estado es global y sale de marcas de tiempo.
- Los relojes se calculan en el cliente a partir de marcas de tiempo, no sumando ticks. El
  estado en curso se guarda en `localStorage`, sobrevive a una recarga y, al terminar, la sesión
  se envía con `POST /sessions`. Si el Pomodoro llega a cero con la pestaña cerrada, las fases se
  recalculan al volver.
- Sin sesión iniciada la app funciona igual: ajustes y pares se guardan en el navegador y las
  sesiones terminadas quedan pendientes; al entrar o crear la cuenta se suben solas.
- La zona horaria del usuario se actualiza sola con la del navegador; el gráfico semanal usa esa
  zona.
- **Idiomas:** español e inglés, con una i18n propia y sin librerías
  (`src/lib/i18n.svelte.ts`): un diccionario por idioma con las mismas claves (TypeScript
  comprueba que el inglés no se deja ninguna) y una rune con el idioma actual, que sale de los
  ajustes. El cambio es inmediato, sin recargar, y actualiza `<html lang>`. Sin sesión se usa el
  idioma del navegador si es inglés y, si no, español (o el que se haya elegido en ese
  navegador); con sesión, el guardado en la cuenta. Los nombres Flowtime y Pomodoro no se
  traducen.
- **Gráfico de Inicio:** muestra la semana actual según "Inicio de semana" (L M X J V S D o
  D L M X J V S; en inglés M T W T F S S o S M T W T F S) y el total de esa semana. Los días que
  aún no han llegado se ven más tenues, sin la línea mínima y sin lectura al pasar por encima.
  Al volver a Inicio se pide la semana de nuevo, así que un cambio de inicio de semana se ve sin
  recargar.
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
  sesión a 1100 px y a 400 px, y deja las capturas en `artifacts/capturas/`. También cambia el
  idioma a English y comprueba que no quede texto en español (ni en etiquetas accesibles) en
  ninguna pantalla, menú ni ventana; vuelve a Español; y cambia el inicio de semana para
  comprobar el orden de los días, los días futuros y el total frente a la API (capturas
  `30-…` a `43-…`). Por último recorre las cuatro pantallas, la ventana Entrar y el menú Mi
  cuenta a 1366×768, 1920×1080, 2560×1440, 1100×760 y 400×820, sin y con una sesión en curso,
  y comprueba que no haya desbordes horizontales, que la app ocupe el alto de la ventana con
  Mi cuenta abajo y que los anillos sean redondos (capturas `50-…` a `53-…`).
  Al final comprueba que la fuente Geist se ha cargado (`document.fonts.check`), que el
  indicador de la barra lateral se desplaza, que un reloj en marcha sigue contando tras ir a
  otra vista y volver, y que con "reducir movimiento" no se usa View Transition.
- Capturas de diseño: `node capturas.mjs ../../artifacts/capturas <etiqueta>` deja las cuatro
  pantallas a 1920×1080, 1366×768 y 400×820 con la cuenta de ejemplo y sesiones en curso
  (`60-<etiqueta>-…`), y `node transicion.mjs ../../artifacts/capturas` una tira del cambio de
  vista a cámara lenta (`60-transicion-tira.png`).
- Backend: `internal/api/week_test.go` prueba la semana con hoy en domingo, lunes y sábado para
  los dos inicios de semana, y el cambio de día según la zona horaria.

## Limitaciones conocidas

- Solo hay español e inglés. El manifiesto de la PWA y la descripción de `app.html` siguen en
  español (no dependen del usuario).
- Las fechas del CSV van en ISO 8601 con la zona del usuario en los dos idiomas.
- No incluye despliegue, proxy inverso, Spotify ni alarmas sonoras.
