// Capturas de las cuatro pantallas a 1920×1080, 1366×768 y 400×820 con la cuenta de ejemplo
// y una sesión en curso (Flowtime en marcha y Pomodoro empezado).
// Uso: node capturas.mjs <carpeta> <etiqueta>   p. ej. node capturas.mjs ../../artifacts/capturas antes
// Deja <carpeta>/60-<etiqueta>-<pantalla>-<ancho>x<alto>.png. Necesita `flowtime seed`.
// PREFIJO cambia el 60 y TAMANOS los tamaños, p. ej. PREFIJO=70 TAMANOS=1920x1080,390x844.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5180';
const [OUT = '../../artifacts/capturas', TAG = 'despues'] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
	executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
	headless: true,
	pipe: true,
	args: ['--no-first-run', '--no-default-browser-check', '--disable-gpu', '--lang=es-ES']
});
const ctx = await browser.createBrowserContext();
const p = await ctx.newPage();
await p.emulateTimezone('America/Lima');
await p.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
const st = await p.evaluate(() =>
	fetch('/api/auth/login', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ email: 'nora@ejemplo.com', password: 'flowtime' })
	}).then((r) => r.status)
);
if (st !== 200) throw new Error(`No se pudo entrar con la cuenta de ejemplo (${st}); ejecuta flowtime seed`);
await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
await p.click('button[aria-label="Iniciar Pomodoro"]');
await p.waitForSelector('#h-pomo');
await sleep(1500);
await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
await p.click('button[aria-label="Iniciar Flowtime"]');
await p.waitForSelector('#h-flow');
await sleep(1500);

const SIZES = (process.env.TAMANOS ?? '1920x1080,1366x768,400x820').split(',').map((s) => s.split('x').map(Number));
const PREFIX = process.env.PREFIJO ?? '60';
const VIEWS = [['inicio', '/inicio'], ['flowtime', '/flowtime'], ['pomodoro', '/pomodoro'], ['configuracion', '/configuracion']];
for (const [w, h] of SIZES) {
	await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
	for (const [name, path] of VIEWS) {
		await p.goto(BASE + path, { waitUntil: 'networkidle0' });
		await sleep(500);
		await p.screenshot({ path: `${OUT}/${PREFIX}-${TAG}-${name}-${w}x${h}.png`, fullPage: true });
	}
}
await ctx.close();
await browser.close();
console.log(`Capturas ${PREFIX}-${TAG}-… en ${OUT}`);
