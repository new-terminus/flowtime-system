# Flowtime

Aplicación web para registrar sesiones de concentración y descanso.
Combina el seguimiento libre de **Flowtime** con los ciclos programados de **Pomodoro**
en un mismo historial, con estadísticas semanales y exportación a CSV.

[Inicio rápido](#inicio-rápido) · [Arquitectura](#arquitectura) · [API](docs/api.md) · [Guía de desarrollo](docs/desarrollo.md)

![Panel de Flowtime con el tiempo de trabajo por día, las sesiones recientes y ambos temporizadores](docs/inicio.png)

## Modos de trabajo

| | Flowtime | Pomodoro |
| --- | --- | --- |
| Medición | Dos cronómetros de trabajo y descanso | Cuenta regresiva por fase |
| Cambio de fase | Manual, según el ritmo de trabajo | Automático o manual al finalizar cada intervalo |
| Configuración | Pares de referencia, como 50 min de trabajo y 10 min de descanso | Duración de cada fase y número de ciclos |
| Avisos | Recordatorio de pausa y fin del descanso sugerido | Fin de fase y ciclo completado |

El panel agrupa las sesiones de ambos modos por día según la zona horaria de la cuenta.
La semana puede comenzar el lunes o el domingo. Tanto la interfaz como la exportación CSV
están disponibles en español e inglés.

## Inicio rápido

El entorno local requiere Docker con Docker Compose. La configuración se define en
[`.env.example`](.env.example).

```sh
cp .env.example .env
# Configurar POSTGRES_PASSWORD en .env antes del primer arranque
docker compose up -d --build --wait
```

[Aplicación local](http://127.0.0.1:5180) · [Estado de la API y PostgreSQL](http://127.0.0.1:5180/api/health)

### Cuenta de ejemplo

```sh
docker compose exec backend flowtime seed
```

El comando crea la cuenta `nora@ejemplo.com` con la contraseña `flowtime` y diez sesiones
de ejemplo. Si la cuenta ya existe, conserva su historial. La alternativa para el arranque
automático es `SEED_DEMO=true`.

## Arquitectura

El navegador accede a la aplicación y a la API desde el mismo origen.
[SvelteKit](frontend/src/hooks.server.ts) valida la sesión en las rutas privadas y
reenvía `/api/*` al [servidor HTTP en Go](backend/internal/api/server.go).

| Servicio | Tecnologías | Puerto local |
| --- | --- | --- |
| [Frontend](frontend/) | SvelteKit 3, Svelte 5, TypeScript | `5180` |
| [Backend](backend/) | Go, `net/http`, pgx v5, sqlc | `8095` |
| [Base de datos](db/) | PostgreSQL 18, goose | `55433` |

### Estado y sesiones

- **Precisión temporal.** Los [temporizadores](frontend/src/lib/state/timers.svelte.ts)
  calculan el tiempo transcurrido a partir de marcas de tiempo. Al reabrir la aplicación,
  Pomodoro reconstruye las fases transcurridas aunque la pestaña haya estado cerrada.
- **Sincronización.** El [estado local](frontend/src/lib/state/local.ts) se separa por cuenta.
  Las sesiones finalizadas sin conexión quedan en `localStorage` hasta que la API vuelve a
  estar disponible. Cerrar sesión antes de sincronizar puede descartar registros pendientes.
- **Autenticación.** El [backend](backend/internal/auth/auth.go) utiliza Argon2id para las
  contraseñas. El token de sesión se transmite en una cookie `HttpOnly` con `SameSite=Lax`.
  PostgreSQL almacena únicamente el hash SHA-256 del token.

## Desarrollo y pruebas

La compilación de las imágenes ejecuta `go vet`, `go test` y `npm run check`.
Las pruebas de extremo a extremo se ejecutan por separado con Puppeteer y Chrome.

| Referencia | Contenido |
| --- | --- |
| [Guía de desarrollo](docs/desarrollo.md) | Generación con sqlc, pruebas de Go y regresión visual |
| [API HTTP](docs/api.md) | Autenticación, rutas, ejemplos con curl y errores |
| [Esquema de datos](docs/esquema-db.md) | Tablas, relaciones y restricciones |
| [Maqueta](docs/diseno/maqueta-flowtime.html) | Referencia visual y de comportamiento |

Los cambios de esquema se incorporan mediante [nuevas migraciones](db/migrations/).
Las consultas se mantienen en [`backend/queries/`](backend/queries/) y sqlc genera
el código de `backend/internal/store/`.
