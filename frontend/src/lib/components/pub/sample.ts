// Datos de muestra estáticos para la vista del sistema de la presentación y de Entrar / Crear
// cuenta. Son fijos (no dependen de la hora) para que la composición sea siempre la misma.
import { MIN } from '#lib/format.ts';

/** Flowtime: par 90/30 con 52:14 de trabajo (en marcha) y 6:40 de descanso. */
export const FLOW = {
	pair: { work: 90, rest: 30 },
	work: 52 * MIN + 14_000,
	rest: 6 * MIN + 40_000,
	pairs: [
		{ work: 90, rest: 30, on: true },
		{ work: 50, rest: 10, on: false },
		{ work: 25, rest: 5, on: false }
	]
};

/** Pomodoro: foco de 25 min con 18:24 por delante, ciclo 2 de 4. */
export const POMO = { work: 25, rest: 5, cycles: 4, cycle: 2, left: 18 * MIN + 24_000 };

/** Minutos de trabajo por día de la semana (0 = domingo); hoy es viernes. */
export const WEEK = { minutes: [0, 110, 155, 70, 190, 95, 0], today: 5 };
