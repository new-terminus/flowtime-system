// Capturas de proporciones: presentación (1920, 1440, 1280 y 390 px), Entrar y Crear cuenta
// (1440 y 390 px) e Inicio, Flowtime, Pomodoro y Configuración (1920 y 1440 px) con la cuenta
// de ejemplo. Uso: node proporciones.mjs <carpeta> <etiqueta>   p. ej. … ../../artifacts/capturas antes
// Deja <carpeta>/95-<etiqueta>-<pantalla>-<ancho>.png. Necesita `flowtime seed`.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5180';
const [OUT = '../../artifacts/capturas', TAG = 'despues'] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LANG = process.env.IDIOMA ?? 'es';

const browser = await puppeteer.launch({
	executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
	headless: true,
	pipe: true,
	args: ['--no-first-run', '--no-default-browser-check', '--disable-gpu', '--lang=es-ES']
});
const done = (p) =>
	p
		.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), { timeout: 8000, polling: 100 })
		.catch(() => {});
// Recorre la página para disparar las entradas al aparecer y captura la página entera. La altura
// de la ventana se fija a la de la página antes de capturar, así nada que dependa del alto de la
// ventana cambia durante la captura.
async function full(p, file) {
	const h = await p.evaluate(() => document.documentElement.scrollHeight);
	for (let y = 0; y < h; y += 300) {
		await p.evaluate((y) => scrollTo(0, y), y);
		await sleep(30);
	}
	await p.evaluate(() => scrollTo(0, 0));
	await done(p);
	await sleep(200);
	// Si la página cabe en la ventana se captura tal cual: la captura de página completa
	// redimensiona un instante y reinicia las entradas de la vista lateral de Entrar.
	const fits = await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
	await p.screenshot({ path: `${OUT}/95-${TAG}-${file}.png`, fullPage: !fits });
}

const ctx = await browser.createBrowserContext();
const p = await ctx.newPage();
await p.emulateTimezone('America/Lima');
await p.evaluateOnNewDocument((l) => localStorage.setItem('flowtime.lang', l), LANG);
const pub = [
	['presentacion', '/', [1920, 1440, 1280, 390]],
	['entrar', '/entrar', [1440, 390]],
	['registro', '/registro', [1440, 390]]
];
for (const [name, url, widths] of pub) {
	for (const w of widths) {
		await p.setViewport({ width: w, height: w < 600 ? 844 : w >= 1920 ? 1080 : 900, deviceScaleFactor: 1 });
		await p.goto(BASE + url, { waitUntil: 'networkidle0' });
		await full(p, `${name}-${w}`);
	}
}

await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const st = await p.evaluate(() =>
	fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'nora@ejemplo.com', password: 'flowtime' }) }).then((r) => r.status)
);
if (st !== 200) throw new Error(`No se pudo entrar con la cuenta de ejemplo (${st}); ejecuta flowtime seed`);
for (const w of [1920, 1440]) {
	await p.setViewport({ width: w, height: w >= 1920 ? 1080 : 900, deviceScaleFactor: 1 });
	for (const [name, url] of [['inicio', '/inicio'], ['flowtime', '/flowtime'], ['pomodoro', '/pomodoro'], ['configuracion', '/configuracion']]) {
		await p.goto(BASE + url, { waitUntil: 'networkidle0' });
		await sleep(500);
		await p.screenshot({ path: `${OUT}/95-${TAG}-${name}-${w}.png`, fullPage: true });
	}
}
await ctx.close();
await browser.close();
console.log(`Capturas 95-${TAG}-… en ${OUT}`);
