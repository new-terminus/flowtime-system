// Avisos dentro de la app (toasts). Un solo sistema para todo: sesiones guardadas, errores de
// red o guardado, cambios de ajustes y fin de fase de los relojes.
// - Como mucho MAX a la vez: al llegar uno más, se cierra el más antiguo.
// - Sin duplicados: un aviso con la misma clave sustituye al anterior y reinicia su tiempo.
// - Se cierran solos; el tiempo se detiene mientras el puntero o el foco están encima.
// Los textos pueden ser funciones para que sigan el idioma actual mientras están visibles.

export type ToastKind = 'info' | 'ok' | 'error' | 'phase';
type Text = string | (() => string);

export interface ToastAction {
	label: Text;
	run: () => void;
	primary?: boolean;
}

export interface Toast {
	id: number;
	key: string;
	kind: ToastKind;
	icon: string;
	title?: Text;
	msg: Text;
	/** 'assertive' para el fin de fase; 'polite' para todo lo demás. */
	live: 'polite' | 'assertive';
	actions: ToastAction[];
}

export interface ToastOptions {
	kind?: ToastKind;
	icon?: string;
	title?: Text;
	key?: string;
	live?: Toast['live'];
	actions?: ToastAction[];
	duration?: number;
}

const MAX = 3;
const DURATION: Record<ToastKind, number> = { info: 3200, ok: 3200, error: 5200, phase: 9000 };
const ICON: Record<ToastKind, string> = { info: 'check', ok: 'check', error: 'warn', phase: 'bell' };

export const text = (v: Text | undefined) => (typeof v === 'function' ? v() : (v ?? ''));

class Toasts {
	list = $state<Toast[]>([]);
	#seq = 0;
	#timers = new Map<number, ReturnType<typeof setTimeout>>();
	#durations = new Map<number, number>();

	push(msg: Text, o: ToastOptions = {}): number {
		const kind = o.kind ?? 'info';
		const key = o.key ?? `${kind}:${text(msg)}`;
		const old = this.list.find((x) => x.key === key);
		if (old) this.close(old.id);
		const toast: Toast = {
			id: ++this.#seq,
			key,
			kind,
			icon: o.icon ?? ICON[kind],
			title: o.title,
			msg,
			live: o.live ?? (kind === 'phase' ? 'assertive' : 'polite'),
			actions: o.actions ?? []
		};
		this.list = [...this.list, toast];
		while (this.list.length > MAX) this.close(this.list[0].id);
		this.#durations.set(toast.id, o.duration ?? DURATION[kind]);
		this.release(toast.id);
		return toast.id;
	}

	close(id: number) {
		clearTimeout(this.#timers.get(id));
		this.#timers.delete(id);
		this.#durations.delete(id);
		this.list = this.list.filter((x) => x.id !== id);
	}

	/** Detiene el cierre automático (puntero o foco encima). */
	hold(id: number) {
		clearTimeout(this.#timers.get(id));
	}

	/** Reanuda el cierre automático. */
	release(id: number) {
		const ms = this.#durations.get(id);
		if (ms === undefined) return;
		clearTimeout(this.#timers.get(id));
		this.#timers.set(
			id,
			setTimeout(() => this.close(id), ms)
		);
	}

	run(t: Toast, a: ToastAction) {
		this.close(t.id);
		a.run();
	}
}

export const toasts = new Toasts();
