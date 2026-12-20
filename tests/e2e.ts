// Prueba de punta a punta del frontend de Flowtime con Chrome sin interfaz.
import type { Page } from 'puppeteer-core';
import { BASE, launchBrowser } from './browser.ts';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import type { Settings, Tone, Week } from '../frontend/src/lib/api.ts';

type Sound = { tone: Tone; times: number; volume: number };

declare global {
	interface Window {
		requireElement<T extends Element = HTMLElement>(selector: string, root?: ParentNode): T;
		__noReload?: boolean;
		__vt: number;
		__notes: { title: string; body?: string; via: 'api' | 'sw' }[];
		__asked: number;
		__sounds: Sound[];
		__ctx: number;
	}
	interface WindowEventMap {
		'flowtime:sound': CustomEvent<Sound>;
	}
}

const OUT = process.argv[2] ?? '../artifacts/capturas';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: string[] = [];
const errors: string[] = [];
const ok = (name: string, cond: boolean, extra: unknown = '') => {
	results.push(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
	console.log(results.at(-1));
};

const browser = await launchBrowser();

// Durante el cambio de vista (View Transition, ~220 ms) los clics van a la raíz del documento.
// Igual que haría una persona, se espera a que termine: tras cada waitForSelector y antes de
// cada clic.
const settle = (page: Page) => page.waitForFunction(() => !document.activeViewTransition, { polling: 'raf', timeout: 3000 });
async function patch(page: Page) {
	page.on('pageerror', (e) => errors.push(`[pageerror] ${e instanceof Error ? e.message : String(e)}`));
	// Los callbacks de Puppeteer se ejecutan en el navegador, sin acceso al ámbito de Node.
	await page.evaluateOnNewDocument(() => {
		window.requireElement = <T extends Element>(selector: string, root: ParentNode = document) => {
			const element = root.querySelector<T>(selector);
			if (!element) throw new Error(`No se encontró el elemento ${selector}`);
			return element;
		};
	});
	const wait = page.waitForSelector.bind(page);
	page.waitForSelector = async (...args) => {
		const r = await wait(...args);
		await settle(page);
		return r;
	};
	return page;
}

async function newPage(width: number, height: number) {
	const page = await patch(await browser.newPage());
	await page.setViewport({ width, height, deviceScaleFactor: 1 });
	await page.emulateTimezone('America/Lima');
	page.on('console', (m) => m.type() === 'error' && errors.push(`[console] ${m.text()}`));
	page.on('response', (r) => r.status() >= 400 && errors.push(`[http] ${r.status()} ${r.request().method()} ${r.url()}`));

	return page;
}
// Quita de la lista un error esperado (p. ej. un 401 o 409 provocado a propósito).
const dropError = (match: (line: string) => boolean) => {
	const i = errors.findLastIndex(match);
	if (i >= 0) errors.splice(i, 1);
};
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
const text = (page: Page, sel: string) => page.$eval(sel, (e) => e.textContent.trim());
const click = async (page: Page, sel: string) => {
	await settle(page);
	await page.click(sel);
};
// Espera a que aparezca un aviso que empiece por `prefix` (o cualquiera si no se indica) y
// devuelve su texto. Puede haber hasta 3 avisos a la vez; se busca del más nuevo al más viejo.
const toast = async (page: Page, prefix = '') => {
	const find = (p: string) =>
		[...document.querySelectorAll('.toast .toast-msg')]
			.map((e) => e.textContent.replace(/\s+/g, ' ').trim())
			.reverse()
			.find((t) => t.startsWith(p)) ?? null;
	try {
		await page.waitForFunction(find, { timeout: 6000 }, prefix);
	} catch {}
	return (await page.evaluate(find, prefix)) ?? (await page.evaluate(find, '')) ?? '';
};
const clearType = async (page: Page, sel: string, value: string) => {
	await settle(page);
	await page.click(sel);
	await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
	await page.keyboard.press('Backspace');
	await page.type(sel, value);
};

const email = `prueba${Date.now()}@ejemplo.com`;

// ---------------- Escritorio (1100 px) ----------------
let page = await newPage(1100, 760);
await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
await shot(page, '01-presentacion-1100');
ok('Sin sesión: / muestra la presentación', !!(await page.$('.hero .showcase')) && !(await page.$('aside')));

// Registro completo desde la presentación: página propia, termina dentro de la app.
await click(page, '#cta-signup');
await page.waitForSelector('#f-name');
ok('Registro: página propia /registro', new URL(page.url()).pathname === '/registro' && !(await page.$('dialog')));
await shot(page, '02-crear-cuenta-1100');
await page.type('#f-name', 'Lucía Prueba');
await page.type('#f-email', email);
await page.type('#f-pass', 'secreto1');
await page.keyboard.press('Enter');
ok('Registro: aviso de bienvenida', (await toast(page, 'Hola')) === 'Hola, Lucía');
await page.waitForSelector('#h-home');
ok('Registro: termina dentro de la app (/inicio)', new URL(page.url()).pathname === '/inicio', page.url());
ok('Registro: avatar con inicial', (await text(page, '#account-btn .tile')) === 'L');
ok('Inicio de una cuenta nueva: estado vacío', !!(await page.$('.empty')));
await shot(page, '03-inicio-con-sesion-1100');

// Flowtime: iniciar desde Inicio, cambiar de fase, recargar y terminar
await click(page, 'button[aria-label="Iniciar Flowtime"]');
await page.waitForSelector('#h-flow');
await sleep(3200);
await click(page, 'button[aria-label="Iniciar descanso"]');
ok('Flowtime: iniciar el descanso pausa el trabajo', !(await page.$('.work.on')) && !!(await page.$('.rest.on')));
// El reloj se pinta cada 250 ms: 2,6 s dejan margen para leer al menos 2 s.
await sleep(2600);
const workT = await text(page, '.clock.work .time');
const restT = await text(page, '.clock.rest .time');
ok('Flowtime: el trabajo descuenta desde 90 minutos', workT <= '01:29:57' && workT > '01:29:40', workT);
ok('Flowtime: el descanso descuenta desde 30 minutos', restT <= '00:29:58' && restT > '00:29:40', restT);
ok('Flowtime: punto "en curso" en la barra lateral', !!(await page.$('.nav-item .live.run')));
await shot(page, '04-flowtime-en-curso-1100');
await page.reload({ waitUntil: 'networkidle0' });
await sleep(600);
const restAfter = await text(page, '.clock.rest .time');
ok('Flowtime: sobrevive a la recarga', restAfter < restT && restAfter > '00:29:30' && !!(await page.$('.clock.rest.on')), restAfter);
// Panel de pares: añadir uno nuevo
await click(page, 'button[aria-label="Nuevo intervalo"]');
await page.type('form.add input[placeholder="90"]', '40');
await page.type('form.add input[placeholder="30"]', '8');
await click(page, 'button[aria-label="Guardar intervalo"]');
await page.waitForSelector('.pick[aria-label="Trabajo 40 min, descanso 8 min"][aria-pressed="true"]');
ok('Flowtime: nuevo par creado y seleccionado', (await text(page, '.clock.work .guide')) === '40 min');
// Borrar el par recién creado
await page.hover('.pair:last-child');
await click(page, '.pair:last-child .del');
await page.waitForFunction(() => document.querySelectorAll('.pair').length === 3);
ok('Flowtime: par borrado y se selecciona el anterior', (await text(page, '.clock.work .guide')) === '25 min');
await click(page, 'button[aria-label="Terminar y guardar sesión"]');
const t1 = await toast(page, 'Sesión guardada');
ok('Flowtime: sesión guardada', t1.startsWith('Sesión guardada:'), t1);

// Pomodoro: ajustar ciclos a 1, completar con "Terminar Pomodoro" y luego detener otro
await click(page, 'button.nav-item[title="Pomodoro"]');
await page.waitForSelector('#h-pomo');
await click(page, '.new-preset');
for (let i = 0; i < 3; i++) await click(page, 'button[aria-label="Menos ciclos"]');
await sleep(300);
ok('Pomodoro: ciclos ajustados a 1', (await text(page, '.step.c output')) === '× 1');
await click(page, '.save-preset');
await page.waitForSelector('.psettings form', { hidden: true });
await click(page, 'button[aria-label="Comenzar"]');
await sleep(2500);
ok('Pomodoro: cuenta atrás en marcha', (await text(page, '.ptime')) < '25:00', await text(page, '.ptime'));
await shot(page, '05-pomodoro-en-curso-1100');
await click(page, 'button[aria-label="Terminar Pomodoro"]');
const t2 = await toast(page, 'Pomodoro completado');
ok('Pomodoro: completado', t2.startsWith('Pomodoro completado'), t2);
await shot(page, '06-pomodoro-completado-1100');
await sleep(2600);
await click(page, 'button[aria-label="Empezar de nuevo"]');
await sleep(2200);
await click(page, 'button[aria-label="Terminar y guardar sesión"]');
const t3 = await toast(page, 'Sesión guardada');
ok('Pomodoro: detenido y guardado', t3.startsWith('Sesión guardada:'), t3);

// Inicio: historial y gráfico
await click(page, 'button.nav-item[title="Inicio"]');
await page.waitForSelector('#h-home');
await sleep(500);
const items = await page.$$eval('.ritem .rname', (els) => els.map((e) => e.textContent));
ok('Inicio: historial con 3 sesiones', items.length === 3, items.join(', '));
const sum = await text(page, '.summary strong');
ok('Inicio: resumen semanal con trabajo', sum !== '0 min', sum);
const todayBar = await page.$eval('.bcol.today i', (e) => e.className);
ok('Inicio: barra de hoy no vacía', !todayBar.includes('zero'));
await shot(page, '07-inicio-historial-1100');
await page.hover('.bcol.today');
await sleep(200);
ok('Inicio: lectura al pasar el ratón', (await text(page, '.summary span')).includes('Hoy'));
await shot(page, '08-inicio-grafico-hover-1100');

// Configuración: nombre, correo y contraseña
await click(page, 'button.nav-item[title="Configuración"]');
await page.waitForSelector('#s-name');
await clearType(page, '#s-name', 'Lucía Editada');
await click(page, 'button[aria-label="Guardar nombre"]');
ok('Configuración: nombre actualizado', (await toast(page, 'Nombre')) === 'Nombre actualizado');
const email2 = email.replace('prueba', 'editado');
await clearType(page, '#s-email', email2);
await page.keyboard.press('Enter');
ok('Configuración: correo actualizado', (await toast(page, 'Correo')) === 'Correo actualizado');
await click(page, 'button[aria-controls="pw-form"]');
await page.type('input[placeholder="Actual"]', 'secreto1');
await page.type('input[placeholder="Nueva"]', 'nueva123');
await click(page, '#pw-form button[type=submit]');
ok('Configuración: contraseña actualizada', (await toast(page, 'Contraseña')) === 'Contraseña actualizada');
ok('Configuración: contador de historial', (await text(page, '[aria-labelledby="d-h"] small')) === '3 sesiones');
await click(page, '[role=radio][aria-checked=false]:nth-child(2)'); // Domingo
await shot(page, '09-configuracion-1100');

// Menú de cuenta: solo Cerrar sesión (no hay ventana de acceso) y cierre de sesión
await click(page, '#account-btn');
await page.waitForSelector('#acct-menu');
ok('Menú de cuenta muestra el nombre editado', (await text(page, '#acct-menu .who p')) === 'Lucía Editada');
const menu = await page.evaluate(() => ({
	buttons: [...document.querySelectorAll('#acct-menu button, #acct-menu a, #acct-menu input')].map((b) => b.textContent.trim()),
	dialogs: document.querySelectorAll('dialog, [role=dialog]').length
}));
ok('Mi cuenta: solo muestra Cerrar sesión y no existe el diálogo', menu.buttons.join() === 'Cerrar sesión' && menu.dialogs === 0, JSON.stringify(menu));
await shot(page, '10-menu-cuenta-1100');
await click(page, '#logout');
ok('Cerrar sesión', (await toast(page, 'Sesión')) === 'Sesión cerrada');
await page.waitForSelector('.hero');
ok('Cerrar sesión lleva a /', new URL(page.url()).pathname === '/', page.url());
ok('Cerrar sesión: la sesión se borra en el servidor', (await page.evaluate(() => fetch('/api/me').then((r) => r.status))) === 401);
await sleep(100);
dropError((e) => e.includes('401 GET') && e.includes('/api/me'));
await shot(page, '11-sesion-cerrada-1100');

// Volver a entrar con el correo y la contraseña nuevos
await click(page, '#cta-signin');
await page.waitForSelector('#f-pass');
const pre = await page.$eval('input#f-email', (e) => e.value);
ok('Entrar: correo prerrellenado', pre === email2, pre);
await page.type('#f-pass', 'nueva123');
await click(page, '#auth-form button[type=submit]');
ok('Entrar con la contraseña nueva', (await toast(page, 'Hola')) === 'Hola, Lucía');
await page.close();

// ---------------- Móvil (400 px) ----------------
page = await newPage(400, 820);
await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
await sleep(500);
ok('400 px: barra lateral compacta', (await page.$eval('aside', (e) => e.getBoundingClientRect().width)) < 60);
await shot(page, '12-inicio-400');
await click(page, 'button[aria-label="Iniciar Flowtime"]');
await page.waitForSelector('#h-flow');
await sleep(2200);
ok('400 px: panel de pares plegado al abrir', !(await page.$('#panel')));
await shot(page, '13-flowtime-400');
await click(page, 'button[aria-label="Intervalos de trabajo y descanso"]');
await sleep(200);
await shot(page, '14-flowtime-pares-400');
await click(page, 'button[aria-label="Terminar y guardar sesión"]');
ok('400 px: Flowtime guardado', (await toast(page, 'Sesión guardada')).startsWith('Sesión guardada:'));
await click(page, 'button.nav-item[title="Pomodoro"]');
await page.waitForSelector('#h-pomo');
await click(page, 'button[aria-label="Comenzar"]');
await sleep(1500);
await shot(page, '15-pomodoro-400');
await click(page, 'button[aria-label="Terminar y guardar sesión"]');
ok('400 px: Pomodoro detenido y guardado', (await toast(page, 'Sesión guardada')).startsWith('Sesión guardada:'));
await click(page, 'button.nav-item[title="Inicio"]');
await sleep(600);
ok('400 px: "Ver todo" con 5 sesiones', (await text(page, '.more')) === 'Ver todo (5)');
await click(page, '.more');
await sleep(300);
ok('400 px: historial completo desplegado', (await page.$$('.ritem')).length === 5);
await shot(page, '16-inicio-historial-400');
await click(page, 'button.nav-item[title="Configuración"]');
await sleep(300);
await shot(page, '17-configuracion-400');
const csv = await page.evaluate(() => fetch('/api/sessions/export').then((r) => r.text()));
ok('Exportar CSV: cabecera y 5 filas', csv.startsWith('modo,inicio,fin') && csv.trim().split(String.fromCharCode(10)).length === 6);
await click(page, '.btn.danger');
ok('Borrar historial pide confirmación', (await text(page, '.btn.danger')) === 'Confirmar');
await click(page, '.btn.danger');
ok('Borrar historial', (await toast(page, 'Historial')) === 'Historial borrado');
await sleep(300);
ok('Historial vacío tras borrar', (await text(page, '[aria-labelledby="d-h"] small')) === '0 sesiones');
await click(page, '#account-btn');
await page.waitForSelector('#acct-menu');
await shot(page, '18-menu-cuenta-400');
await click(page, '#logout');
await page.waitForSelector('.hero');
await click(page, '#cta-signin');
await page.waitForSelector('#f-email');
await shot(page, '19-entrar-400');
await page.close();

// ---------------- Idiomas e inicio de semana ----------------

// Palabras de la interfaz en español que no deben quedar con el inglés activo.
const SPANISH = /\b(Inicio|Configuración|Mi cuenta|Cerrar|Trabajo|trabajo|Descanso|descanso|Historial|historial|Sesión|sesión|sesiones|Empezar|Iniciar|Abrir|Intervalos|Ajustes|Comenzar|Reiniciar|Reanudar|Pausar|Saltar|Menos|Más|Guardar|Guardado|Cancelar|Eliminar|Nombre|Correo|Contraseña|Idioma|Pantalla|Lunes|Domingo|Formato|Segundos|Encadenar|Datos|Borrar|Esta semana|Últimos|Hoy|Ayer|Entrar|Crear cuenta|Acceso|Navegación|en curso|En pausa|en pausa|Sin sesión|Cuenta|Temporizador|Ciclo|Ciclos|Completado|Pendiente|Nuevo intervalo|Ver todo|Ver menos|Cambiar|Actual|Nueva|Aún|todavía|reciente|Notificaciones|Sonido|Volumen|Probar|Avisos|Recordatorio|Desactivado|Omitir|Foco)\b/;

// Texto visible y oculto (incluidas las etiquetas accesibles y la ventana cerrada) salvo las
// opciones del selector de idioma, que muestran cada idioma en su propio nombre.
const leftovers = (page: Page) =>
	page.evaluate((src) => {
		const re = new RegExp(src);
		const found = new Set<string>();
		const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		for (let n = walk.nextNode(); n; n = walk.nextNode()) {
			const el = n.parentElement;
			if (!el || el.closest('option, script, style')) continue;
			const m = (n.textContent ?? '').match(re);
			if (m) found.add(`${m[0]} («${(n.textContent ?? '').trim().slice(0, 40)}»)`);
		}
		for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]')) {
			for (const a of ['aria-label', 'title', 'placeholder']) {
				const m = el.getAttribute(a)?.match(re);
				if (m) found.add(`${m[0]} (${a}="${el.getAttribute(a)}")`);
			}
		}
		return [...found];
	}, SPANISH.source);

