// Estado de la interfaz compartido entre componentes (menú de la cuenta).
export const ui = $state({ menu: false });

/** Rutas de cada vista (ver lib/routes.ts). */
export { PATHS } from '#lib/routes.ts';
import type { PATHS } from '#lib/routes.ts';
export type View = keyof typeof PATHS;
/** Nombres de los modos: son nombres propios, iguales en los dos idiomas. */
export const NAME = { flow: 'Flowtime', pomo: 'Pomodoro' } as const;
