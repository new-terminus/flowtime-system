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

Abre <http://127.0.0.1:5180>: sin sesión se ve la presentación, con Entrar y Crear cuenta. Para pararlo: `docker compose down` (con `-v` se borra también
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
    src/routes/(public)/  presentación (/), /entrar y /registro
    src/routes/(app)/     /inicio, /flowtime, /pomodoro, /configuracion (requieren sesión)
    src/lib/state/        estado global (cuenta, ajustes, historial) y relojes
    src/lib/components/   barra lateral, menú Mi cuenta, avisos, iconos
    src/lib/components/pub/  cabecera, idioma, formulario de acceso y vistas de muestra
    src/lib/routes.ts     rutas, "Pantalla al abrir" y validación de `next`
    src/hooks.server.ts   proxy de /api y redirecciones según haya sesión
    src/service-worker/   caché de la app para abrirla sin conexión
  db/migrations/          migraciones goose (SQL)
  db/seed/                datos de ejemplo (historial de la maqueta)
  docs/diseno/            maqueta aprobada
  docs/esquema-db.md      tablas y relaciones
  tests/e2e/              prueba en navegador sin interfaz (Puppeteer); proporciones.mjs
                          captura presentación, acceso y app a 1920/1440/1280/390 px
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
| `POST /auth/signup`           | `{name, email, password, timezone?, lang?}`: crea cuenta y sesión (`lang`, `es` o `en`, es el idioma elegido en la presentación; por defecto `es`) |
| `POST /auth/login`            | `{email, password}`                                            |
| `POST /auth/logout`           | Cierra la sesión actual                                        |
| `GET /me` · `PATCH /me`       | Ver o cambiar `{name?, email?}`                                |
| `POST /me/password`           | `{current, new}` (mínimo 6 caracteres)                         |
| `GET /settings` · `PATCH /settings` | Ajustes (cambios parciales); `lang` solo `es` o `en`; notificaciones: `notify_system`, `notify_sound`, `sound_volume` (0–100), `notify_pomo`, `notify_flow`, `break_reminder_min` (0, 25, 50 o 90); sonido: `sound_tone` (`bell`, `soft`, `digital`, `wood`, `glass`, `gong`, `bubble`, `harp`, `marimba`, `pulse`, `breeze` o `zen`) y `sound_repeat` (1–3) |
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
`session_expired`, `invalid_lang`, `last_pair`, `invalid_json`, `internal`,
`sound_volume_range`, `invalid_break_reminder`, `invalid_sound_tone`, `sound_repeat_range`.

