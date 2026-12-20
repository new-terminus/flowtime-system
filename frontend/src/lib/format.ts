// Formatos de duración, hora y fecha (mismos criterios que la maqueta). Los nombres de los
// días y "Hoy"/"Ayer" salen del idioma actual.

import { i18n } from '#lib/i18n.svelte.ts';

export const MIN = 60_000;
export const DAY = 86_400_000;

export const pad = (n: number) => String(n).padStart(2, '0');

/** Minutos a "1 h 30 min". */
export function durMin(m: number): string {
	if (m <= 0) return '0 min';
	const h = Math.floor(m / 60);
	return [h ? `${h} h` : '', m % 60 ? `${m % 60} min` : ''].filter(Boolean).join(' ');
}

/** Milisegundos a duración legible; menos de un minuto es "<1 min". */
export const durMs = (ms: number) => (ms > 0 && ms < MIN ? '<1 min' : durMin(Math.round(ms / MIN)));

/** Cuenta regresiva de Flowtime. Solo muestra cero al agotarse la fase. */
export function hms(ms: number, secs = true): string {
	const s = secs ? Math.ceil(ms / 1000) : Math.ceil(ms / MIN) * 60;
	const p = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
	if (secs) p.push(s % 60);
	return p.map(pad).join(':');
}

/** Cuenta atrás: 25:00 (o 1:05:00 si pasa de una hora). */
export function mmss(ms: number): string {
	const s = Math.ceil(ms / 1000);
	const h = Math.floor(s / 3600);
	return (h ? `${h}:${pad(Math.floor(s / 60) % 60)}` : pad(Math.floor(s / 60))) + ':' + pad(s % 60);
}

/** Inicial del día de la semana para el gráfico (D L M X J V S / S M T W T F S). */
export const initial = (ts: number) => i18n.t.initials[new Date(ts).getDay()];

export const dayKey = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);

/** "Hoy", "Ayer" o "Lun 14" ("Today", "Yesterday" o "Mon 14"). */
export function dayLabel(ts: number): string {
	const t = i18n.t;
	const d = new Date(ts);
	const diff = Math.round((dayKey(Date.now()) - dayKey(ts)) / DAY);
	return diff === 0 ? t.today : diff === 1 ? t.yesterday : `${t.weekdays[d.getDay()]} ${d.getDate()}`;
}

/** Marca de medianoche del primer día de la semana que contiene `ts`. */
export function weekStartKey(ts: number, weekStart: 'mon' | 'sun'): number {
	const d = new Date(dayKey(ts));
	const back = (d.getDay() - (weekStart === 'sun' ? 0 : 1) + 7) % 7;
	return d.setDate(d.getDate() - back);
}

/** Suma días a una marca de medianoche respetando los cambios de horario. */
export function addDays(ts: number, n: number): number {
	const d = new Date(ts);
	return d.setDate(d.getDate() + n);
}

/** Hora en formato de 24 h o de 12 h. */
export function timeLabel(ts: number, h12: boolean): string {
	const d = new Date(ts);
	const h = d.getHours();
	const m = pad(d.getMinutes());
	return h12 ? `${h % 12 || 12}:${m} ${h < 12 ? i18n.t.am : i18n.t.pm}` : `${pad(h)}:${m}`;
}

/** "2026-12-19" a la marca de tiempo de ese día a medianoche local. */
export function parseDay(date: string): number {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(y, m - 1, d).getTime();
}

export const okEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