const checkEnglish = async (page: Page, where: string) => {
	const left = await leftovers(page);
	ok(`English: sin español en ${where}`, left.length === 0, left.join(', '));
};

// Iniciales y totales esperados de la semana actual, a partir de la API.
const settingsFromApi = (page: Page) => page.evaluate(() => fetch('/api/settings').then((r): Promise<Settings> => r.json()));
const weekFromApi = (page: Page) => page.evaluate(() => fetch('/api/sessions/week').then((r): Promise<Week> => r.json()));
const fmtDur = (secs: number) => {
	if (secs > 0 && secs < 60) return '<1 min';
	const m = Math.round(secs / 60);
	if (m <= 0) return '0 min';
	return [Math.floor(m / 60) ? `${Math.floor(m / 60)} h` : '', m % 60 ? `${m % 60} min` : ''].filter(Boolean).join(' ');
};
const INITIALS = { es: ['D', 'L', 'M', 'X', 'J', 'V', 'S'], en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'] };
const TODAY = { es: 'Hoy', en: 'Today' };

async function checkWeek(page: Page, lang: Settings['lang'], weekStart: Settings['week_start'], tag: string) {
	const nav = await page.$$('button.nav-item');
	await nav[0].click(); // Inicio / Home
	await page.waitForSelector('#h-home');
	await sleep(700);
	const w = await weekFromApi(page);
	const first = new Date(w.days[0].date + 'T12:00:00');
	const firstDay = weekStart === 'mon' ? 1 : 0;
	ok(`${tag}: la API empieza la semana en ${weekStart === 'mon' ? 'lunes' : 'domingo'}`, w.week_start === weekStart && first.getDay() === firstDay, w.days[0].date);
	const expected = w.days.map((d) => (d.today ? TODAY[lang] : INITIALS[lang][new Date(d.date + 'T12:00:00').getDay()]));
	const labels = await page.$$eval('.bcol .blabel', (els) => els.map((e) => e.textContent.trim()));
	ok(`${tag}: orden de los días`, labels.join(' ') === expected.join(' '), labels.join(' '));
	const futures = await page.$$eval('.bcol.future', (els) => els.length);
	ok(`${tag}: días futuros tenues y sin barra`, futures === w.days.filter((d) => d.future).length && !(await page.$('.bcol.future i')), `${futures} futuros`);
	ok(`${tag}: total de la semana`, (await text(page, '.summary strong')) === fmtDur(w.total_seconds), `${await text(page, '.summary strong')} / API ${w.total_seconds} s`);
	ok(`${tag}: texto del resumen`, (await text(page, '.summary span')).endsWith(lang === 'en' ? 'This week' : 'Esta semana'), await text(page, '.summary span'));
	await page.hover('.bcol.today');
	await sleep(200);
	ok(`${tag}: lectura del día de hoy`, (await text(page, '.summary span')).endsWith(TODAY[lang]), await text(page, '.summary span'));
	await page.mouse.move(5, 5);
	await sleep(150);
	return w;
}

async function setWeekStart(page: Page, weekStart: Settings['week_start']) {
	const nav = await page.$$('button.nav-item');
	await nav[3].click(); // Configuración / Settings
	await page.waitForSelector('#pref-lang');
	const radios = await page.$$('[role=radiogroup][aria-labelledby="week-l"] [role=radio]');
	await radios[weekStart === 'mon' ? 0 : 1].click();
	await sleep(500);
}

async function i18nPass(width: number, height: number, tag: string) {
	const page = await newPage(width, height);
	await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
	const em = `idioma${Date.now()}@ejemplo.com`;
	await page.evaluate(async (em) => {
		const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
		await post('/api/auth/signup', { name: 'Iris Prueba', email: em, password: 'secreto1', timezone: 'America/Lima' });
		const end = Date.now() - 60_000;
		await post('/api/sessions', { mode: 'flowtime', started_at: new Date(end - 50 * 60_000).toISOString(), ended_at: new Date(end).toISOString(), work_seconds: 2400, rest_seconds: 600, cycles_completed: 0 });
		await post('/api/sessions', { mode: 'pomodoro', started_at: new Date(end - 120 * 60_000).toISOString(), ended_at: new Date(end - 90 * 60_000).toISOString(), work_seconds: 1500, rest_seconds: 300, cycles_completed: 1 });
	}, em);
	await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
	await sleep(500);
	ok(`${tag}: empieza en español`, (await text(page, '#h-home')) === 'Inicio' && (await page.$eval('html', (e) => e.lang)) === 'es');

	// Cambiar a English en Configuración: inmediato, sin recargar.
	await click(page, 'button.nav-item[title="Configuración"]');
	await page.waitForSelector('#pref-lang');
	const opts = await page.$$eval('#pref-lang option', (els) => els.map((e) => e.value).join(','));
	ok(`${tag}: el selector solo ofrece es y en`, opts === 'es,en', opts);
	await page.evaluate(() => (window.__noReload = true));
	await page.select('#pref-lang', 'en');
	ok(`${tag}: aviso en inglés`, (await toast(page, 'Language')) === 'Language: English');
	ok(`${tag}: cambio sin recargar`, await page.evaluate(() => window.__noReload === true));
	ok(`${tag}: <html lang="en">`, (await page.$eval('html', (e) => e.lang)) === 'en');
	ok(`${tag}: idioma guardado en la cuenta`, (await settingsFromApi(page)).lang === 'en');
	ok(`${tag}: título de Settings`, (await text(page, '#h-set')) === 'Settings');
	await click(page, 'button[aria-controls="pw-form"]');
	await click(page, '#pw-form button[type=submit]');
	ok(`${tag}: error de validación en inglés`, (await text(page, '.err')) === 'Enter your current password');
	await page.type('input[placeholder="Current"]', 'incorrecta');
	await page.type('input[placeholder="New"]', 'nueva123');
	await click(page, '#pw-form button[type=submit]');
	await page.waitForFunction(() => document.querySelector('.err')?.textContent.includes('not correct'), { timeout: 4000 }).catch(() => {});
	ok(`${tag}: error de la API traducido por código`, (await text(page, '.err')) === 'Your current password is not correct');
	await checkEnglish(page, `Settings (${tag})`);
	await shot(page, `30-en-settings-${width}`);
	await click(page, '#pw-form .btn.ghost');

	// Inicio en inglés
	await click(page, 'button.nav-item[title="Home"]');
	await page.waitForSelector('#h-home');
	await sleep(500);
	ok(`${tag}: Home`, (await text(page, '#h-home')) === 'Home');
	ok(`${tag}: historial con Today`, (await page.$$eval('.ritem .rwhen', (els) => els.every((e) => e.textContent.startsWith('Today')))));
	await checkEnglish(page, `Home (${tag})`);
	await shot(page, `31-en-home-${width}`);

	// Flowtime en inglés, con el reloj en marcha y el formulario de par abierto
	await click(page, 'button[aria-label="Start Flowtime"]');
	await page.waitForSelector('#h-flow');
	await sleep(1500);
	if (!(await page.$('#panel'))) await click(page, 'button[aria-label="Work and break intervals"]');
	await click(page, 'button[aria-label="New interval"]');
	await sleep(200);
	ok(`${tag}: Flowtime en marcha con etiquetas en inglés`, !!(await page.$('button[aria-label="Pause work"]')));
	await checkEnglish(page, `Flowtime (${tag})`);
	await shot(page, `32-en-flowtime-${width}`);
	await click(page, 'button[aria-label="Cancel"]');
	await click(page, 'button[aria-label="Finish and save session"]');
	ok(`${tag}: aviso de guardado en inglés`, (await toast(page, 'Session saved')).startsWith('Session saved: '), await toast(page));

	// Pomodoro en inglés
	await click(page, 'button.nav-item[title="Pomodoro"]');
	await page.waitForSelector('#h-pomo');
	await click(page, 'button[aria-label="Start"]');
	await sleep(1200);
	await checkEnglish(page, `Pomodoro (${tag})`);
	await shot(page, `33-en-pomodoro-${width}`);
	await click(page, 'button[aria-label="Pause"]');
	await click(page, 'button.nav-item[title="Home"]');
	await sleep(500);
	ok(`${tag}: tarjeta en pausa en inglés`, (await text(page, '.qcard.on .now')).startsWith('Paused · '));
	await checkEnglish(page, `Home con Pomodoro en pausa (${tag})`);
	await click(page, 'button.nav-item[title="Pomodoro"]');
	await page.waitForSelector('button[aria-label="Finish and save session"]');
	await click(page, 'button[aria-label="Finish and save session"]');
	await toast(page, 'Session saved');

	// Menú de cuenta en inglés
	await click(page, '#account-btn');
	await page.waitForSelector('#acct-menu');
	ok(`${tag}: menú de cuenta en inglés`, (await text(page, '#logout')) === 'Sign out');
	await checkEnglish(page, `menú de cuenta (${tag})`);
	await shot(page, `34-en-menu-${width}`);
	await page.keyboard.press('Escape');

	// Inicio de semana: lunes y domingo, en inglés y en español
	await setWeekStart(page, 'mon');
	const wMon = await checkWeek(page, 'en', 'mon', `${tag} lunes (en)`);
	await shot(page, `35-en-semana-lunes-${width}`);
	await setWeekStart(page, 'sun');
	const wSun = await checkWeek(page, 'en', 'sun', `${tag} domingo (en)`);
	await shot(page, `36-en-semana-domingo-${width}`);
	ok(`${tag}: la semana cambia con el inicio`, wMon.days[0].date !== wSun.days[0].date, `${wMon.days[0].date} / ${wSun.days[0].date}`);

	// CSV en el idioma actual
	const csvEn = await page.evaluate(() => fetch('/api/sessions/export?lang=en').then((r) => r.text()));
	ok(`${tag}: CSV en inglés`, csvEn.startsWith('mode,start,end,work_min,rest_min,cycles'));

	// Volver a español
	const nav = await page.$$('button.nav-item');
	await nav[3].click();
	await page.waitForSelector('#pref-lang');
	await page.select('#pref-lang', 'es');
	ok(`${tag}: vuelta a español`, (await toast(page, 'Idioma')) === 'Idioma: Español' && (await text(page, '#h-set')) === 'Configuración' && (await page.$eval('html', (e) => e.lang)) === 'es');
	await setWeekStart(page, 'mon');
	await checkWeek(page, 'es', 'mon', `${tag} lunes (es)`);
	await shot(page, `37-es-semana-lunes-${width}`);
	await setWeekStart(page, 'sun');
	await checkWeek(page, 'es', 'sun', `${tag} domingo (es)`);
	await shot(page, `38-es-semana-domingo-${width}`);
	const csvEs = await page.evaluate(() => fetch('/api/sessions/export?lang=es').then((r) => r.text()));
	ok(`${tag}: CSV en español`, csvEs.startsWith('modo,inicio,fin,trabajo_min,descanso_min,ciclos'));
	await page.close();
}

await i18nPass(1100, 760, '1100 px');
await i18nPass(400, 820, '400 px');

// Sin sesión: el idioma sale del navegador (inglés si lo pide, si no español).
{
	const ctx = await browser.createBrowserContext();
	const p = await patch(await ctx.newPage());
	await p.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1 });
	await p.emulateTimezone('America/Lima');

	await p.evaluateOnNewDocument(() => {
		Object.defineProperty(navigator, 'language', { get: () => 'en-US' });
	});
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	await sleep(400);
	ok('Sin sesión con navegador en inglés: presentación en inglés', (await text(p, '#hero-h')) === 'Work at your pace. Rest on time.' && (await p.$eval('html', (e) => e.lang)) === 'en');
	await checkEnglish(p, 'presentación sin sesión');
	await click(p, '#cta-signup');
	await p.waitForSelector('#f-name');
	await click(p, '#auth-form button[type=submit]');
	ok('Crear cuenta: validación en inglés', (await text(p, '.err')) === 'Enter your name');
	await checkEnglish(p, 'página Create account');
	await shot(p, '39-en-crear-cuenta-1100');
	await click(p, '#auth-other');
	await p.waitForFunction(() => location.pathname === '/entrar');
	await p.waitForSelector('#f-email');
	await p.type('#f-email', 'nadie@ejemplo.com');
	await p.type('#f-pass', 'malmal1');
	await click(p, '#auth-form button[type=submit]');
	await p.waitForFunction(() => document.querySelector('.err')?.textContent.includes('Wrong'), { timeout: 5000 }).catch(() => {});
	ok('Entrar: error de la API (invalid_credentials) en inglés', (await text(p, '.err')) === 'Wrong email or password');
	await checkEnglish(p, 'página Sign in');
	await shot(p, '40-en-entrar-1100');
	await p.setViewport({ width: 400, height: 820 });
	await sleep(300);
	await shot(p, '41-en-entrar-400');
	await ctx.close();
}

