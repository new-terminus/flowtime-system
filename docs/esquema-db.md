# Esquema de la base de datos

PostgreSQL 18. La estructura vive en `db/migrations/` (goose) y se aplica al arrancar el
backend. Todas las tablas cuelgan de `users` y se borran en cascada con su usuario.

```
users 1 ──< user_sessions
      1 ──1 settings
      1 ──< flow_pairs
      1 ──< pomo_presets
      1 ──< sessions
```

## `users`

| Columna         | Tipo          | Notas                                                    |
|-----------------|---------------|----------------------------------------------------------|
| `id`            | `bigint`      | Identidad, clave primaria                                |
| `name`          | `text`        | 1 a 100 caracteres (sin contar espacios de los extremos) |
| `email`         | `text`        | Único sin distinguir mayúsculas (`lower(email)`)         |
| `password_hash` | `text`        | Argon2id en formato PHC                                  |
| `created_at`    | `timestamptz` | `now()`                                                  |

## `user_sessions`

Sesiones de acceso. El navegador guarda el token en la cookie `flowtime_session`; aquí solo
está su SHA-256.

| Columna      | Tipo          | Notas                                         |
|--------------|---------------|-----------------------------------------------|
| `id`         | `text`        | SHA-256 del token en hexadecimal, clave primaria |
| `user_id`    | `bigint`      | → `users.id`                                  |
| `created_at` | `timestamptz` | `now()`                                       |
| `expires_at` | `timestamptz` | Caducidad (`SESSION_DAYS`); las caducadas se borran cada hora |

## `settings`

Una fila por usuario, creada al registrarse.

| Columna         | Tipo      | Por defecto | Valores                       |
|-----------------|-----------|-------------|-------------------------------|
| `user_id`       | `bigint`  |             | Clave primaria, → `users.id`  |
| `lang`          | `text`    | `es`        | `es`, `en`                    |
| `start_view`    | `text`    | `home`      | `home`, `flow`, `pomo`        |
| `week_start`    | `text`    | `mon`       | `mon`, `sun`                  |
| `h12`           | `boolean` | `false`     | Formato de 12 h               |
| `show_seconds`  | `boolean` | `true`      | Segundos en Flowtime          |
| `clock_style`   | `text`    | `circular`  | Estilo de ambos temporizadores. Admite `circular`, `digital`, `analog` y `flip`. |
| `chain_phases`  | `boolean` | `true`      | Encadenar fases en Pomodoro   |
| `timezone`      | `text`    | `UTC`       | Zona IANA, p. ej. `America/Lima` |
| `pomo_work_min` | `integer` | `25`        | 5 a 120                       |
| `pomo_rest_min` | `integer` | `5`         | 1 a 30                        |
| `pomo_cycles`   | `integer` | `4`         | 1 a 8                         |
| `notify_system` | `boolean` | `false`     | Notificaciones del navegador (requieren permiso) |
| `notify_sound`  | `boolean` | `true`      | Tono al terminar una fase     |
| `sound_volume`  | `integer` | `60`        | 0 a 100                       |
| `notify_pomo`   | `boolean` | `true`      | Avisos de fin de fase de Pomodoro |
| `notify_flow`   | `boolean` | `true`      | Aviso de descanso sugerido de Flowtime |
| `break_reminder_min` | `integer` | `0`    | Recordatorio de pausa: 0 (desactivado), 25, 50 o 90 |
| `sound_tone` | `text` | `bell` | Tono de todos los avisos: `bell`, `soft`, `digital`, `wood`, `glass`, `gong`, `bubble`, `harp`, `marimba`, `pulse`, `breeze`, `zen` |
| `sound_repeat` | `integer` | `1` | Veces que suena el tono: 1 a 3 |

## `flow_pairs`

Pares guía de trabajo y descanso de Flowtime. Al registrarse se crean 90/30 (seleccionado),
50/10 y 25/5.

| Columna       | Tipo      | Notas                                                   |
|---------------|-----------|---------------------------------------------------------|
| `id`          | `bigint`  | Identidad, clave primaria                               |
| `user_id`     | `bigint`  | → `users.id`                                            |
| `work_min`    | `integer` | 1 a 600                                                 |
| `rest_min`    | `integer` | 1 a 600                                                 |
| `position`    | `integer` | Orden en la lista                                       |
| `is_selected` | `boolean` | Índice único parcial: como mucho uno por usuario        |

La API impide borrar el último par de un usuario.

## `pomo_presets`

Cada cuenta puede guardar combinaciones únicas de `work_min` (5–120), `rest_min` (1–30)
y `cycles` (1–8). La clave primaria es `id` y `user_id` referencia a `users.id` con
borrado en cascada. Los ajustes activos permanecen en `settings`.

## `sessions`

Historial de sesiones terminadas.

| Columna            | Tipo          | Notas                              |
|--------------------|---------------|------------------------------------|
| `id`               | `bigint`      | Identidad, clave primaria          |
| `user_id`          | `bigint`      | → `users.id`                       |
| `mode`             | `text`        | `flowtime` o `pomodoro`            |
| `started_at`       | `timestamptz` |                                    |
| `ended_at`         | `timestamptz` | `>= started_at`                    |
| `work_seconds`     | `integer`     | `>= 0`                             |
| `rest_seconds`     | `integer`     | `>= 0`                             |
| `cycles_completed` | `integer`     | Fases de trabajo terminadas (Pomodoro) |

Índice `(user_id, started_at DESC)` para el historial y el gráfico semanal. El gráfico muestra
la semana actual: empieza en lunes o en domingo según `settings.week_start` y agrupa por el día
de `started_at` en la zona horaria de `settings.timezone`.

## Migraciones

| Versión | Archivo                       | Qué hace                                                  |
|---------|-------------------------------|-----------------------------------------------------------|
| 1       | `00001_esquema_inicial.sql`   | Tablas, índices y restricciones                           |
| 2       | `00002_idiomas_es_en.sql`     | Pasa a `es` los idiomas `pt` y `ca` y limita `settings.lang` a `es` o `en` (CHECK `settings_lang_check`) |
| 3       | `00003_notificaciones.sql`    | Columnas de notificaciones en `settings` con sus CHECK (`settings_sound_volume_check`, `settings_break_reminder_check`) |
| 4       | `00004_sonidos.sql`           | Tono de los avisos (uno para todos) y repeticiones en `settings` (`settings_sound_tone_check`, `settings_sound_repeat_check`) |
| 5 | `00005_estilo_reloj.sql` | Estilo de reloj por cuenta |
| 6 | `00006_reloj_flip.sql` | Estilo Flip |
| 7 | `00007_configuraciones_pomodoro.sql` | Configuraciones guardadas de Pomodoro |