`PATCH /settings` lee, valida y escribe en una transacción con la fila bloqueada
(`SELECT … FOR UPDATE`): dos cambios parciales que lleguen a la vez no se pisan.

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
curl -b c.txt -X PATCH -H 'Content-Type: application/json' -d '{"break_reminder_min":30}' $B/settings  # 400 invalid_break_reminder
curl -b c.txt -X PATCH -H 'Content-Type: application/json' -d '{"notify_sound":false,"break_reminder_min":50}' $B/settings
curl -b c.txt -X PATCH -H 'Content-Type: application/json' -d '{"sound_tone":"marimba","sound_repeat":2}' $B/settings
curl -b c.txt -X PATCH -H 'Content-Type: application/json' -d '{"sound_tone":"trompeta"}' $B/settings  # 400 invalid_sound_tone
curl -b c.txt "$B/sessions/export?lang=en"
```

## Frontend

- **Tamaño en pantallas grandes:** la interfaz se agranda, la letra no. En `src/app.css` las
  medidas del diseño (columnas, tarjetas, rellenos, separaciones, gráfico, anillos, botones e
  iconos) van en `rem`, con 1rem = 1px de la maqueta × 10, y el tamaño de fuente raíz crece con
  el ancho: escala 1 hasta 1100 px, 1.15 a 1440 px y 1.3 desde 1920 px. El texto va en `px`
  fijos (la escala 1 de la maqueta) en todos los anchos; nunca se usa `rem` para `font-size`.
  La excepción son las cifras de los relojes de Flowtime y Pomodoro, en `cqi` del propio anillo,
  para que sigan proporcionales a él. El gráfico, los relojes y el anillo de Pomodoro crecen
  algo más (variable `--x`) y el contenido no pasa de unos 1430 px de ancho y se centra.
- **Tipografía:** Geist (variable), autoalojada con `@fontsource-variable/geist` y precargada;
  no usa ninguna CDN, así que funciona sin conexión como PWA. Relojes y duraciones con cifras
  tabulares (`tabular-nums`); los relojes grandes, en Geist 300 con espaciado ajustado, igual en
  Flowtime y Pomodoro. Una sola escala en `px` en variables de `app.css`: `--fs-title` (22,
  título de pantalla), `--fs-section` (11, título de sección, en versalitas), `--fs-body` (13),
  `--fs-small` (11.5), `--fs-brand` (18) y `--fs-num` (28, cifra grande), con sus pesos `--fw-*`.
- **Retícula y componentes comunes:** las cuatro pantallas tienen la misma cabecera (título a la
  izquierda, acciones por icono a la derecha) y el contenido alineado arriba. Inicio, Flowtime y
  Pomodoro usan columna principal + columna lateral del mismo ancho (`--side`) y separación
  (`--gap`); Configuración ocupa la columna principal de esa retícula. Con la retícula a dos
  columnas, Inicio ocupa el alto de la ventana (el gráfico crece hasta un tope y el historial
  queda debajo) y la columna lateral de Flowtime y Pomodoro llega hasta el final de los relojes. Solo hace scroll el
  documento: la barra lateral ocupa siempre el alto de la ventana (`100dvh`, con `100vh` de
  respaldo) y se queda fija (`position: sticky`) con Mi cuenta abajo; por eso `.app` recorta
  con `overflow: clip` y no con `hidden`, que la convertiría en contenedor de scroll y anularía
  el sticky. Todas las secciones son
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
- **La app requiere cuenta.** No hay modo invitado: ajustes, pares e historial viven en la
  cuenta. Solo las sesiones terminadas que no se pudieron enviar (sin conexión) esperan en
  `localStorage` y se suben solas al volver.
- **Estado local por cuenta** (`src/lib/state/local.ts`): relojes en curso, sesiones
  pendientes, avisos ya dados y pantalla al abrir van asociados al id del usuario
  (`flowtime.owner`). El servidor escribe ese id en `<meta name="flowtime-user">` al servir una
  vista de la app, así que lo que sea de otra cuenta se descarta antes de restaurar los relojes
  (también al entrar o registrarse). Al cerrar sesión se terminan y guardan los relojes en
  curso, se suben las pendientes a esa cuenta y se borra todo ese estado; el idioma elegido sin
  sesión (`flowtime.lang`) se conserva.
- **Rutas y sesión:** la sesión se comprueba en el servidor (`hooks.server.ts`, con
  `GET /api/settings` y la cookie del navegador) antes de enviar la página, así que no parpadea
  la vista equivocada:
  - sin sesión, `/` es la presentación y `/inicio`, `/flowtime`, `/pomodoro` y `/configuracion`
    redirigen (302) a `/entrar?next=<ruta>`;
  - con sesión, `/` lleva a la "Pantalla al abrir" y `/entrar` y `/registro` redirigen a `next`
    o a esa pantalla.
  `next` solo admite rutas internas de la app (`safeNext` en `src/lib/routes.ts`): un `next`
  externo (`https://…`, `//…`, con barra invertida) o a una página pública se ignora. Si la
  sesión caduca con la app abierta, se vuelve a Entrar con la vista actual como `next`. Cerrar
  sesión la borra en el servidor y lleva a `/`.
- **Presentación** (`src/routes/(public)/+page.svelte`): cabecera con logo, idioma, Entrar y
  Crear cuenta; hero con una vista del sistema (ventana de la app con los dos relojes de
  Flowtime, el gráfico semanal y el anillo de Pomodoro) hecha con las clases reales y datos de
  muestra fijos (`components/pub/sample.ts`), sin capturas; secciones de Flowtime, Pomodoro,
  Inicio (con el inicio de semana conmutable) y Notificaciones, una fila de detalles, CTA
  final y pie. Hero a 5/7 con el titular y la vista en el mismo eje; la vista guarda la
  proporción de la app a ese tamaño (barra compacta, tarjetas casi cuadradas). Las cuatro
  secciones comparten rejilla interna: texto arriba (títulos a la misma altura en cada fila) y
  mini vista centrada. Entradas suaves al aparecer (`reveal.ts`, IntersectionObserver), anuladas con
  `prefers-reduced-motion`.