// ---------------- Datos de ejemplo (historial de la maqueta) ----------------
if (process.env.DEMO) {
	page = await newPage(1100, 760);
	await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
	const r = await page.evaluate(() =>
		fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'nora@ejemplo.com', password: 'flowtime' }) }).then((r) => r.status)
	);
	ok('Demo: login de nora@ejemplo.com', r === 200);
	await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
	await sleep(600);
	await page.evaluate(() => fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ start_view: 'home', lang: 'es' }) }));
	const nav = await page.$$('button.nav-item');
	await nav[0].click();
	await sleep(600);
	ok('Demo: Ver todo (10)', (await text(page, '.more')) === 'Ver todo (10)', await text(page, '.more'));
	await setWeekStart(page, 'mon');
	await checkWeek(page, 'es', 'mon', 'Demo lunes');
	await shot(page, '20-demo-inicio-1100');
	await setWeekStart(page, 'sun');
	await checkWeek(page, 'es', 'sun', 'Demo domingo');
	await shot(page, '42-demo-semana-domingo-1100');
	await page.setViewport({ width: 400, height: 820 });
	await sleep(400);
	await shot(page, '21-demo-inicio-400');
	await setWeekStart(page, 'mon');
	await checkWeek(page, 'es', 'mon', 'Demo lunes 400 px');
	await shot(page, '43-demo-semana-lunes-400');
	await page.close();
}

// ---------------- Pantallas grandes y pequeñas: alto completo y sin desbordes ----------------
// Con la demo si DEMO está puesto (si no, con una cuenta nueva). Capturas 50-…: sin sesión en
// curso; 51-…: con Flowtime en marcha y Pomodoro empezado; 52-…: página Entrar; 53-…: menú Mi cuenta.
{
	const SIZES = [[1366, 768], [1920, 1080], [2560, 1440], [1100, 760], [400, 820]];
	const VIEWS = [['inicio', '/inicio'], ['flowtime', '/flowtime'], ['pomodoro', '/pomodoro'], ['configuracion', '/configuracion']];
	// Mide la página: desborde horizontal, alto de la app, barra lateral y anillos.
	const measure = (p: Page) =>
		p.evaluate(() => {
			const de = document.documentElement;
			const cw = de.clientWidth;
			const out = [...document.querySelectorAll('.app *')].filter((e) => {
				if (!e.getClientRects().length || e.closest('.sr, .label')) return false;
				const r = e.getBoundingClientRect();
				return r.right > cw + 0.5 || r.left < -0.5;
			});
			const app = window.requireElement('.app').getBoundingClientRect();
			const aside = window.requireElement('aside').getBoundingClientRect();
			const acc = window.requireElement('#account-btn').getBoundingClientRect();
			const dials = [...document.querySelectorAll('.dial, .pdial')].map((d) => d.getBoundingClientRect());
			return {
				overflowX: de.scrollWidth - cw,
				out: out.slice(0, 3).map((e) => e.className || e.tagName),
				appH: app.height,
				asideH: aside.height,
				accGap: innerHeight - acc.bottom,
				ih: innerHeight,
				dials: dials.map((r) => [Math.round(r.width), Math.round(r.height)])
			};
		});
	const checkSize = async (p: Page, tag: string) => {
		const m = await measure(p);
		ok(`${tag}: sin desborde horizontal`, m.overflowX <= 0 && !m.out.length, m.out.length ? m.out.join(', ') : `${m.overflowX}px`);
		ok(`${tag}: la app ocupa el alto`, m.appH >= m.ih - 0.5 && Math.abs(m.asideH - m.ih) < 1 && m.accGap >= 0 && m.accGap < 24, `app ${m.appH}, barra ${m.asideH}, ventana ${m.ih}`);
		if (m.dials.length) ok(`${tag}: anillos redondos`, m.dials.every(([w, h]) => w > 0 && Math.abs(w - h) <= 1), JSON.stringify(m.dials));
		return m;
	};

	const ctx = await browser.createBrowserContext();
	const p = await patch(await ctx.newPage());
	await p.emulateTimezone('America/Lima');

	await p.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });

	// Página Entrar sin sesión, a cada tamaño: sin desbordes horizontales.
	await p.goto(BASE + '/entrar', { waitUntil: 'networkidle0' });
	for (const [w, h] of SIZES) {
		await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
		await sleep(250);
		const ox = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
		ok(`Entrar ${w}×${h}: sin desborde horizontal`, ox <= 0, `${ox}px`);
		await shot(p, `52-entrar-${w}x${h}`);
	}

	const body = process.env.DEMO
		? { url: '/api/auth/login', data: { email: 'nora@ejemplo.com', password: 'flowtime' } }
		: { url: '/api/auth/signup', data: { name: 'Pantallas', email: `pantallas${Date.now()}@ejemplo.com`, password: 'secreto1', timezone: 'America/Lima' } };
	const st = await p.evaluate(
		(b) => fetch(b.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b.data) }).then((r) => r.status),
		body
	);
	ok('Tamaños: sesión iniciada', st === 200 || st === 201, String(st));

	const pass = async (prefix: string, label: string) => {
		for (const [w, h] of SIZES) {
			await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
			for (const [name, path] of VIEWS) {
				await p.goto(BASE + path, { waitUntil: 'networkidle0' });
				await sleep(450);
				await checkSize(p, `${name} ${label} ${w}×${h}`);
				await shot(p, `${prefix}-${name}-${w}x${h}`);
			}
		}
	};
	await pass('50', 'sin sesión en curso');

	// Con Flowtime (trabajo) y Pomodoro en marcha.
	await p.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	// Pomodoro primero (queda en pausa al arrancar Flowtime) y Flowtime después, en marcha.
	await click(p, 'button[aria-label="Iniciar Pomodoro"]');
	await p.waitForSelector('#h-pomo');
	await sleep(2200);
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	await click(p, 'button[aria-label="Iniciar Flowtime"]');
	await p.waitForSelector('#h-flow');
	await sleep(2200);
	await pass('51', 'en curso');

	// Menú Mi cuenta.
	for (const [w, h] of SIZES) {
		await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
		await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
		await click(p, '#account-btn');
		await p.waitForSelector('#acct-menu');
		await checkSize(p, `menú Mi cuenta ${w}×${h}`);
		await shot(p, `53-menu-${w}x${h}`);
	}
	// Al cerrar el contexto se descartan las sesiones en curso (no se guarda nada en el historial).
	await ctx.close();
}

