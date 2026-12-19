// Formatos de duración, hora y fecha (mismos criterios que la maqueta).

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

/** Reloj que cuenta hacia arriba: 01:02:03 (o 01:02 sin segundos). */
export function hms(ms: number, secs = true): string {
	const s = Math.floor(ms / 1000);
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

const WD = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const INI = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

export const dayKey = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);

/** "Hoy", "Ayer" o "Lun 14". */
export function dayLabel(ts: number): string {
	const d = new Date(ts);
	const diff = Math.round((dayKey(Date.now()) - dayKey(ts)) / DAY);
	return diff === 0 ? 'Hoy' : diff === 1 ? 'Ayer' : `${WD[d.getDay()]} ${d.getDate()}`;
}

/** Hora en formato de 24 h o de 12 h. */
export function timeLabel(ts: number, h12: boolean): string {
	const d = new Date(ts);
	const h = d.getHours();
	const m = pad(d.getMinutes());
	return h12 ? `${h % 12 || 12}:${m} ${h < 12 ? 'a. m.' : 'p. m.'}` : `${pad(h)}:${m}`;
}

/** "2026-12-19" a la marca de tiempo de ese día a medianoche local. */
export function parseDay(date: string): number {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(y, m - 1, d).getTime();
}

export const okEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
