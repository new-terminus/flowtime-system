// Prueba de punta a punta del frontend de Flowtime con Chrome sin interfaz.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5180';
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const errors = [];
const ok = (name, cond, extra = '') => {
	results.push(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
	console.log(results.at(-1));
};

const browser = await puppeteer.launch({
	executablePath: CHROME,
	headless: true,
	pipe: true,
	args: ['--no-first-run', '--no-default-browser-check', '--disable-gpu', '--lang=es-ES']
});

async function newPage(width, height) {
	const page = await browser.newPage();
	await page.setViewport({ width, height, deviceScaleFactor: 1 });
	await page.emulateTimezone('America/Lima');
	page.on('console', (m) => m.type() === 'error' && errors.push(`[console] ${m.text()}`));
	page.on('response', (r) => r.status() >= 400 && errors.push(`[http] ${r.status()} ${r.request().method()} ${r.url()}`));
	page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
	return page;
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());
const click = (page, sel) => page.click(sel);
// Espera a que aparezca un aviso que empiece por `prefix` (o cualquiera si no se indica).
const toast = async (page, prefix = '') => {
	try {
		await page.waitForFunction(
			(p) => { const t = document.querySelector('.toast.show'); return t && t.textContent.trim().startsWith(p) && t.textContent.trim(); },
			{ timeout: 6000 },
			prefix
		);
	} catch {}
	return text(page, '.toast');
};
const clearType = async (page, sel, value) => {
	await page.click(sel);
	await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
	await page.keyboard.press('Backspace');
	await page.type(sel, value);
};

const email = `prueba${Date.now()}@ejemplo.com`;

// ---------------- Escritorio (1100 px) ----------------
let page = await newPage(1100, 760);
await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
await shot(page, '01-inicio-sin-sesion-1100');
ok('Inicio sin sesión muestra estado vacío', !!(await page.$('.empty')));

// Registro
await click(page, '#account-btn');
await page.waitForSelector('dialog#acct[open]');
await shot(page, '02-crear-cuenta-1100');
await page.type('input[placeholder="Nombre"]', 'Lucía Prueba');
await page.type('input[placeholder="Correo"]', email);
await page.type('input[placeholder="Contraseña"]', 'secreto1');
await click(page, '#auth-form button[type=submit]');
ok('Registro: aviso de bienvenida', (await toast(page, 'Hola')) === 'Hola, Lucía');
ok('Registro: avatar con inicial', (await text(page, '#account-btn .tile')) === 'L');
await shot(page, '03-inicio-con-sesion-1100');

// Flowtime: iniciar desde Inicio, cambiar de fase, recargar y terminar
await click(page, 'button[aria-label="Iniciar Flowtime"]');
await page.waitForSelector('#h-flow');
await sleep(3200);
await click(page, 'button[aria-label="Iniciar descanso"]');
await sleep(2200);
const workT = await text(page, '.clock.work .time');
const restT = await text(page, '.clock.rest .time');
ok('Flowtime: el reloj de trabajo avanzó', workT >= '00:00:03', workT);
ok('Flowtime: el reloj de descanso avanza', restT >= '00:00:02', restT);
ok('Flowtime: punto "en curso" en la barra lateral', !!(await page.$('.nav-item .live.run')));
await shot(page, '04-flowtime-en-curso-1100');
await page.reload({ waitUntil: 'networkidle0' });
await sleep(600);
const restAfter = await text(page, '.clock.rest .time');
ok('Flowtime: sobrevive a la recarga', restAfter >= '00:00:02' && !!(await page.$('.clock.rest.on')), restAfter);
// Panel de pares: añadir uno nuevo
await click(page, 'button[aria-label="Nuevo par"]');
await page.type('form.add input[placeholder="90"]', '40');
await page.type('form.add input[placeholder="30"]', '8');
await click(page, 'button[aria-label="Guardar par"]');
await page.waitForSelector('.pick[aria-label="Trabajo 40 min, descanso 8 min"][aria-pressed="true"]');
ok('Flowtime: nuevo par creado y seleccionado', (await text(page, '.clock.work .guide')) === '40 min');
// Borrar el par recién creado
await page.hover('.pair:last-child');
await click(page, '.pair:last-child .del');
await page.waitForFunction(() => document.querySelectorAll('.pair').length === 3);
ok('Flowtime: par borrado y se selecciona el anterior', (await text(page, '.clock.work .guide')) === '25 min');
await click(page, 'button[aria-label="Terminar y guardar sesión"]');
const t1 = await toast(page, 'Guardado');
ok('Flowtime: sesión guardada', t1.startsWith('Guardado:'), t1);

// Pomodoro: ajustar ciclos a 1, completar con "Terminar Pomodoro" y luego detener otro
await click(page, 'button.nav-item[title="Pomodoro"]');
await page.waitForSelector('#h-pomo');
for (let i = 0; i < 3; i++) await click(page, 'button[aria-label="Menos ciclos"]');
await sleep(300);
ok('Pomodoro: ciclos ajustados a 1', (await text(page, '.step.c output')) === '× 1');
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
const t3 = await toast(page, 'Guardado');
ok('Pomodoro: detenido y guardado', t3.startsWith('Guardado:'), t3);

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
ok('Configuración: contador de historial', (await text(page, '.card small')) === '3 sesiones');
await click(page, '[role=radio][aria-checked=false]:nth-child(2)'); // Domingo
await shot(page, '09-configuracion-1100');

// Menú de cuenta y cierre de sesión
await click(page, '#account-btn');
await page.waitForSelector('#acct-menu');
ok('Menú de cuenta muestra el nombre editado', (await text(page, '#acct-menu .who p')) === 'Lucía Editada');
await shot(page, '10-menu-cuenta-1100');
await click(page, '#logout');
ok('Cerrar sesión', (await toast(page, 'Sesión')) === 'Sesión cerrada');
await sleep(300);
ok('Sin sesión: Configuración ofrece iniciar sesión', (await text(page, '.card .row-l')) === 'Sin sesión');
await shot(page, '11-sesion-cerrada-1100');

// Volver a entrar con el correo y la contraseña nuevos
await click(page, '#account-btn');
await page.waitForSelector('dialog#acct[open]');
const pre = await page.$eval('input[placeholder="Correo"]', (e) => e.value);
ok('Entrar: correo prerrellenado', pre === email2, pre);
await page.type('input[placeholder="Contraseña"]', 'nueva123');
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
await click(page, 'button[aria-label="Pares de trabajo y descanso"]');
await sleep(200);
await shot(page, '14-flowtime-pares-400');
await click(page, 'button[aria-label="Terminar y guardar sesión"]');
ok('400 px: Flowtime guardado', (await toast(page, 'Guardado')).startsWith('Guardado:'));
await click(page, 'button.nav-item[title="Pomodoro"]');
await page.waitForSelector('#h-pomo');
await click(page, 'button[aria-label="Comenzar"]');
await sleep(1500);
await shot(page, '15-pomodoro-400');
await click(page, 'button[aria-label="Terminar y guardar sesión"]');
ok('400 px: Pomodoro detenido y guardado', (await toast(page, 'Guardado')).startsWith('Guardado:'));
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
ok('Historial vacío tras borrar', (await text(page, '.card small')) === '0 sesiones');
await click(page, '#account-btn');
await page.waitForSelector('#acct-menu');
await shot(page, '18-menu-cuenta-400');
await click(page, '#logout');
await sleep(500);
await click(page, '#account-btn');
await page.waitForSelector('dialog#acct[open]');
await shot(page, '19-entrar-400');
await page.close();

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
	ok('Demo: Ver todo (7)', (await text(page, '.more')) === 'Ver todo (7)');
	await shot(page, '20-demo-inicio-1100');
	await page.setViewport({ width: 400, height: 820 });
	await sleep(400);
	await shot(page, '21-demo-inicio-400');
	await page.close();
}

await browser.close();
fs.writeFileSync(`${OUT}/resultados.txt`, [...results, '', 'Errores de consola:', ...(errors.length ? errors : ['(ninguno)'])].join('\n') + '\n');
console.log('\nErrores de consola:', errors.length ? errors : '(ninguno)');
process.exit(results.some((r) => r.startsWith('FAIL')) || errors.some((e) => e.includes('403')) ? 1 : 0);