// ---------------- Tipografía, transiciones y continuidad de los relojes ----------------
{
	const ctx = await browser.createBrowserContext();
	const p = await patch(await ctx.newPage());
	await p.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });

	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	await p.evaluate((em) => fetch('/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Tipo', email: em, password: 'secreto1', timezone: 'America/Lima' }) }), `tipo${Date.now()}@ejemplo.com`);
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	const font = await p.evaluate(async () => {
		await document.fonts.ready;
		return { ok: document.fonts.check('300 16px "Geist Variable"'), family: getComputedStyle(document.body).fontFamily };
	});
	ok('Tipografía: Geist cargada (document.fonts.check)', font.ok && font.family.includes('Geist'), font.family);
	ok('Transiciones: el contenido tiene view-transition-name', (await p.$eval('.view', (e) => getComputedStyle(e).viewTransitionName)) === 'view');
	const ind = () => p.$eval('.nav-ind', (e) => {
		const style = getComputedStyle(e);
		return { i: style.getPropertyValue('--i').trim(), tr: style.transitionProperty };
	});
	const i0 = await ind();
	await click(p, 'button[aria-label="Iniciar Flowtime"]');
	await p.waitForSelector('#h-flow');
	await sleep(1300);
	const i1 = await ind();
	ok('Barra lateral: el indicador se desplaza a la sección activa', i0.i === '0' && i1.i === '1' && i1.tr.includes('translate'), `${i0.i} → ${i1.i} (${i1.tr})`);
	const before = await text(p, '.clock.work .time');
	await click(p, 'button.nav-item[title="Inicio"]');
	await p.waitForSelector('#h-home');
	await sleep(300);
	await click(p, 'button.nav-item[title="Flowtime"]');
	await p.waitForSelector('#h-flow');
	await sleep(1100);
	const after = await text(p, '.clock.work .time');
	ok('Cambio de vista: el reloj sigue descontando sin reiniciarse', after < before && !!(await p.$('.clock.work.on')), `${before} → ${after}`);
	// Con "reducir movimiento" la navegación no crea ninguna View Transition.
	await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
	await p.evaluate(() => {
		window.__vt = 0;
		const o = document.startViewTransition?.bind(document);
		if (o) document.startViewTransition = (cb) => {
			window.__vt++;
			return o(cb);
		};
	});
	await click(p, 'button.nav-item[title="Pomodoro"]');
	await p.waitForSelector('#h-pomo');
	ok('Reducir movimiento: cambio de vista inmediato', (await p.evaluate(() => window.__vt)) === 0);
	await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
	await click(p, 'button.nav-item[title="Inicio"]');
	await p.waitForSelector('#h-home');
	ok('Sin reducir movimiento: el cambio de vista usa View Transitions', (await p.evaluate(() => window.__vt)) === 1);
	await ctx.close();
}

// ---------------- Texto a tamaño base y notificaciones ----------------
{
	const ctx = await browser.createBrowserContext();
	const p = await patch(await ctx.newPage());

	p.on('console', (m) => m.type() === 'error' && errors.push(`[console] ${m.text()}`));
	await p.emulateTimezone('America/Lima');
	// Notification API simulada (en headless no hay permisos reales). El permiso y la
	// "pestaña oculta" viven en sessionStorage para sobrevivir a las recargas; cada página
	// registra en window.__notes las notificaciones que muestra (API directa o service worker).
	await p.evaluateOnNewDocument(() => {
		window.__notes = [];
		window.__asked = 0;
		class FakeNotification {
			constructor(title: string, opts?: NotificationOptions) {
				window.__notes.push({ title, body: opts?.body, via: 'api' });
			}
			close() {}
			static get permission() {
				return sessionStorage.getItem('perm') ?? 'default';
			}
			static async requestPermission() {
				window.__asked++;
				sessionStorage.setItem('perm', 'granted');
				return 'granted';
			}
		}
		Object.defineProperty(window, 'Notification', { configurable: true, value: FakeNotification });
		if (window.ServiceWorkerRegistration) {
			ServiceWorkerRegistration.prototype.showNotification = function (title, opts) {
				window.__notes.push({ title, body: opts?.body, via: 'sw' });
				return Promise.resolve();
			};
		}
		Object.defineProperty(Document.prototype, 'visibilityState', {
			configurable: true,
			get: () => (sessionStorage.getItem('hidden') ? 'hidden' : 'visible')
		});
	});
	await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	const nmail = `notif${Date.now()}@ejemplo.com`;
	const st = await p.evaluate(
		(email) =>
			fetch('/api/auth/signup', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: 'Iris', email, password: 'secreto1', timezone: 'America/Lima' })
			}).then((r) => r.status),
		nmail
	);
	ok('Notificaciones: cuenta de prueba creada', st === 201 || st === 200, String(st));

	// 1. El texto no crece con la ventana; el diseño sí.
	const measure = async (w: number, h: number) => {
		await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
		await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
		await sleep(300);
		const home = await p.evaluate(() => {
			const fs = (sel: string) => getComputedStyle(window.requireElement(sel)).fontSize;
			return {
				body: fs('body'),
				h1: fs('main h1'),
				nav: fs('.nav-item'),
				section: fs('.panel-head h2'),
				side: window.requireElement('.quick').getBoundingClientRect().width,
				tile: window.requireElement('.qcard > .tile').getBoundingClientRect().width
			};
		});
		await p.goto(BASE + '/flowtime', { waitUntil: 'networkidle0' });
		await sleep(300);
		const clock = await p.evaluate(() => {
			const t = window.requireElement('.clock.work .time');
			return { fs: parseFloat(getComputedStyle(t).fontSize), dial: window.requireElement('.clock.work .dial').getBoundingClientRect().width };
		});
		return { ...home, clock };
	};
	const m1280 = await measure(1280, 800);
	const m1920 = await measure(1920, 1080);
	ok(
		'Escala: el tamaño de fuente del cuerpo es igual a 1280 y 1920 px',
		m1280.body === m1920.body && m1280.body === '13px',
		`${m1280.body} / ${m1920.body}`
	);
	ok(
		'Escala: títulos, navegación y secciones no crecen',
		m1280.h1 === m1920.h1 && m1280.nav === m1920.nav && m1280.section === m1920.section,
		`h1 ${m1280.h1}/${m1920.h1}, nav ${m1280.nav}/${m1920.nav}, sección ${m1280.section}/${m1920.section}`
	);
	ok(
		'Escala: los anchos de layout crecen de 1280 a 1920 px',
		m1920.side > m1280.side * 1.15 && m1920.tile > m1280.tile * 1.1,
		`columna ${m1280.side.toFixed(0)} → ${m1920.side.toFixed(0)}, casilla ${m1280.tile.toFixed(0)} → ${m1920.tile.toFixed(0)}`
	);
	const r1 = m1280.clock.fs / m1280.clock.dial;
	const r2 = m1920.clock.fs / m1920.clock.dial;
	ok(
		'Escala: la cifra del reloj sigue proporcional a su anillo',
		m1920.clock.dial > m1280.clock.dial && Math.abs(r1 - r2) < 0.005,
		`${m1280.clock.fs.toFixed(1)}px/${m1280.clock.dial.toFixed(0)} → ${m1920.clock.fs.toFixed(1)}px/${m1920.clock.dial.toFixed(0)}`
	);

	// 2. Sección Notificaciones: valores por defecto, permiso solo al activar, persistencia.
	await p.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
	await p.goto(BASE + '/configuracion', { waitUntil: 'networkidle0' });
	await p.waitForSelector('#n-h');
	const getSettings = () => settingsFromApi(p);
	const ui = () =>
		p.evaluate(() => ({
			title: window.requireElement('#n-h').textContent.trim(),
			system: window.requireElement<HTMLInputElement>('#n-system').checked,
			sound: window.requireElement<HTMLInputElement>('#n-sound').checked,
			pomo: window.requireElement<HTMLInputElement>('#n-pomo').checked,
			flow: window.requireElement<HTMLInputElement>('#n-flow').checked,
			remind: window.requireElement<HTMLSelectElement>('#n-remind').value,
			vol: document.querySelector<HTMLInputElement>('#n-vol')?.value ?? null,
			perm: window.requireElement<HTMLElement>('#perm-state').dataset.perm,
			permText: window.requireElement<HTMLElement>('#perm-state').textContent.trim(),
			asked: window.__asked
		}));
	const d = await ui();
	ok(
		'Notificaciones: sección con los valores por defecto',
		d.title === 'Notificaciones' && !d.system && d.sound && d.pomo && d.flow && d.remind === '0' && d.vol === '60',
		JSON.stringify(d)
	);
	ok('Notificaciones: no se pide permiso al cargar', d.asked === 0 && d.perm === 'default', `${d.asked} · ${d.permText}`);
	await click(p, '#n-system');
	await p.waitForFunction(() => window.requireElement<HTMLElement>('#perm-state').dataset.perm === 'granted');
	// El volumen se cambia antes de apagar el sonido: con Sonido apagado no se muestra.
	await p.$eval('input#n-vol', (e) => {
		e.value = '35';
		e.dispatchEvent(new Event('input', { bubbles: true }));
		e.dispatchEvent(new Event('change', { bubbles: true }));
	});
	await sleep(300);
	await click(p, '#n-sound');
	await click(p, '#n-flow');
	await p.select('#n-remind', '50');
	await sleep(800);
	const a = await ui();
	ok('Notificaciones: el permiso se pide al activar la opción', a.asked === 1 && a.system && a.perm === 'granted', `${a.asked} · ${a.permText}`);
	await shot(p, '70-notificaciones-configuracion-1920');
	await p.reload({ waitUntil: 'networkidle0' });
	await p.waitForSelector('#n-h');
	await sleep(300);
	const b = await ui();
	const sv = await getSettings();
	ok(
		'Notificaciones: las opciones persisten tras recargar',
		b.system && !b.sound && b.pomo && !b.flow && b.remind === '50' && b.vol === null,
		JSON.stringify(b)
	);
	ok(
		'Notificaciones: guardadas en la API',
		sv.notify_system && !sv.notify_sound && !sv.notify_flow && sv.break_reminder_min === 50 && sv.sound_volume === 35 && sv.notify_pomo,
		JSON.stringify(sv)
	);

	// 3. Cambio de idioma inmediato en esas cadenas (y pila de avisos: sin duplicados, máx. 3).
	for (const v of ['flow', 'pomo', 'home', 'flow']) {
		await p.select('#pref-start', v);
		await sleep(120);
	}
	const stack = await p.$$eval('.toast .toast-msg', (els) => els.map((e) => e.textContent.trim()));
	ok('Avisos: sin duplicados', stack.length === 3 && new Set(stack).size === 3, JSON.stringify(stack));
	await p.select('#pref-lang', 'en');
	await p.waitForFunction(() => window.requireElement('#n-h').textContent.trim() === 'Notifications');
	const stack2 = await p.$$eval('.toast', (els) => els.length);
	ok('Avisos: como mucho 3 a la vez', stack2 === 3, String(stack2));
	const en = await p.evaluate(() => ({
		title: window.requireElement('#n-h').textContent.trim(),
		rows: [...document.querySelectorAll('[aria-labelledby="n-h"] .row-l')].map((e) => e.textContent.trim()),
		off: window.requireElement('#n-remind option[value="0"]').textContent.trim(),
		m50: window.requireElement('#n-remind option[value="50"]').textContent.trim(),
		perm: window.requireElement<HTMLElement>('#perm-state').textContent.trim(),
		// Los avisos visibles también siguen el idioma.
		toasts: [...document.querySelectorAll('.toast .toast-msg')].map((e) => e.textContent.trim())
	}));
	ok(
		'Idioma: la sección Notificaciones cambia a inglés al instante',
		en.title === 'Notifications' && en.rows[0].startsWith('System notifications') && en.rows.some((r) => r.startsWith('Break reminder')) && en.off === 'Off' && en.m50 === '50 min' && en.perm.startsWith('Allowed'),
		JSON.stringify(en)
	);
	ok('Idioma: sin texto en español en la sección ni en los avisos visibles', !SPANISH.test(en.rows.join(' ') + en.perm) && !/Desactivado|Probar|Sonido|Volumen|Avisos|Se abrir/.test(JSON.stringify(en)), JSON.stringify(en.rows) + ' ' + JSON.stringify(en.toasts));
	await p.select('#pref-lang', 'es');
	await p.waitForFunction(() => window.requireElement('#n-h').textContent.trim() === 'Notificaciones');
	ok('Idioma: vuelta a español en Notificaciones', (await p.$eval('#n-remind option[value="0"]', (e) => e.textContent.trim())) === 'Desactivado');

	// 4. Fin de fase de Pomodoro con duraciones cortas: el estado del reloj se prepara en
	// localStorage (el mínimo configurable es 5 min) con 3 s de foco por delante.
	const shortPomo = (ms: number) =>
		p.evaluate((ms) => {
			const t = Date.now();
			localStorage.setItem(
				'flowtime.timers',
				JSON.stringify({
					v: 1,
					flow: { active: null, since: 0, totals: { work: 0, rest: 0 }, start: 0 },
					pomo: { phase: 'work', cycle: 1, len: ms, left: ms, running: true, endAt: t + ms, workDone: 0, restDone: 0, cyclesDone: 0, start: t, done: false }
				})
			);
		}, ms);
	await shortPomo(3000);
	await p.goto(BASE + '/pomodoro', { waitUntil: 'networkidle0' });
	await p.waitForSelector('.toast.phase', { timeout: 8000 });
	await sleep(300);
	const ph = await p.evaluate(() => {
		const t = window.requireElement('.toast.phase');
		return {
			msg: window.requireElement('.toast-msg', t).textContent.replace(/\s+/g, ' ').trim(),
			live: t.closest('ol')?.getAttribute('aria-live'),
			actions: [...t.querySelectorAll('.toast-acts button')].map((b) => b.textContent.trim()),
			phase: window.requireElement('.stage .phase').textContent.trim(),
			notes: window.__notes.length
		};
	});
	ok('Pomodoro: aviso al terminar el foco', ph.msg.startsWith('Foco terminado') && ph.msg.includes('Empieza el descanso') && ph.phase === 'Descanso', JSON.stringify(ph));
	ok('Pomodoro: el fin de fase se anuncia con aria-live="assertive"', ph.live === 'assertive');
	ok('Pomodoro: con la pestaña visible no hay notificación del sistema', ph.notes === 0, String(ph.notes));
	await shot(p, '70-toast-fin-de-fase-1920');
	await p.screenshot({ path: `${OUT}/70-toast-fin-de-fase-recorte.png`, clip: { x: 667, y: 900, width: 800, height: 180 } });
	await click(p, '.toast.phase .toast-acts button');
	await sleep(300);
	ok('Pomodoro: la acción Omitir del aviso salta el descanso', ph.actions.includes('Omitir') && (await text(p, '.stage .phase')) === 'Trabajo' && !(await p.$('.toast.phase')));

	// Pestaña oculta: además del toast sale la notificación del sistema (y solo una vez).
	await p.evaluate(() => sessionStorage.setItem('hidden', '1'));
	await shortPomo(2500);
	await p.goto(BASE + '/pomodoro', { waitUntil: 'networkidle0' });
	await p.waitForSelector('.toast.phase', { timeout: 8000 });
	await sleep(800);
	const notes = await p.evaluate(() => window.__notes);
	ok('Pomodoro: con la pestaña oculta sale una notificación del sistema', notes.length === 1 && notes[0].title === 'Foco terminado', JSON.stringify(notes));
	// Al recargar (o volver a la pestaña) el aviso ya dado no se repite.
	await p.evaluate(() => sessionStorage.removeItem('hidden'));
	await p.reload({ waitUntil: 'networkidle0' });
	await sleep(1500);
	const again = await p.evaluate(() => ({ notes: window.__notes.length, toast: !!document.querySelector('.toast.phase') }));
	ok('Pomodoro: un aviso vencido no se repite tras recargar', again.notes === 0 && !again.toast, JSON.stringify(again));

	// 5. Flowtime: aviso al llegar al descanso del par (90/30 por defecto) y recordatorio de
	// pausa tras 50 min de trabajo continuo, preparados a 2 s de cumplirse.
	await p.evaluate(() =>
		fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notify_flow: true }) })
	);
	const shortFlow = (active: 'work' | 'rest', totals: { work: number; rest: number }, sinceAgo: number) =>
		p.evaluate(
			(active, totals, sinceAgo) => {
				const t = Date.now();
				localStorage.setItem(
					'flowtime.timers',
					JSON.stringify({
						v: 1,
						flow: { active, since: t - sinceAgo, totals, start: t - 3600000 },
						pomo: { phase: 'work', cycle: 1, len: 1500000, left: 1500000, running: false, endAt: 0, workDone: 0, restDone: 0, cyclesDone: 0, start: 0, done: false }
					})
				);
			},
			active,
			totals,
			sinceAgo
		);
	await shortFlow('rest', { work: 3000000, rest: 30 * 60000 - 2000 }, 0);
	await p.goto(BASE + '/flowtime', { waitUntil: 'networkidle0' });
	await p.waitForSelector('.toast.phase', { timeout: 8000 });
	const fr = await p.$eval('.toast.phase', (t) => ({ msg: window.requireElement('.toast-msg', t).textContent.replace(/\s+/g, ' ').trim(), act: t.querySelector('.toast-acts button')?.textContent.trim() }));
	ok('Flowtime: aviso al cumplir el descanso sugerido del par', fr.msg.startsWith('Descanso completado: 30 min') && fr.act === 'Volver al trabajo', JSON.stringify(fr));
	await click(p, '.toast.phase .toast-acts button');
	await sleep(300);
	ok('Flowtime: la acción del aviso vuelve al trabajo', !!(await p.$('.clock.work.on')));
	await shortFlow('work', { work: 0, rest: 0 }, 50 * 60000 - 2000);
	await p.goto(BASE + '/flowtime', { waitUntil: 'networkidle0' });
	await p.waitForSelector('.toast.phase', { timeout: 8000 });
	const rm = await p.$eval('.toast.phase .toast-msg', (e) => e.textContent.replace(/\s+/g, ' ').trim());
	ok('Flowtime: recordatorio de pausa tras 50 min de trabajo continuo', rm.startsWith('Llevas 50 min trabajando'), rm);
	await p.evaluate(() => localStorage.removeItem('flowtime.timers'));
	await ctx.close();
}