- **Entrar y Crear cuenta** son páginas propias (`components/pub/AuthPage.svelte`): labels
  reales, `autocomplete` (`email`, `current-password`, `new-password`, `name`), mostrar u
  ocultar la contraseña, el mínimo de 6 caracteres visible, validación en el cliente y errores
  de la API traducidos por su código, estado de carga en el botón y enlace cruzado que conserva
  `next`. En escritorio llevan al lado una vista de muestra, con su leyenda dentro y la misma altura que
  el formulario (mismo eje vertical); en móvil, solo el formulario.
- **Barra lateral:** Inicio, Flowtime y Pomodoro arriba; Configuración abajo, justo encima de
  Mi cuenta. Mi cuenta abre un menú con el nombre y el correo y una sola acción, Cerrar sesión.
  Cada grupo tiene su indicador: dentro del de arriba se desliza; al pasar de un grupo a otro se
  funde. En la barra compacta (móvil) el orden es el mismo.
- La zona horaria del usuario se actualiza sola con la del navegador; el gráfico semanal usa esa
  zona.
- **Idiomas:** español e inglés, con una i18n propia y sin librerías
  (`src/lib/i18n.svelte.ts`): un diccionario por idioma con las mismas claves (TypeScript
  comprueba que el inglés no se deja ninguna) y una rune con el idioma actual, que sale de los
  ajustes. El cambio es inmediato, sin recargar, y actualiza `<html lang>`. Sin sesión
  (presentación, Entrar, Crear cuenta) se usa el elegido con el selector es/en, guardado en
  `localStorage` (`flowtime.lang`) o, si no, el del navegador: español si `navigator.language`
  empieza por "es" e inglés en el resto de casos. Al crear la cuenta ese idioma se guarda en sus
  ajustes; con sesión manda el de la cuenta. Los nombres Flowtime y Pomodoro no se
  traducen.
- **Gráfico de Inicio:** muestra la semana actual según "Inicio de semana" (L M X J V S D o
  D L M X J V S; en inglés M T W T F S S o S M T W T F S) y el total de esa semana. Los días que
  aún no han llegado se ven más tenues, sin la línea mínima y sin lectura al pasar por encima.
  Al volver a Inicio se pide la semana de nuevo, así que un cambio de inicio de semana se ve sin
  recargar.
