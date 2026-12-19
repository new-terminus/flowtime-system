-- Datos de ejemplo: el historial que muestra la maqueta.
-- Lo ejecuta `flowtime seed` (o SEED_DEMO=true al arrancar) después de crear el usuario de
-- ejemplo; el id de ese usuario llega en el ajuste de sesión `flowtime.seed_user`.
-- Las fechas son relativas a hoy en la zona horaria del usuario, igual que en la maqueta.
-- Las de hace 6 a 10 días completan la semana actual tanto si empieza en lunes como en
-- domingo (el gráfico de Inicio muestra la semana en curso).

WITH u AS (
    SELECT s.user_id AS id, s.timezone AS tz
    FROM settings s
    WHERE s.user_id = current_setting('flowtime.seed_user')::bigint
),
h (mode, days_ago, hh, mm, work_min, rest_min, cycles) AS (
    VALUES
        ('flowtime', 0,  9, 10,  50, 10, 0),
        ('pomodoro', 0,  8, 25,  25,  5, 1),
        ('flowtime', 1, 15, 40,  30,  5, 0),
        ('pomodoro', 1, 10,  5, 100, 15, 4),
        ('flowtime', 3, 16, 20,  90, 30, 0),
        ('pomodoro', 4,  9,  0,  50,  5, 2),
        ('flowtime', 5, 11, 30,  35,  8, 0),
        ('flowtime', 6, 10,  0,  45, 10, 0),
        ('pomodoro', 8,  9, 30,  75, 15, 3),
        ('flowtime', 10, 16, 0,  60, 15, 0)
),
t AS (
    SELECT u.id, h.*,
           (((now() AT TIME ZONE u.tz)::date - h.days_ago) + make_time(h.hh, h.mm, 0)) AT TIME ZONE u.tz AS started_at
    FROM u, h
)
INSERT INTO sessions (user_id, mode, started_at, ended_at, work_seconds, rest_seconds, cycles_completed)
SELECT id, mode, started_at,
       started_at + make_interval(mins => work_min + rest_min),
       work_min * 60, rest_min * 60, cycles
FROM t;
