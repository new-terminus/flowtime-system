// Tira de fotogramas del cambio de vista (Inicio → Flowtime) a cámara lenta.
// Uso: node transicion.ts <carpeta>   Deja <carpeta>/60-transicion-tira.png y los fotogramas.
import { BASE, launchBrowser, loginDemo } from './browser.ts';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import path from 'node:path';

const OUT = path.resolve(process.argv[2] ?? '../artifacts/capturas');
fs.mkdirSync(OUT, { recursive: true });
const SLOW = 0.04; // las animaciones van 25 veces más lentas

const browser = await launchBrowser({ disableGpu: false });
const p = await browser.newPage();
await p.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
await p.goto(BASE + '/', { waitUntil: 'networkidle0' });
await loginDemo(p);
await p.goto(BASE + '/inicio', { waitUntil: 'networkidle0' });
await p.waitForSelector('#h-home');
const cdp = await p.createCDPSession();
await cdp.send('Animation.enable');
await cdp.send('Animation.setPlaybackRate', { playbackRate: SLOW });

const frames: { f: string; ms: number }[] = [];
await p.click('button.nav-item[title="Flowtime"]');
const t0 = Date.now();
for (let i = 0; i < 8; i++) {
	const f = path.join(OUT, `60-transicion-${i}.png`);
	await p.screenshot({ path: f });
	frames.push({ f, ms: Math.round((Date.now() - t0) * SLOW) });
	await sleep(1000);
}
await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });

// Monta la tira con los fotogramas reducidos, en una página aparte.
const s = await browser.newPage();
await s.setViewport({ width: 1400, height: 400, deviceScaleFactor: 1 });
const imgs = frames
	.map(({ f, ms }) => `<figure><img alt="Transición de Inicio a Flowtime" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}"><figcaption>≈ ${ms} ms</figcaption></figure>`)
	.join('');
await s.setContent(
	`<style>body{margin:0;background:#000;font:13px sans-serif;color:#bbb}div{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:8px}img{width:100%;display:block}figure{margin:0}figcaption{padding:4px 0}</style><div>${imgs}</div>`
);
await s.screenshot({ path: path.join(OUT, '60-transicion-tira.png'), fullPage: true });
await browser.close();
console.log('Tira en', path.join(OUT, '60-transicion-tira.png'));