- **Notificaciones** (`src/lib/notify.svelte.ts`, `src/lib/state/toasts.svelte.ts`):
  - Eventos: en Pomodoro, fin del foco (empieza el descanso), fin del descanso y ciclo
    completado; en Flowtime, el descanso llega al del par seleccionado (el anillo de descanso
    se completa) y, si se activa, un recordatorio de pausa tras 25, 50 o 90 min de trabajo
    continuo. Los relojes emiten el evento (`onTimerEvent` en `timers.svelte.ts`) con el
    instante en que ocurrió y una clave; las claves ya avisadas se guardan en `localStorage`
    (`flowtime.alerts`), así que un aviso no se repite al recargar, al volver a la pestaña ni
    en otra pestaña. Si se acumulan varias fases con la pestaña cerrada, solo se avisa de la
    última, y un evento de hace más de 5 min ya no suena ni sale del sistema.
  - A tiempo en segundo plano: además del intervalo de 250 ms, un `setTimeout` suelto se
    programa para el próximo aviso (`nextDue`) y se comprueba el fin de fase al volver a la
    pestaña (`visibilitychange`). Todo sale de `Date.now()`.
  - En la app: una sola pila de avisos abajo, centrada sobre el contenido, con icono, texto
    corto, acciones opcionales ("Iniciar descanso", "Omitir", "Volver al trabajo") y cierre
    automático; sin duplicados (misma clave, se sustituye) y como mucho 3. El fin de fase va en
    una región `aria-live="assertive"` y el resto en `polite`. Los textos siguen el idioma
    aunque el aviso ya esté en pantalla. Sesión guardada, errores de red o de guardado y
    cambios de ajustes usan la misma pila.
  - Del sistema: Notification API solo con la pestaña oculta. El permiso se pide al activar la
    opción en Configuración, nunca al cargar; se muestra si está permitido, bloqueado (con cómo
    habilitarlo) o no soportado. Con el service worker activo se usa
    `registration.showNotification` y, al hacer clic, el service worker enfoca la pestaña y le
    pide abrir el módulo (Pomodoro o Flowtime). No hay push ni servidor: son locales.
  - Sonido: un solo tono para todos los avisos, elegido entre 12 (Campana, por defecto; Suave,
    Digital, Madera, Cristal, Gong, Burbuja, Arpa, Marimba, Pulso, Brisa y Zen), todos de menos
    de 2 s y sintetizados con Web Audio (osciladores con envolvente, sin archivos ni
    librerías), y repetido 1, 2 o 3 veces. El contexto de audio se activa con la primera
    interacción (el navegador no deja sonar antes). Cada vez que suena, la app emite en
    `window` el evento `flowtime:sound` (`{tone, times, volume}`), que usan las pruebas.
  - Configuración › Notificaciones: sistema (desactivado por defecto), sonido, avisos de
    Pomodoro, aviso de descanso de Flowtime y recordatorio de pausa (desactivado, 25, 50 o
    90 min). Con Sonido activado aparecen debajo, con sangría, el tono (al elegirlo se escucha
    una vez; Probar lo toca con las repeticiones y el volumen elegidos), las repeticiones y el
    volumen; con Sonido apagado se ocultan. Se guardan en `settings` (o en el navegador sin
    sesión). Los cambios seguidos se envían en orden y solo se aplica la respuesta del último.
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

  Recorre la presentación, el registro en su página, Flowtime, Pomodoro, historial, gráfico,
  edición de cuenta, el menú Mi cuenta (solo Cerrar sesión, sin diálogo) y el cierre de sesión
  (vuelve a `/`) a 1100 px y a 400 px, y deja las capturas en `artifacts/capturas/`. También cambia el
  idioma a English y comprueba que no quede texto en español (ni en etiquetas accesibles) en
  ninguna pantalla, menú ni página de acceso; vuelve a Español; y cambia el inicio de semana para
  comprobar el orden de los días, los días futuros y el total frente a la API (capturas
  `30-…` a `43-…`). Por último recorre las cuatro pantallas, la página Entrar y el menú Mi
  cuenta a 1366×768, 1920×1080, 2560×1440, 1100×760 y 400×820, sin y con una sesión en curso,
  y comprueba que no haya desbordes horizontales, que la app ocupe el alto de la ventana con
  Mi cuenta abajo y que los anillos sean redondos (capturas `50-…` a `53-…`).
  La sección de la presentación y el acceso (capturas `90-…`) comprueba que sin sesión `/` es
  la presentación y las rutas de la app redirigen (302) a `/entrar?next=…`; el cambio de idioma
  en la presentación y en Entrar (y que persiste); labels, `autocomplete`, validación y errores
  traducidos (`email_taken`, `invalid_credentials`, contraseña corta); el registro en inglés,
  que respeta `next` y guarda `lang: en`; el login con la demo respetando `next`; que con sesión
  `/`, `/entrar` y `/registro` redirigen; que un `next` externo se ignora; que Configuración
  queda justo encima de Mi cuenta (orden en el DOM y posición, también a 400 px) y el indicador
  entre grupos; que al cerrar sesión no queda estado local y una cuenta B no ve relojes,
  pendientes ni historial de A (tampoco si quedó estado de A en el navegador), y que A conserva
  sus sesiones al volver; y deja la presentación a 1920, 1440 y 390 px, `/entrar` y `/registro` a 1440 y
  390 px, el menú Mi cuenta y Configuración seleccionada.
  Al final comprueba que la fuente Geist se ha cargado (`document.fonts.check`), que el
  indicador de la barra lateral se desplaza, que un reloj en marcha sigue contando tras ir a
  otra vista y volver, y que con "reducir movimiento" no se usa View Transition.
  Después comprueba que el tamaño de letra (cuerpo, títulos, navegación) es el mismo a 1280 y a
  1920 px mientras la columna lateral y las casillas crecen, y que la cifra del reloj sigue
  proporcional a su anillo; la sección Notificaciones (valores por defecto, que el permiso no se
  pide al cargar sino al activar la opción, persistencia tras recargar y en la API, cambio a
  inglés al instante); la pila de avisos (sin duplicados, máximo 3); el aviso de fin de foco de
  Pomodoro y los de Flowtime con duraciones cortas (el estado del reloj se prepara en
  `localStorage`), con `aria-live="assertive"`, sus acciones, la notificación del sistema con la
  pestaña oculta y que no se repite al recargar. `Notification`, `showNotification` y
  `document.visibilityState` se simulan en la página (capturas `70-…`).
  Por último, en Configuración con scroll hasta el final a 1440×800, 1920×1080 y 400×820,
  comprueba que la barra lateral cubre de 0 al alto de la ventana, que Mi cuenta sigue visible
  abajo y que solo hay una barra de scroll; y las opciones de sonido: selector único con los 12
  tonos y Campana por defecto, Probar, repeticiones, persistencia tras recargar y en la API
  (también con cambios seguidos), validación, que se ocultan con Sonido apagado, las cadenas en
  inglés y que en un fin de foco y un aviso de Flowtime reales suena el tono elegido con sus
  repeticiones, y nada sin una interacción previa. `AudioContext` se simula (capturas `80-…`).
