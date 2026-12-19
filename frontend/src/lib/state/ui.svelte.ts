// Estado de la interfaz compartido entre componentes (ventana de acceso y menú de cuenta).
export const ui = $state({ auth: false, menu: false });

/** Rutas de cada vista. */
export const PATHS = { home: '/', flow: '/flowtime', pomo: '/pomodoro', set: '/configuracion' } as const;
export type View = keyof typeof PATHS;
/** Nombres de los modos: son nombres propios, iguales en los dos idiomas. */
export const NAME = { flow: 'Flowtime', pomo: 'Pomodoro' } as const;
