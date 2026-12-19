# Reglas del proyecto Flowtime

Temporizador Flowtime y Pomodoro con cuentas e historial. Etapa actual: desarrollo local con
Docker Compose; sin despliegue.

## Idioma

- Textos de la interfaz, mensajes de error de la API, README, documentación y comentarios en
  español. Identificadores de código en inglés.
- Mensajes de commit en español, claros y en imperativo o descriptivos.

## Diseño

- `docs/diseno/maqueta-flowtime.html` es la referencia visual y de comportamiento exacta. Ante
  la duda, se hace lo que hace la maqueta. Los estilos de `frontend/src/app.css` salen de ella.
- Los iconos son los símbolos SVG de la maqueta (`Sprite.svelte`); se usan con `<Icon name>`.

## Entorno

- Go no está instalado en la máquina: todo se compila y se prueba dentro de Docker. Para
  comandos sueltos de Go usa `golang:1.26.7-alpine3.23` montando `backend/`.
- `docker compose up -d --build` debe dejar los tres servicios sanos desde cero, también tras
  `docker compose down -v`.
- Antes de cambiar puertos, comprueba con `docker ps` que no chocan con otros proyectos.

## Backend (Go)

- `net/http` estándar, pgx v5, sqlc y goose. Nada de ORM.
- Toda consulta nueva va en `backend/queries/*.sql` y se regenera con sqlc (ver README).
  `internal/store/` es código generado: no se edita a mano.
- Una migración ya aplicada NUNCA se edita; cualquier cambio va en una migración nueva en
  `db/migrations/` (formato goose, con `-- +goose Up` y `-- +goose Down`).
- Las reglas de integridad se exigen también en la base (CHECK, índices únicos), no solo en la
  API.
- Contraseñas solo con Argon2id; la cookie de sesión es `httpOnly` y `SameSite=Lax`; en la base
  se guarda el hash del token, nunca el token.
- No hay ruta para eliminar la cuenta (fuera de alcance).

## Frontend (SvelteKit 3, Svelte 5)

- Runes (`$state`, `$derived`, `$effect`, `$props`). Nada de `class:` ni `{@const}`
  (obsoletos): usa `class={[...]}` y `{const x = $derived(...)}`.
- Imports internos con `#lib/...` (alias de `package.json`) e indicando la extensión `.ts`.
- El navegador solo llama a `/api/...` en el mismo origen. Cualquier petición que no sea GET
  lleva `Content-Type: application/json` (si no, SvelteKit la rechaza con 403).
- Los relojes se derivan de marcas de tiempo (`Date.now()`), nunca de contar ticks.
- `npm run check` (svelte-check) debe quedar sin errores ni avisos; se ejecuta en la compilación
  de la imagen.

## Verificación

- API: prueba de punta a punta con curl (ver README).
- Interfaz: navegador sin interfaz con capturas a 1100 px y 400 px. Si el puerto de depuración
  de Chrome está bloqueado, usa `--remote-debugging-pipe` (en Puppeteer, `pipe: true`).
- Las capturas y artefactos de prueba van en `artifacts/` (ignorado por git).
