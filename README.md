# Flowtime

Aplicación web para registrar sesiones de concentración y descanso.
Combina los intervalos manuales de **Flowtime** con los ciclos programados de **Pomodoro**
en un mismo historial, con estadísticas semanales y exportación a CSV.

[Inicio rápido](#inicio-rápido) · [Arquitectura](#arquitectura) · [API](docs/api.md) · [Guía de desarrollo](docs/desarrollo.md)

![Panel de Flowtime con el tiempo de trabajo por día, las sesiones recientes y ambos temporizadores](docs/inicio.png)

## Modos de trabajo

| | Flowtime | Pomodoro |
| --- | --- | --- |
| Medición | Dos cuentas regresivas que se detienen en cero | Cuenta regresiva por fase |
| Cambio de fase | Manual, según el ritmo de trabajo | Automático o manual al finalizar cada intervalo |
| Configuración | Intervalos de trabajo y descanso, por ejemplo 50 y 10 minutos | Duración de cada fase y número de ciclos |
| Avisos | Recordatorio de pausa y fin del descanso | Fin de fase y ciclo completado |

En Flowtime, cada reloj parte de la duración del intervalo seleccionado. Al cambiar de intervalo,
el reloj activo sigue contando y el nuevo intervalo queda bloqueado hasta la pausa o el fin de la fase. Al llegar a cero,
la fase se detiene hasta la siguiente acción. Si se inicia otro bloque de la misma fase,
el historial conserva el tiempo del bloque anterior al guardar la sesión.

En Pomodoro, **Configuraciones → +** abre el editor de trabajo, descanso y ciclos.
Al confirmar con ✓, la configuración se guarda en la cuenta y el editor se cierra.
La selección de otra configuración se habilita al
terminar la sesión y deja el reloj listo para iniciar.

En **Configuración → Temporizadores**, el estilo de reloj se aplica a ambos modos.
La vista previa permite comparar cuatro estilos antes de elegir uno para la cuenta.
El estilo circular muestra el progreso en un anillo, el digital incluye una barra,
el analógico utiliza agujas y el estilo Flip muestra tarjetas partidas animadas.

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
Las [pruebas de navegador](tests/) usan TypeScript en modo estricto, Puppeteer y Chrome.

| Referencia | Contenido |
| --- | --- |
| [Guía de desarrollo](docs/desarrollo.md) | Generación con sqlc, pruebas de Go y regresión visual |
| [API HTTP](docs/api.md) | Autenticación, rutas, ejemplos con curl y errores |
| [Esquema de datos](docs/esquema-db.md) | Tablas, relaciones y restricciones |
| [Maqueta](docs/diseno/maqueta-flowtime.html) | Referencia visual y de comportamiento |

Los cambios de esquema se incorporan mediante [nuevas migraciones](db/migrations/).
Las consultas se mantienen en [`backend/queries/`](backend/queries/) y sqlc genera
el código de `backend/internal/store/`.