// ---------------- Barra lateral a toda la altura y opciones de sonido ----------------
// Capturas 80-…. AudioContext se simula (siempre "running"); lo que suena se registra en
// window.__sounds a partir del evento flowtime:sound que emite la app al tocar un tono.
{
	const ctx = await browser.createBrowserContext();
	const p = await patch(await ctx.newPage());

	p.on('console', (m) => m.type() === 'error' && errors.push(`[console] ${m.text()}`));
	await p.emulateTimezone('America/Lima');
	await p.evaluateOnNewDocument(() => {
		window.__sounds = [];
		window.__ctx = 0;
		addEventListener('flowtime:sound', (e) => window.__sounds.push(e.detail));
		const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
		const node = () => ({ connect: <T>(n: T) => n, disconnect() {} });
		class FakeAudioContext {
			constructor() {
				window.__ctx++;
			}
			state = 'running';
			destination = node();
			get currentTime() {
				return performance.now() / 1000;
			}
			resume() {
				return Promise.resolve();
			}
			createGain() {
				return { ...node(), gain: param() };
			}
			createOscillator() {
				return { ...node(), type: 'sine', frequency: param(), start() {}, stop() {} };
			}
		}
		Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
	});
	await p.setViewport({ width: 1440, height: 800, deviceScaleFactor: 1 });
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	const smail = `sonido${Date.now()}@ejemplo.com`;
	const st = await p.evaluate(
		(email) =>
			fetch('/api/auth/signup', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: 'Olga', email, password: 'secreto1', timezone: 'America/Lima' })
			}).then((r) => r.status),
		smail
	);
	ok('Sonidos: cuenta de prueba creada', st === 201 || st === 200, String(st));

	// 1. Barra lateral con scroll: cubre de 0 al alto de la ventana y Mi cuenta sigue abajo.
	const sidebarAfterScroll = async (w: number, h: number) => {
		await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
		await p.goto(BASE + '/configuracion', { waitUntil: 'networkidle0' });
		await p.waitForSelector('#n-h');
		await sleep(300);
		await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await sleep(300);
		return p.evaluate(() => {
			const a = window.requireElement('aside').getBoundingClientRect();
			const acc = window.requireElement('#account-btn');
			const r = acc.getBoundingClientRect();
			const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
			// Elementos con scroll propio (además del documento): no debe haber ninguno.
			const scrollers = [...document.querySelectorAll('body, body *')].filter((e) => {
				const s = getComputedStyle(e);
				return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1;
			});
			return {
				scrollY: Math.round(scrollY),
				top: a.top,
				bottom: a.bottom,
				ih: innerHeight,
				accBottom: r.bottom,
				accVisible: !!hit && acc.contains(hit),
				scrollers: scrollers.map((e) => e.className || e.tagName),
				docScroll: document.documentElement.scrollHeight > innerHeight
			};
		});
	};
	for (const [w, h] of [[1440, 800], [1920, 1080], [400, 820]]) {
		const m = await sidebarAfterScroll(w, h);
		ok(
			`Barra lateral ${w}×${h}: tras hacer scroll cubre de 0 al alto de la ventana`,
			m.scrollY > 0 && Math.abs(m.top) < 1 && Math.abs(m.bottom - m.ih) < 1,
			`scroll ${m.scrollY}, barra ${m.top.toFixed(1)}–${m.bottom.toFixed(1)}, ventana ${m.ih}`
		);
		ok(
			`Barra lateral ${w}×${h}: Mi cuenta sigue visible abajo`,
			m.accVisible && m.accBottom <= m.ih && m.ih - m.accBottom < 40,
			`Mi cuenta termina a ${m.accBottom.toFixed(1)} de ${m.ih}`
		);
		ok(`Barra lateral ${w}×${h}: una sola barra de scroll (la del documento)`, m.docScroll && !m.scrollers.length, JSON.stringify(m.scrollers));
		if (w !== 400) await p.screenshot({ path: `${OUT}/80-configuracion-scroll-${w}.png` });
	}

	// 2. Sonido: un solo selector de tono para todos los avisos, con Probar al lado.
	await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
	await p.goto(BASE + '/configuracion', { waitUntil: 'networkidle0' });
	await p.waitForSelector('#n-sounds');
	const soundsUi = () =>
		p.evaluate(() => {
			const box = document.querySelector('#n-sounds');
			const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
			return {
				shown: !!box && !!box.getClientRects().length,
				selects: document.querySelectorAll('[aria-labelledby="n-h"] select').length,
				tone: q<HTMLSelectElement>('#n-tone')?.value ?? null,
				toneLabel: q('label[for="n-tone"]')?.textContent.trim() ?? null,
				options: [...document.querySelectorAll<HTMLOptionElement>('#n-tone option')].map((o) => [o.value, o.textContent.trim()]),
				repeat: [...document.querySelectorAll('#n-repeat button')].map((b) => b.getAttribute('aria-checked')),
				repeatLabel: q('#n-repeat-l')?.textContent.trim() ?? null,
				repeatNames: [...document.querySelectorAll('#n-repeat button')].map((b) => b.getAttribute('aria-label')),
				vol: q<HTMLInputElement>('#n-vol')?.value ?? null,
				volLabel: q('label[for="n-vol"]')?.textContent.trim() ?? null,
				test: q('#n-test')?.textContent.trim() ?? null,
				testTitle: q('#n-test')?.title ?? null,
				// Controles de sonido que se pueden enfocar (con el sonido apagado no debe quedar ninguno).
				focusable: [...document.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>('#n-tone, #n-test, #n-repeat button, #n-vol')].filter((e) => e.getClientRects().length && !e.disabled).length
			};
		});
	const TONE_IDS = 'bell,soft,digital,wood,glass,gong,bubble,harp,marimba,pulse,breeze,zen';
	const notificationShot = async (options: { path: string }) => {
		const section = await p.$('section[aria-labelledby="n-h"]');
		assert.ok(section);
		await section.screenshot(options);
	};
	const s0 = await soundsUi();
	ok(
		'Sonido: un único selector de tono (Campana por defecto) con Probar al lado',
		s0.shown && s0.selects === 2 && s0.tone === 'bell' && !!s0.toneLabel?.startsWith('Tono') && s0.test === 'Probar',
		JSON.stringify({ selects: s0.selects, tone: s0.tone, label: s0.toneLabel, test: s0.test })
	);
	ok(
		'Sonido: catálogo de 12 tonos con nombre en español',
		s0.options.map(([v]) => v).join() === TONE_IDS &&
			s0.options.map(([, t]) => t).join() === 'Campana,Suave,Digital,Madera,Cristal,Gong,Burbuja,Arpa,Marimba,Pulso,Brisa,Zen',
		JSON.stringify(s0.options)
	);
	ok('Repeticiones: 1 por defecto', s0.repeat.join() === 'true,false,false', JSON.stringify(s0.repeat));
	const apiDefaults = await settingsFromApi(p);
	ok(
		'Sonido: valores por defecto en la API (un solo campo de tono)',
		apiDefaults.sound_tone === 'bell' && apiDefaults.sound_repeat === 1 && !('sound_focus_end' in apiDefaults),
		JSON.stringify({ tone: apiDefaults.sound_tone, repeat: apiDefaults.sound_repeat })
	);
	await p.$eval('section[aria-labelledby="n-h"]', (e) => e.scrollIntoView({ block: 'start' }));
	await sleep(300);
	await notificationShot({ path: `${OUT}/80-sonidos-1440.png` });

	// Cambios: tono (se escucha al elegirlo), repeticiones y Probar.
	const lastSound = () => p.evaluate(() => window.__sounds.at(-1) ?? null);
	await p.select('#n-tone', 'marimba');
	await sleep(150);
	const afterSelect = await lastSound();
	ok('Sonido: al elegir un tono se escucha una vez', afterSelect?.tone === 'marimba' && afterSelect.times === 1, JSON.stringify(afterSelect));
	await click(p, '#n-repeat button:nth-child(3)');
	await sleep(200);
	const s1 = await soundsUi();
	ok('Repeticiones: se marca 3× y Probar lo indica', s1.repeat.join() === 'false,false,true' && s1.testTitle === 'Escuchar Marimba (3 veces)', `${s1.repeat} · ${s1.testTitle}`);
	const n0 = await p.evaluate(() => window.__sounds.length);
	await click(p, '#n-test');
	await sleep(150);
	const test = await lastSound();
	ok(
		'Probar: reproduce el tono elegido con las repeticiones',
		(await p.evaluate(() => window.__sounds.length)) === n0 + 1 && test?.tone === 'marimba' && test.times === 3,
		JSON.stringify(test)
	);
	// Varios cambios seguidos no se pisan (el último gana en la interfaz y en la API).
	await p.select('#n-tone', 'zen');
	await click(p, '#n-repeat button:nth-child(2)');
	await p.select('#n-tone', 'harp');
	await sleep(800);
	await p.reload({ waitUntil: 'networkidle0' });
	await p.waitForSelector('#n-sounds');
	await sleep(300);
	const s2 = await soundsUi();
	const api2 = await settingsFromApi(p);
	ok('Sonido: el tono y las repeticiones persisten tras recargar', s2.tone === 'harp' && s2.repeat.join() === 'false,true,false', `${s2.tone} · ${s2.repeat}`);
	ok('Sonido: guardados en la API', api2.sound_tone === 'harp' && api2.sound_repeat === 2, JSON.stringify({ tone: api2.sound_tone, repeat: api2.sound_repeat }));
	const bad = await p.evaluate(async () => {
		const patch = async (b: Record<string, unknown>) => {
			const r = await fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
			const error: { code: string } = await r.json();
			return [r.status, error.code] as const;
		};
		return { tone: await patch({ sound_tone: 'trompeta' }), repeat: await patch({ sound_repeat: 4 }) };
	});
	ok('Sonido: la API rechaza tonos y repeticiones no válidos', bad.tone.join() === '400,invalid_sound_tone' && bad.repeat.join() === '400,sound_repeat_range', JSON.stringify(bad));

	// 3. Con el sonido apagado, tono, repeticiones y volumen no se muestran ni se pueden enfocar.
	await click(p, '#n-sound');
	await sleep(400);
	const s3 = await soundsUi();
	ok('Sonido apagado: tono, repeticiones y volumen se ocultan', !s3.shown && s3.tone === null && s3.vol === null && s3.focusable === 0, JSON.stringify({ shown: s3.shown, focusable: s3.focusable }));
	await notificationShot({ path: `${OUT}/80-sonidos-apagado-1440.png` });
	await click(p, '#n-sound');
	await p.waitForSelector('#n-sounds');
	const s3b = await soundsUi();
	ok('Sonido encendido: vuelven con los valores guardados', s3b.shown && s3b.tone === 'harp' && s3b.repeat.join() === 'false,true,false' && s3b.focusable > 0, JSON.stringify({ tone: s3b.tone, repeat: s3b.repeat }));

	// 4. Cadenas en inglés.
	await p.select('#pref-lang', 'en');
	await p.waitForFunction(() => window.requireElement('#n-h').textContent.trim() === 'Notifications');
	const s4 = await soundsUi();
	const allText = await p.$eval('#n-sounds', (box) =>
		[box.textContent, ...[...box.querySelectorAll<HTMLElement>('[aria-label],[title]')].flatMap((e) => [e.getAttribute('aria-label') ?? '', e.title ?? ''])].join(' ')
	);
	ok(
		'Idioma: tono, repeticiones y volumen en inglés',
		s4.toneLabel === 'ToneThe same for every alert' &&
			s4.options.map(([, t]) => t).join() === 'Bell,Soft,Digital,Wood,Glass,Gong,Bubble,Harp,Marimba,Pulse,Breeze,Zen' &&
			s4.repeatLabel === 'Repetitions' &&
			s4.repeatNames.join() === 'Once,Twice,3 times' &&
			s4.volLabel === 'Volume' &&
			s4.test === 'Test' &&
			s4.testTitle === 'Listen to Harp (2 times)',
		JSON.stringify(s4)
	);
	ok(
		'Idioma: sin texto en español en las opciones de sonido',
		!SPANISH.test(allText) && !/Campana|Suave|Madera|Cristal|Burbuja|Arpa|Pulso|Brisa|Tono|Repeticiones|Escuchar|\bvez\b|veces|avisos/.test(allText),
		allText.replace(/\s+/g, ' ').slice(0, 240)
	);
	await p.select('#pref-lang', 'es');
	await p.waitForFunction(() => window.requireElement('#n-h').textContent.trim() === 'Notificaciones');
	await p.select('#n-tone', 'digital');
	await click(p, '#n-repeat button:nth-child(3)');
	await sleep(600);

	// 5. Eventos reales: suena el tono configurado con las repeticiones elegidas, y solo tras
	// una interacción con la página.
	const shortPomo = (ms: number) =>
		p.evaluate((ms) => {
			const t = Date.now();
			localStorage.setItem(
				'flowtime.timers',
				JSON.stringify({
					v: 1,
					flow: { active: null, since: 0, totals: { work: 0, rest: 0 }, start: 0 },
					pomo: { phase: 'work', cycle: 1, len: ms, left: ms, running: true, endAt: t + ms, workDone: 0, restDone: 0, cyclesDone: 0, start: t, done: false }
				})
			);
		}, ms);
	await shortPomo(2500);
	await p.goto(BASE + '/pomodoro', { waitUntil: 'networkidle0' });
	await p.waitForSelector('.toast.phase', { timeout: 8000 });
	await sleep(300);
	const quiet = await p.evaluate(() => ({ sounds: window.__sounds.length, ctx: window.__ctx }));
	ok('Sonido: sin interacción previa el aviso sale sin tono', quiet.sounds === 0 && quiet.ctx === 0, JSON.stringify(quiet));
	await shortPomo(2500);
	await p.goto(BASE + '/pomodoro', { waitUntil: 'networkidle0' });
	await click(p, 'main h1');
	await p.waitForSelector('.toast.phase', { timeout: 8000 });
	await sleep(300);
	const real = await p.evaluate(() => window.__sounds);
	ok('Sonido: el fin del foco toca el tono elegido (Digital) 3 veces', real.length === 1 && real[0].tone === 'digital' && real[0].times === 3, JSON.stringify(real));

	await p.evaluate(() =>
		fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sound_repeat: 2 }) })
	);
	await p.evaluate(() => {
		const t = Date.now();
		localStorage.setItem(
			'flowtime.timers',
			JSON.stringify({
				v: 1,
				flow: { active: 'rest', since: t, totals: { work: 3000000, rest: 30 * 60000 - 2000 }, start: t - 3600000 },
				pomo: { phase: 'work', cycle: 1, len: 1500000, left: 1500000, running: false, endAt: 0, workDone: 0, restDone: 0, cyclesDone: 0, start: 0, done: false }
			})
		);
	});
	await p.goto(BASE + '/flowtime', { waitUntil: 'networkidle0' });
	await click(p, 'main h1');
	await p.waitForSelector('.toast.phase', { timeout: 8000 });
	await sleep(300);
	const fl = await p.evaluate(() => window.__sounds);
	ok('Sonido: el aviso de descanso de Flowtime toca el mismo tono (Digital), ahora 2 veces', fl.length === 1 && fl[0].tone === 'digital' && fl[0].times === 2, JSON.stringify(fl));
	await p.evaluate(() => localStorage.removeItem('flowtime.timers'));

	// 6. Inicio a 1920 px (con la demo si está cargada) para comparar con las capturas anteriores.
	await p.evaluate(() => fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }));
	const demo = await p.evaluate(() =>
		fetch('/api/auth/login', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email: 'nora@ejemplo.com', password: 'flowtime' })
		}).then((r) => r.status)
	);
	if (demo !== 200) {
		// Sin la demo cargada, el 401 de este intento no es un error de la app.
		const i = errors.findLastIndex((e) => e.includes('401'));
		if (i >= 0) errors.splice(i, 1);
	}
	await p.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	await sleep(500);
	await p.screenshot({ path: `${OUT}/80-inicio-1920.png` });
	await ctx.close();
}