- Capturas de diseño: `node capturas.mjs ../../artifacts/capturas <etiqueta>` deja las cuatro
  pantallas a 1920×1080, 1366×768 y 400×820 con la cuenta de ejemplo y sesiones en curso
  (`60-<etiqueta>-…`; `PREFIJO=70 TAMANOS=1920x1080,1440x900,1280x800,390x844` cambia el prefijo
  y los tamaños), y `node transicion.mjs ../../artifacts/capturas` una tira del cambio de
  vista a cámara lenta (`60-transicion-tira.png`).
- Backend: `internal/api/week_test.go` prueba la semana con hoy en domingo, lunes y sábado para
  los dos inicios de semana, y el cambio de día según la zona horaria;
  `internal/api/settings_test.go`, la validación de `PATCH /settings` (cambios parciales,
  rangos, recordatorio solo 0/25/50/90, tono del catálogo y repeticiones 1–3).

## Limitaciones conocidas

- Al cerrar sesión, lo que esté en curso se termina y se guarda en la cuenta, y las sesiones
  pendientes se intentan subir; si no hay conexión, esas pendientes se pierden al limpiar el
  navegador.
- Sin conexión, la PWA abre desde `/` la pantalla al abrir de la última cuenta que entró en ese
  navegador (el servidor no puede redirigir); si nunca hubo una, se ve la presentación.
- La presentación se pinta en el navegador (la app es una SPA, `ssr = false`): sin JavaScript
  no se ve.
- Solo hay español e inglés. El manifiesto de la PWA y la descripción de `app.html` siguen en
  español (no dependen del usuario).
- Las fechas del CSV van en ISO 8601 con la zona del usuario en los dos idiomas.
- No incluye despliegue, proxy inverso ni Spotify.
- Las notificaciones solo llegan mientras haya una pestaña de la app abierta (aunque esté en
  segundo plano): sin push con servidor, con el navegador cerrado no hay avisos. Con la pestaña
  dormida mucho tiempo, Chrome puede retrasar el temporizador hasta un minuto.
- El sonido no puede sonar si aún no ha habido ninguna interacción con la página (pulsación o
  tecla) desde que se cargó: el aviso sale igual, sin tono.
- El tono es el mismo para todos los avisos (no hay uno por evento). Los tonos sintetizados
  suenan algo distinto según el navegador y los altavoces; el Gong y el Zen son graves y en
  altavoces pequeños se oyen sobre todo sus parciales altos.
- El aviso de descanso de Flowtime se da una vez por sesión y par: si se reinicia el reloj de
  descanso con el mismo par, no se repite.
- En iOS, la Notification API solo existe con la app instalada en la pantalla de inicio; si
  no, Configuración la muestra como no soportada.
