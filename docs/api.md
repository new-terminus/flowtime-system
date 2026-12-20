# API de Flowtime

Prefijo `/api` en [SvelteKit](http://127.0.0.1:5180/api/health) y en el [backend](http://127.0.0.1:8095/api/health).
Toda petición distinta de `GET` requiere `Content-Type: application/json`, incluso sin cuerpo.

## Prueba con curl

Bash desde la raíz del repositorio con la [cuenta de ejemplo](../README.md#cuenta-de-ejemplo).

```bash
(
  set -eu
  api=http://127.0.0.1:5180/api
  mkdir -p artifacts
  cookies=$(mktemp artifacts/cookies.XXXXXX)
  trap 'rm -f "$cookies"' EXIT
  curl -fsS -c "$cookies" -H 'Content-Type: application/json' \
    -d '{"email":"nora@ejemplo.com","password":"flowtime"}' "$api/auth/login"
  curl -fsS -b "$cookies" "$api/sessions/week"
  curl -fsS -b "$cookies" -H 'Content-Type: application/json' -d '{}' "$api/auth/logout"
)
```

## Acceso y cuenta

| Método y ruta | Función |
| --- | --- |
| `GET /health` | Comprueba la API y la conexión con PostgreSQL. |
| `POST /auth/signup` | Registra e inicia sesión con `name`, `email` y `password`. Admite `timezone` y `lang` opcionales. |
| `POST /auth/login` | Inicia sesión con `email` y `password`. |
| `POST /auth/logout` | Cierra la sesión actual. |
| `GET /me` | Consulta la cuenta. |
| `PATCH /me` | Actualiza `name`, `email` o ambos. |
| `POST /me/password` | Recibe `current` y `new` (mínimo 6 caracteres). Cierra las demás sesiones. |

La autenticación usa la cookie `flowtime_session` (`HttpOnly`, `SameSite=Lax`, `Secure` configurable).
PostgreSQL almacena el hash SHA-256 del token y las contraseñas con Argon2id.

## Preferencias y pares de Flowtime

| Método y ruta | Función |
| --- | --- |
| `GET /settings` | Devuelve los [ajustes y sus valores permitidos](esquema-db.md#settings). |
| `PATCH /settings` | Actualiza los campos enviados, por ejemplo `{"lang":"es","week_start":"sun"}`. |
| `GET /pairs` | Lista los pares de trabajo y descanso. |
| `POST /pairs` | Crea un par con `work_min` y `rest_min`. Queda seleccionado salvo que la solicitud incluya `"select":false`. |
| `PATCH /pairs/{id}` | Cambia `work_min`, `rest_min` o `position`. El valor `{"is_selected":true}` selecciona el par. |
| `DELETE /pairs/{id}` | Elimina un par. Si es el último, devuelve `409`. |

Las operaciones sobre pares devuelven la lista actualizada. Los cambios parciales de
ajustes se aplican en una transacción con bloqueo de fila para conservar cambios simultáneos.

## Configuraciones de Pomodoro

Las tres operaciones devuelven las configuraciones de la cuenta, de la más reciente a la más antigua.

| Método y ruta | Función |
| --- | --- |
| `GET /pomo-presets` | Lista las configuraciones guardadas. |
| `POST /pomo-presets` | Guarda `{"work_min":25,"rest_min":5,"cycles":4}` sin duplicar combinaciones. |
| `DELETE /pomo-presets/{id}` | Elimina la configuración sin modificar los ajustes activos. |

La selección actualiza `pomo_work_min`, `pomo_rest_min` y `pomo_cycles` mediante `PATCH /settings`.

## Historial

| Método y ruta | Función |
| --- | --- |
| `GET /sessions?limit=50` | Devuelve `items` y `total`. El límite máximo es 500. |
| `GET /sessions/week` | Devuelve `total_seconds` y los siete días de la semana según `timezone` y `week_start`. |
| `GET /sessions/export?lang=es` | Descarga todo el historial en CSV. Admite `es` y `en`. Si se omite `lang`, utiliza el idioma de la cuenta. |
| `POST /sessions` | Guarda una sesión terminada de `flowtime` o `pomodoro`. |
| `DELETE /sessions` | Borra todo el historial de la cuenta. |

### Cuerpo de `POST /sessions`

```json
{
  "mode": "pomodoro",
  "started_at": "2026-01-08T14:00:00Z",
  "ended_at": "2026-01-08T14:30:00Z",
  "work_seconds": 1500,
  "rest_seconds": 300,
  "cycles_completed": 1
}
```

## Errores

El campo `code` es estable. El mensaje de `error` se devuelve en español.

```json
{"code":"email_taken","error":"Ya hay una cuenta con ese correo"}
```