// Espera a que terminen las animaciones finitas (entradas de anillos y barras); las infinitas
// (punto "en curso", indicador de carga) no cuentan.
const animationsDone = (p: Page) =>
	p
		.waitForFunction(
			() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity),
			{ timeout: 8000, polling: 100 }
		)
		.catch(() => {});

// Captura una página pública a 1440 y 390 px (capturas 90-…), con las animaciones terminadas.
async function page_shot_sizes(p: Page, url: string, name: string) {
	for (const [w, h] of [[1440, 900], [390, 844]]) {
		await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
		await p.goto(BASE + url, { waitUntil: 'networkidle0' });
		await animationsDone(p);
		const ox = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
		ok(`${url} ${w}×${h}: sin desborde horizontal${w < 900 ? ' y sin panel lateral' : ' y con vista lateral'}`, ox <= 0 && (w < 900) === !(await p.$eval('.auth-side', (e) => e.getClientRects().length)), `${ox}px`);
		if (w >= 900) {
			const side = await p.evaluate(() => ({
				arcs: [...document.querySelectorAll('.auth-side .arc')].map((e) => Math.round(parseFloat(getComputedStyle(e).strokeDashoffset))),
				bars: [...document.querySelectorAll('.auth-side .bar-area i')].map((e) => Math.round(e.getBoundingClientRect().height))
			}));
			ok(`${url}: la vista lateral muestra progreso en los anillos y barras`, side.arcs.length === 2 && side.arcs.every((o) => o > 0 && o < 95) && side.bars.length === 5 && side.bars.every((hh) => hh > 10), JSON.stringify(side));
		}
		// La captura de página completa redimensiona la ventana un instante: el panel lateral cruza
		// su corte de 900 px (display:none) y su animación de entrada vuelve a empezar. Si la
		// página cabe, se captura la ventana tal cual.
		const fits = await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
		await p.screenshot({ path: `${OUT}/90-${name}-${w}.png`, fullPage: !fits });
	}
	await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
}

// ---------------- Presentación, acceso y barra lateral (capturas 90-…) ----------------
{
	const fresh = async (w: number, h: number, lang: string) => {
		const ctx = await browser.createBrowserContext();
		const p = await patch(await ctx.newPage());
		await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
		await p.emulateTimezone('America/Lima');

		p.on('console', (m) => m.type() === 'error' && errors.push(`[console] ${m.text()}`));
		if (lang) await p.evaluateOnNewDocument((l) => Object.defineProperty(navigator, 'language', { get: () => l }), lang);
		return { ctx, p };
	};
	const path = (p: Page) => {
		const u = new URL(p.url());
		return u.pathname + u.search;
	};
	// Recorre la página para que se vean las animaciones de entrada y vuelve arriba.
	const fullShot = async (p: Page, name: string) => {
		const hgt = await p.evaluate(() => document.documentElement.scrollHeight);
		for (let y = 0; y < hgt; y += 300) {
			await p.evaluate((y) => scrollTo(0, y), y);
			await sleep(40);
		}
		await p.evaluate(() => scrollTo(0, 0));
		await animationsDone(p);
		await sleep(200);
		await shot(p, name);
	};

	// 1. Sin sesión: / es la presentación; las rutas de la app redirigen (en el servidor) a Entrar.
	let { ctx, p } = await fresh(1440, 900, 'es-ES');
	const first = await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	ok('Presentación: / responde 200 sin sesión', first?.status() === 200 && !!(await p.$('.hero')) && !!(await p.$('.showcase')));
	const hero = await p.evaluate(() => ({
		h1: window.requireElement('#hero-h').textContent.trim(),
		ctas: [...document.querySelectorAll('.pub-head .btn')].map((a) => [a.textContent.trim(), a.getAttribute('href')]),
		features: [...document.querySelectorAll('.feature h2')].map((e) => e.textContent.trim()),
		traits: document.querySelectorAll('.traits li').length,
		final: document.querySelector('.final a')?.getAttribute('href'),
		img: document.querySelectorAll('.showcase img, .feature img').length,
		rings: document.querySelectorAll('.showcase .dial, .showcase .pdial').length,
		bars: document.querySelectorAll('.showcase .bcol').length
	}));
	ok(
		'Presentación: cabecera, hero, vista del sistema (sin imágenes), secciones y cierre',
		hero.ctas.map((c) => c.join(' ')).join() === 'Entrar /entrar,Crear cuenta /registro' &&
			hero.features.join() === 'Flowtime,Pomodoro,Inicio,Notificaciones y sonidos' &&
			hero.traits === 4 && hero.final === '/registro' && hero.img === 0 && hero.rings === 3 && hero.bars === 7,
		JSON.stringify(hero)
	);
	for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
		await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
		await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
		const m = await p.evaluate(() => ({
			ox: document.documentElement.scrollWidth - document.documentElement.clientWidth,
			hero: window.requireElement('.hero').getBoundingClientRect().width,
			cols: getComputedStyle(window.requireElement('.hero')).gridTemplateColumns.split(' ').length,
			fcols: getComputedStyle(window.requireElement('.features')).gridTemplateColumns.split(' ').length
		}));
		const want = w >= 1440 ? m.cols === 2 && m.fcols === 2 && m.hero > w * 0.8 : m.cols === 1 && m.fcols === 1;
		ok(`Presentación ${w}×${h}: ${w >= 1440 ? 'usa el ancho (dos columnas)' : 'una sola columna'} y sin desborde`, m.ox <= 0 && want, JSON.stringify(m));
		await fullShot(p, `90-presentacion-${w}`);
	}
	// Alineación a 1440 px: en cada fila de secciones, los títulos de las dos tarjetas empiezan a
	// la misma altura (±2 px) y las tarjetas miden lo mismo.
	await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	await p.evaluate(() => document.querySelectorAll('.rv').forEach((e) => e.classList.add('shown')));
	await animationsDone(p);
	const rowsAl = await p.evaluate(() => {
		const f = [...document.querySelectorAll('.feature')].map((e) => ({ card: e.getBoundingClientRect(), h2: window.requireElement('h2', e).getBoundingClientRect() }));
		return [[f[0], f[1]], [f[2], f[3]]].map(([a, b]) => ({ dTop: Math.abs(a.h2.top - b.h2.top), dHeight: Math.abs(a.card.height - b.card.height) }));
	});
	ok('Presentación 1440: títulos de cada fila de secciones a la misma altura (±2 px) y tarjetas iguales', rowsAl.every((r) => r.dTop <= 2 && r.dHeight <= 2), JSON.stringify(rowsAl));
	const authAl = async (url: string) => {
		await p.goto(BASE + url, { waitUntil: 'networkidle0' });
		await animationsDone(p);
		return p.evaluate(() => {
			const mid = (sel: string) => {
				const r = window.requireElement(sel).getBoundingClientRect();
				return r.top + r.height / 2;
			};
			return Math.round(Math.abs(mid('.auth-card') - mid('.auth-frame')));
		});
	};
	for (const url of ['/entrar', '/registro']) {
		const d = await authAl(url);
		ok(`${url} 1440: formulario y vista con el mismo centro vertical (≤ 24 px)`, d <= 24, `${d}px`);
	}
	const r1 = await p.goto(BASE + '/flowtime', { waitUntil: 'networkidle0' });
	ok('Sin sesión: /flowtime redirige a /entrar?next=/flowtime', path(p) === '/entrar?next=/flowtime' && r1?.request().redirectChain()[0]?.response()?.status() === 302, path(p));
	for (const r of ['/inicio', '/pomodoro', '/configuracion']) {
		await p.goto(BASE + r, { waitUntil: 'networkidle0' });
		ok(`Sin sesión: ${r} redirige a Entrar`, path(p) === `/entrar?next=${r}`, path(p));
	}

	// 2. Cambio de idioma en la presentación y en Entrar (se guarda en el navegador).
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	ok('Idioma: es-ES abre la presentación en español', (await text(p, '#hero-h')) === 'Trabaja a tu ritmo. Descansa a tiempo.' && (await p.$eval('html', (e) => e.lang)) === 'es');
	await click(p, '.lang-sw button[lang=en]');
	await sleep(200);
	ok(
		'Idioma: el selector cambia la presentación a inglés al instante',
		(await text(p, '#hero-h')) === 'Work at your pace. Rest on time.' && (await p.$eval('html', (e) => e.lang)) === 'en' && (await p.evaluate(() => localStorage.getItem('flowtime.lang'))) === 'en'
	);
	await checkEnglish(p, 'presentación tras el selector');
	await click(p, '#cta-signin');
	await p.waitForSelector('#f-email');
	ok('Idioma: Entrar sigue en inglés', (await text(p, '#auth-h')) === 'Sign in' && (await text(p, 'label[for=f-pass]')) === 'Password');
	await checkEnglish(p, 'Entrar en inglés');
	await p.reload({ waitUntil: 'networkidle0' });
	ok('Idioma: se mantiene tras recargar', (await text(p, '#auth-h')) === 'Sign in');
	await click(p, '.lang-sw button[lang=es]');
	await sleep(200);
	ok('Idioma: el selector de Entrar vuelve a español', (await text(p, '#auth-h')) === 'Entrar' && (await text(p, '#auth-other')) === 'Crear cuenta');

	// 3. Entrar: etiquetas reales, autocomplete, validación y capturas.
	const form = await p.evaluate(() => ({
		labels: [...document.querySelectorAll<HTMLLabelElement>('#auth-form label')].map((l) => [l.htmlFor, l.textContent.trim()]),
		auto: [...document.querySelectorAll<HTMLInputElement>('#auth-form input')].map((i) => i.autocomplete)
	}));
	ok('Entrar: labels reales y autocomplete email / current-password', JSON.stringify(form) === JSON.stringify({ labels: [['f-email', 'Correo'], ['f-pass', 'Contraseña']], auto: ['email', 'current-password'] }), JSON.stringify(form));
	await page_shot_sizes(p, '/entrar', 'entrar');
	await p.goto(BASE + '/entrar', { waitUntil: 'networkidle0' });
	await p.type('#f-email', 'nora@ejemplo');
	await p.keyboard.press('Enter');
	ok('Entrar: validación del correo en el cliente', (await text(p, '.err')) === 'Escribe un correo válido' && (await p.$eval('input#f-email', (e) => e.getAttribute('aria-invalid'))) === 'true');
	await clearType(p, '#f-email', 'nora@ejemplo.com');
	await p.keyboard.press('Enter');
	ok('Entrar: falta la contraseña', (await text(p, '.err')) === 'Escribe tu contraseña');
	await ctx.close();

	// 4. Crear cuenta: requisito visible, mostrar contraseña, correo ya registrado, idioma guardado.
	({ ctx, p } = await fresh(1440, 900, 'es-ES'));
	await p.goto(BASE + '/registro', { waitUntil: 'networkidle0' });
	const reg = await p.evaluate(() => ({
		labels: [...document.querySelectorAll<HTMLLabelElement>('#auth-form label')].map((l) => l.textContent.trim()),
		auto: [...document.querySelectorAll<HTMLInputElement>('#auth-form input')].map((i) => i.autocomplete),
		hint: document.querySelector('#pw-hint')?.textContent.trim(),
		desc: window.requireElement<HTMLInputElement>('#f-pass').getAttribute('aria-describedby')
	}));
	ok('Crear cuenta: nombre, correo y contraseña con autocomplete y requisito visible', reg.labels.join() === 'Nombre,Correo,Contraseña' && reg.auto.join() === 'name,email,new-password' && reg.hint === 'Mínimo 6 caracteres' && reg.desc === 'pw-hint', JSON.stringify(reg));
	await p.type('#f-pass', 'abc');
	await click(p, '#pw-toggle');
	ok('Crear cuenta: mostrar contraseña', (await p.$eval('input#f-pass', (e) => e.type)) === 'text' && (await p.$eval('#pw-toggle', (e) => e.getAttribute('aria-label'))) === 'Ocultar contraseña');
	await click(p, '#pw-toggle');
	ok('Crear cuenta: ocultar contraseña', (await p.$eval('input#f-pass', (e) => e.type)) === 'password');
	await p.type('#f-name', 'Ana');
	await p.type('#f-email', 'nora@ejemplo.com');
	await p.keyboard.press('Enter');
	ok('Crear cuenta: contraseña corta (cliente)', (await text(p, '.err')) === 'La contraseña necesita al menos 6 caracteres');
	await p.type('#f-pass', 'defgh');
	await p.keyboard.press('Enter');
	await p.waitForFunction(() => document.querySelector('.err')?.textContent.includes('Ya hay'), { timeout: 5000 }).catch(() => {});
	ok('Crear cuenta: correo ya registrado (email_taken) traducido', (await text(p, '.err')) === 'Ya hay una cuenta con ese correo. Prueba a entrar' && (await p.$eval('input#f-email', (e) => e.getAttribute('aria-invalid'))) === 'true');
	dropError((e) => e.includes('409'));
	await page_shot_sizes(p, '/registro', 'registro');
	// Registro en inglés: el idioma elegido pasa a los ajustes de la cuenta.
	await p.goto(BASE + '/registro?next=/pomodoro', { waitUntil: 'networkidle0' });
	await click(p, '.lang-sw button[lang=en]');
	await p.type('#f-name', 'Ingrid Prueba');
	await p.type('#f-email', `ingles${Date.now()}@ejemplo.com`);
	await p.type('#f-pass', 'secreto1');
	await click(p, '#auth-form button[type=submit]');
	await p.waitForSelector('#h-pomo');
	const st = await settingsFromApi(p);
	ok('Crear cuenta: respeta next y guarda el idioma elegido (en) en los ajustes', path(p) === '/pomodoro' && st.lang === 'en' && (await p.$eval('html', (e) => e.lang)) === 'en', `${path(p)} · ${st.lang}`);
	await ctx.close();

	// 5. Login con la demo respetando next; un next externo se ignora; con sesión, Entrar redirige.
	({ ctx, p } = await fresh(1440, 900, 'es-ES'));
	await p.goto(BASE + '/pomodoro', { waitUntil: 'networkidle0' });
	await p.waitForSelector('#f-email');
	await p.type('#f-email', 'nora@ejemplo.com');
	await p.type('#f-pass', 'flowtime');
	await click(p, '#auth-form button[type=submit]');
	ok('Entrar: estado de carga en el botón', await p.evaluate(() => document.querySelector<HTMLButtonElement>('#auth-form button[type=submit]')?.disabled ?? true));
	await p.waitForSelector('#h-pomo', { timeout: 8000 }).catch(() => {});
	ok('Entrar con la demo respeta next (/pomodoro)', path(p) === '/pomodoro', path(p));
	const demoStart = ({ home: '/inicio', flow: '/flowtime', pomo: '/pomodoro' })[(await settingsFromApi(p)).start_view];
	await p.goto(BASE + '/entrar', { waitUntil: 'networkidle0' });
	ok('Con sesión: /entrar redirige a la app', path(p) === demoStart, path(p));
	await p.goto(BASE + '/registro', { waitUntil: 'networkidle0' });
	ok('Con sesión: /registro redirige a la app', path(p) === demoStart, path(p));
	await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
	ok('Con sesión: / lleva a la Pantalla al abrir', path(p) === demoStart, path(p));
	await p.goto(BASE + '/entrar?next=/flowtime', { waitUntil: 'networkidle0' });
	ok('Con sesión: /entrar?next=/flowtime va a /flowtime', path(p) === '/flowtime', path(p));

	// Barra lateral: Configuración justo encima de Mi cuenta (orden en el DOM y posición).
	const side = await p.evaluate(() => {
		const items = [...document.querySelectorAll<HTMLElement>('aside button')];
		const set = window.requireElement('button.nav-item[title="Configuración"]');
		const acc = window.requireElement('#account-btn');
		const pomo = window.requireElement('button.nav-item[title="Pomodoro"]');
		const rs = set.getBoundingClientRect();
		const ra = acc.getBoundingClientRect();
		const rp = pomo.getBoundingClientRect();
		return {
			order: items.map((b) => b.title),
			next: items[items.indexOf(set) + 1] === acc,
			following: !!(set.compareDocumentPosition(acc) & Node.DOCUMENT_POSITION_FOLLOWING),
			gapToAccount: Math.round(ra.top - rs.bottom),
			gapToPomodoro: Math.round(rs.top - rp.bottom),
			sameLeft: Math.abs(rs.left - ra.left) < 1,
			sameClass: set.className === pomo.className
		};
	});
	ok(
		'Barra lateral: Configuración queda justo encima de Mi cuenta (DOM y posición)',
		side.order.join() === 'Inicio,Flowtime,Pomodoro,Configuración,Mi cuenta' && side.next && side.following && side.gapToAccount >= 0 && side.gapToAccount < 24 && side.gapToPomodoro > 100 && side.sameLeft && side.sameClass,
		JSON.stringify(side)
	);
	// Indicador: se desliza dentro del grupo de arriba y se funde al cambiar de grupo.
	const ind = () =>
		p.evaluate(() => {
			const [top, end] = document.querySelectorAll<HTMLElement>('.nav-ind');
			const op = (e: Element) => getComputedStyle(e).opacity;
			return { topOff: top.classList.contains('off'), endOff: end.classList.contains('off'), i: top.style.getPropertyValue('--i'), fade: top.classList.contains('fade'), topOp: op(top), endOp: op(end) };
		});
	await click(p, 'button.nav-item[title="Configuración"]');
	await p.waitForSelector('#h-set');
	await sleep(400);
	const a = await ind();
	ok('Indicador: en Configuración se ve el del grupo de abajo y el de arriba se funde', a.topOff && !a.endOff && a.endOp === '1' && a.topOp === '0', JSON.stringify(a));
	await shot(p, '90-configuracion-seleccionada-1440');
	await click(p, 'button.nav-item[title="Inicio"]');
	await p.waitForSelector('#h-home');
	const b = await ind();
	ok('Indicador: al volver de Configuración aparece en su sitio sin deslizarse', !b.topOff && b.endOff && b.i === '0' && b.fade, JSON.stringify(b));
	await click(p, 'button.nav-item[title="Flowtime"]');
	await p.waitForSelector('#h-flow');
	const c = await ind();
	ok('Indicador: dentro del grupo de arriba se desliza', c.i === '1' && !c.fade, JSON.stringify(c));
	await click(p, '#account-btn');
	await p.waitForSelector('#acct-menu');
	ok('Mi cuenta (demo): el menú solo tiene Cerrar sesión', (await p.$$eval('#acct-menu button', (els) => els.map((e) => e.textContent.trim()).join())) === 'Cerrar sesión');
	await shot(p, '90-menu-cuenta-1440');
	await p.setViewport({ width: 400, height: 820, deviceScaleFactor: 1 });
	await sleep(300);
	const mob = await p.evaluate(() => {
		const rs = window.requireElement('button.nav-item[title="Configuración"]').getBoundingClientRect();
		const ra = window.requireElement('#account-btn').getBoundingClientRect();
		return { gap: Math.round(ra.top - rs.bottom), w: window.requireElement('aside').getBoundingClientRect().width };
	});
	ok('400 px: Configuración sigue encima de Mi cuenta en la barra compacta', mob.w < 60 && mob.gap >= 0 && mob.gap < 24, JSON.stringify(mob));
	await shot(p, '90-menu-cuenta-400');
	await p.keyboard.press('Escape');
	await click(p, 'button.nav-item[title="Configuración"]');
	await p.waitForSelector('#h-set');
	await sleep(400);
	await shot(p, '90-configuracion-seleccionada-400');
	await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
	await click(p, '#account-btn');
	await p.waitForSelector('#acct-menu');
	await click(p, '#logout');
	await p.waitForSelector('.hero');
	ok('Cerrar sesión (demo) lleva a /', path(p) === '/', path(p));

	// next externo: se ignora y se entra en la Pantalla al abrir.
	for (const bad of ['https://evil.example/x', '//evil.example', '/\\evil.example', '/entrar']) {
		await p.goto(`${BASE}/entrar?next=${encodeURIComponent(bad)}`, { waitUntil: 'networkidle0' });
		await p.waitForSelector('#f-pass');
		if (!(await p.$eval('input#f-email', (e) => e.value))) await p.type('#f-email', 'nora@ejemplo.com');
		await p.type('#f-pass', 'flowtime');
		await click(p, '#auth-form button[type=submit]');
		await p.waitForFunction(() => location.pathname !== '/entrar', { timeout: 8000 }).catch(() => {});
		const u = new URL(p.url());
		ok(`next externo ignorado (${bad})`, u.origin === new URL(BASE).origin && u.pathname === demoStart, p.url());
		await p.evaluate(() => fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }));
	}
	await ctx.close();
}

// ---------------- Estado local por cuenta: nada pasa de una cuenta a otra ----------------
{
	const ctx = await browser.createBrowserContext();
	const p = await patch(await ctx.newPage());
	await p.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1 });
	await p.emulateTimezone('America/Lima');

	const local = () =>
		p.evaluate(() => Object.fromEntries(['flowtime.timers', 'flowtime.pending', 'flowtime.alerts', 'flowtime.owner', 'flowtime.start'].map((k) => [k, localStorage.getItem(k)])));
	const total = () => p.evaluate(() => fetch('/api/sessions?limit=50').then((r): Promise<{ total: number }> => r.json()).then((j) => j.total));
	const signup = async (name: string, mail: string) => {
		await p.goto(BASE + '/registro', { waitUntil: 'networkidle0' });
		await p.type('#f-name', name);
		await p.type('#f-email', mail);
		await p.type('#f-pass', 'secreto1');
		await click(p, '#auth-form button[type=submit]');
		await p.waitForSelector('#h-home');
	};
	const logout = async () => {
		await click(p, '#account-btn');
		await p.waitForSelector('#acct-menu');
		await click(p, '#logout');
		await p.waitForSelector('.hero');
	};
	const stamp = Date.now();
	const mailA = `cuenta-a${stamp}@ejemplo.com`;
	const mailB = `cuenta-b${stamp}@ejemplo.com`;

	// A: una sesión terminada (sincronizada), otra pendiente de enviar y un Flowtime en marcha.
	await signup('Ana Uno', mailA);
	const idA = await p.evaluate(() => fetch('/api/me').then((r): Promise<{ id: number }> => r.json()).then((u) => u.id));
	await click(p, 'button[aria-label="Iniciar Flowtime"]');
	await p.waitForSelector('#h-flow');
	await sleep(1500);
	await click(p, 'button[aria-label="Terminar y guardar sesión"]');
	await toast(p, 'Sesión guardada');
	ok('Cuentas: A tiene una sesión sincronizada', (await total()) === 1);
	await p.evaluate(() => {
		const end = Date.now() - 120_000;
		localStorage.setItem('flowtime.pending', JSON.stringify([{ mode: 'pomodoro', started_at: new Date(end - 1500_000).toISOString(), ended_at: new Date(end).toISOString(), work_seconds: 1500, rest_seconds: 0, cycles_completed: 1 }]));
	});
	await p.reload({ waitUntil: 'networkidle0' });
	await sleep(500);
	await click(p, 'button.nav-item[title="Inicio"]');
	await p.waitForSelector('#h-home');
	await click(p, 'button[aria-label="Iniciar Flowtime"]');
	await p.waitForSelector('#h-flow');
	await sleep(1500);
	const beforeA = await local();
	const stored: { flow?: { active: string | null } } = JSON.parse(beforeA['flowtime.timers'] ?? '{}');
	ok('Cuentas: el estado local de A queda asociado a su id', beforeA['flowtime.owner'] === String(idA) && stored.flow?.active === 'work', JSON.stringify(beforeA));
	const totalBefore = await total();
	await logout();
	const afterLogout = await local();
	ok('Cerrar sesión: borra relojes, pendientes, avisos y dueño del navegador', Object.values(afterLogout).every((v) => v === null), JSON.stringify(afterLogout));

	// B: no ve nada de A.
	await signup('Berta Dos', mailB);
	const b = await p.evaluate(() => ({
		live: document.querySelectorAll('.nav-item .live').length,
		quick: document.querySelectorAll('.qcard.on').length,
		empty: !!document.querySelector('.empty'),
		rows: document.querySelectorAll('.ritem').length,
		summary: window.requireElement('.summary strong').textContent.trim()
	}));
	ok('Cuentas: B entra sin relojes en curso ni historial de A', b.live === 0 && b.quick === 0 && b.empty && b.rows === 0 && b.summary === '0 min', JSON.stringify(b));
	await click(p, 'button.nav-item[title="Flowtime"]');
	await p.waitForSelector('#h-flow');
	await sleep(400);
	ok('Cuentas: B conserva la duración inicial', (await text(p, '.clock.work .time')) === '01:30:00' && !(await p.$('.clock.on')));
	ok('Cuentas: B no tiene sesiones en la API', (await total()) === 0);
	// Estado de A que quedara en el navegador (p. ej. sesión caducada sin cerrar): se ignora.
	await p.evaluate((idA) => {
		const t = Date.now();
		localStorage.setItem('flowtime.owner', String(idA));
		localStorage.setItem('flowtime.timers', JSON.stringify({ v: 1, flow: { active: 'work', since: t - 600000, totals: { work: 0, rest: 0 }, start: t - 600000 }, pomo: { phase: 'work', cycle: 1, len: 1500000, left: 1500000, running: false, endAt: 0, workDone: 0, restDone: 0, cyclesDone: 0, start: 0, done: false } }));
		localStorage.setItem('flowtime.pending', JSON.stringify([{ mode: 'flowtime', started_at: new Date(t - 3600000).toISOString(), ended_at: new Date(t - 3000000).toISOString(), work_seconds: 600, rest_seconds: 0, cycles_completed: 0 }]));
	}, idA);
	await p.reload({ waitUntil: 'networkidle0' });
	await sleep(600);
	const stale = await p.evaluate(() => ({ on: !!document.querySelector('.clock.on'), time: window.requireElement('.clock.work .time').textContent.trim(), owner: localStorage.getItem('flowtime.owner'), pending: localStorage.getItem('flowtime.pending') }));
	ok('Cuentas: al entrar B se descarta el estado local que era de A', !stale.on && stale.time === '01:30:00' && stale.pending === null && stale.owner !== String(idA), JSON.stringify(stale));
	ok('Cuentas: lo pendiente de A no se sube a B', (await total()) === 0);
	await logout();

	// A vuelve: conserva sus sesiones (la terminada, la pendiente subida y la que estaba en curso).
	await p.goto(BASE + '/entrar', { waitUntil: 'networkidle0' });
	await p.type('#f-email', mailA);
	await p.type('#f-pass', 'secreto1');
	await click(p, '#auth-form button[type=submit]');
	await p.waitForSelector('#h-home');
	await sleep(500);
	const totalA = await total();
	ok('Cuentas: A vuelve y conserva sus sesiones sincronizadas (más la pendiente y la que estaba en curso)', totalA === 3 && totalBefore === 2 && (await p.$$('.ritem')).length === 3, `antes ${totalBefore}, ahora ${totalA}`);
	ok('Cuentas: A vuelve sin relojes en curso (se guardaron al salir)', !(await p.$('.nav-item .live')));
	await ctx.close();
}

await browser.close();
fs.writeFileSync(`${OUT}/resultados.txt`, [...results, '', 'Errores de consola:', ...(errors.length ? errors : ['(ninguno)'])].join('\n') + '\n');
console.log('\nErrores de consola:', errors.length ? errors : '(ninguno)');
// Un 403 delata una petición que SvelteKit rechazó por falta de Content-Type; el de
// /api/me/password es la contraseña actual incorrecta que se prueba a propósito.
const csrf = errors.some((e) => e.includes('[http] 403') && !e.includes('/api/me/password'));
process.exit(results.some((r) => r.startsWith('FAIL')) || csrf ? 1 : 0);
