import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { BASE, launchBrowser } from './browser.ts';
import type { SessionIn, Settings } from '../frontend/src/lib/api.ts';

type Phase = 'work' | 'rest';
type Timers = {
	v: 1;
	flow: {
		active: Phase | null;
		start: number;
		since: number;
		totals: Record<Phase, number>;
		completed?: Record<Phase, number>;
	};
	pomo: { phase: Phase; cycle: number; len: number; left: number; running: boolean; start: number };
};

const styles: Settings['clock_style'][] = ['analog', 'digital', 'flip', 'circular'];

const out = '../artifacts/relojes';
mkdirSync(out, { recursive: true });
const browser = await launchBrowser();
try {
	const page = await browser.newPage();
	const readTimers = async (): Promise<Timers> => {
		const raw = await page.evaluate(() => localStorage.getItem('flowtime.timers'));
		assert.ok(raw, 'No se encontró la sesión local');
		const state: Timers = JSON.parse(raw);
		assert.equal(state.v, 1);
		return state;
	};
	const writeTimers = (state: Timers) =>
		page.evaluate(value => localStorage.setItem('flowtime.timers', JSON.stringify(value)), state);

	const open = async (path: string, selector: string) => {
		await page.goto(BASE + path);
		await page.waitForSelector(selector, { timeout: 6000 });
		await page.waitForNetworkIdle({ idleTime: 220 });
		await page.evaluate(() => document.fonts.ready);
	};
	await open('/', '#cta-signup');
	const start = await page.evaluate(async () => {
		const res = await fetch('/api/auth/signup', {
			method: 'POST', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ name: 'Relojes', email: `clocks-${Date.now()}@example.com`, password: crypto.randomUUID() })
		});
		if (!res.ok) throw Error(await res.text());
		return Date.now() - 780000;
	});
	await open('/configuracion', '#clock-style');
	assert.equal(await page.$eval('#clock-style input:checked', el => el.value), 'circular');
	assert.equal(await page.$$eval('#clock-style .pdial', els => els.length), 4);
	// Sesión en curso y cuenta regresiva en pausa para comprobar ambas lecturas.
	await writeTimers({
		v: 1, flow: { active: 'work', start, since: start, totals: { work: 0, rest: 183000 } },
		pomo: { phase: 'work', cycle: 1, len: 1500000, left: 1065000, running: false, start }
	});
	for (const style of styles) {
		await open('/configuracion', '#clock-style');
		const saved = page.waitForResponse(r => r.url().endsWith('/api/settings') && r.request().method() === 'PATCH' && !!r.request().postData()?.includes('clock_style'));
		await page.click(`#clock-style input[value="${style}"]`);
		const settings: Settings = await (await saved).json();
		assert.equal(settings.clock_style, style);
		if (style === 'flip') {
			for (const width of [1100, 400]) {
				await page.setViewport({ width, height: 820 });
				await open('/configuracion', '#clock-style input[value="flip"]:checked');
				const preview = await page.$('#clock-style');
				assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
				assert.ok(preview);
				await preview.screenshot({ path: `${out}/preview-${width}.png` });
			}
		}
		for (const [path, dial] of [['/flowtime', '.dial'], ['/pomodoro', '.pdial']]) {
			for (const width of [1100, 400]) {
				await page.setViewport({ width, height: 820 });
				await open(path, dial + '.' + style);
				assert.equal((await readTimers()).flow.start, start);
				if (path === '/pomodoro') assert.equal(await page.$eval('.ptime', el => el.textContent), '17:45');
				else {
					await page.waitForSelector('.work.on');
					assert.equal(await page.$eval('.rest .time', el => el.textContent), '00:26:57');
				}
				if (style === 'flip') {
					assert.equal(await page.$$eval(dial + ' .leaf', els => els.length), path === '/pomodoro' ? 2 : 5);
					if (path === '/pomodoro') {
						assert.deepEqual(await page.$$eval('.leaf > .digits', els => els.map(el => el.textContent)), ['17', '45']);
						assert.ok(await page.evaluate(() => {
							const cycles = document.querySelector('.pcycle');
							const card = document.querySelector('.leaf');
							return cycles && card && cycles.getBoundingClientRect().top > card.getBoundingClientRect().bottom;
						}));
					}
				}
				assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
				await page.screenshot({ path: `${out}${path}-${style}-${width}.png`, fullPage: true });
			}
		}
		if (style === 'flip') {
			const original = await readTimers();
			await writeTimers({
				...original,
				flow: { ...original.flow, active: null, totals: { work: 5400000 - 3723000, rest: 0 } },
				pomo: { ...original.pomo, len: 5400000, left: 3723000 }
			});
			for (const [path, face] of [['/flowtime', '.work .flip'], ['/pomodoro', '.pdial.flip']]) {
				await open(path, face);
				assert.deepEqual(await page.$$eval(face + ' .leaf > .digits', els => els.map(el => el.textContent)), ['01', '02', '03']);
			}
			await writeTimers(original);
		}
		console.log(style, 'OK');
	}
	// El fin del bloque no depende de los avisos ni del encadenamiento de Pomodoro.
	await page.evaluate(async () => {
		const res = await fetch('/api/settings', {
			method: 'PATCH', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ notify_flow: false, chain_phases: true })
		});
		if (!res.ok) throw Error(await res.text());
	});
	for (const phase of ['work', 'rest'] as const) {
		const now = await page.evaluate(() => Date.now());
		await writeTimers({
			...await readTimers(),
			// Trabajo a punto de terminar y descanso ya vencido al volver a la pestaña.
			flow: {
				active: phase, since: now - (phase === 'work' ? 0 : 10000), start: now - 7300000,
				totals: phase === 'work' ? { work: 5398000, rest: 0 } : { work: 5400000, rest: 1798000 }
			}
		});
		await open('/flowtime', '.' + phase + ' .time');
		await page.waitForFunction(phase => document.querySelector('.' + phase + ' .time')?.textContent === '00:00:00'
			&& !document.querySelector('.clock.on'), { timeout: 5000 }, phase);
		await open('/flowtime', '.' + phase + '.over');
		assert.equal(await page.$('.nav-item .live'), null);
		assert.equal(await page.$('.clock.on'), null);
		const state = (await readTimers()).flow;
		assert.equal(state.active, null);
		assert.equal(state.totals[phase], phase === 'work' ? 5400000 : 1800000);
		if (phase === 'work') {
			await page.click('.work .play');
			await page.waitForSelector('.work.on');
			assert.equal((await readTimers()).flow.completed?.work, 5400000);
			await page.click('.work .play');
		}
	}
	const saved = page.waitForResponse(r => r.url().endsWith('/api/sessions') && r.request().method() === 'POST', { timeout: 5000 });
	await page.click('.tools button:first-child');
	const response = await saved;
	assert.ok(response.ok());
	const data = response.request().postData();
	assert.ok(data, 'Faltan los datos de la sesión');
	const session: SessionIn = JSON.parse(data);
	assert.equal(session.work_seconds, 5400);
	assert.equal(session.rest_seconds, 1800);
	await page.setViewport({ width: 1100, height: 820 });
	await open('/flowtime', '.pair .pick');
	await page.click('.pair:last-child .pick');
	await page.waitForFunction(() => document.querySelector('.work .time')?.textContent === '00:25:00');
	assert.equal(await page.$eval('.rest .time', el => el.textContent), '00:05:00');
	await page.waitForNetworkIdle({ idleTime: 250 });
	await open('/flowtime', '.pair:last-child .pick[aria-pressed="true"]');
	assert.equal(await page.$eval('.work .time', el => el.textContent), '00:25:00');
	// Seleccionar un par nuevo durante trabajo o descanso no debe iniciar ningún reloj.
	for (const [phase, index, work, rest] of [
		['work', 2, '00:50:00', '00:10:00'],
		['rest', 1, '01:30:00', '00:30:00']
	] as const) {
		await page.click('.' + phase + ' .play');
		await page.waitForSelector('.' + phase + '.on');
		await page.waitForSelector('.pick[aria-pressed="true"]');
		await page.click('.pick[aria-pressed="true"]');
		assert.equal((await readTimers()).flow.active, phase);
		const since = (await readTimers()).flow.since;
		const pick = '.pair:nth-child(' + index + ') .pick';
		await page.click(pick);
		await page.waitForNetworkIdle({ idleTime: 300 });
		for (const reload of [false, true]) {
			if (reload) await open('/flowtime', pick + '[aria-pressed="true"]');
			assert.equal(await page.$('.clock.on'), null);
			assert.equal(await page.$eval('.work .time', el => el.textContent), work);
			assert.equal(await page.$eval('.rest .time', el => el.textContent), rest);
			const { flow } = await readTimers();
			assert.equal(flow.active, phase);
			assert.equal(flow.since, since);
			assert.equal(await page.$$eval('.clock button.play:disabled', buttons => buttons.length), 2);
			await page.click('.work .play');
			assert.equal((await readTimers()).flow.since, since);
		}
		assert.equal(await page.$eval('#panel-h', el => el.textContent), 'Intervalos');
		assert.equal(await page.$$eval('#panel .pair.running .running-pair', els => els.length), 1);
		assert.equal(await page.$('.pick[aria-pressed="true"] + .running-pair'), null);
		for (const width of [1100, 400]) {
			await page.setViewport({ width, height: 820 });
			const aligned = await page.$eval('.pair.running', row => {
				const controls = row.querySelector('.running-pair')?.getBoundingClientRect();
				const idle = document.querySelector('.pair:not(.running)')?.getBoundingClientRect();
				const card = row.getBoundingClientRect();
				if (!controls || !idle || Math.abs(card.height - idle.height) > 1) return false;
				return controls.top >= card.top && controls.bottom <= card.bottom && controls.right <= card.right &&
					[...row.querySelectorAll('.pick span')].every(label => {
						const range = document.createRange();
						range.selectNodeContents(label);
						return range.getBoundingClientRect().right <= controls.left;
					});
			});
			assert.ok(aligned, `Controles del intervalo desalineados a ${width} px`);
			await page.screenshot({ path: out + '/intervalos-' + phase + '-' + width + '.png', fullPage: true });
		}
		await page.setViewport({ width: 1100, height: 820 });
		const before = await page.$eval('.running-pair span', e => e.textContent);
		await page.waitForFunction(value => document.querySelector('.running-pair span')?.textContent !== value, { timeout: 3000 }, before);
		await page.click('.running-pair button');
		assert.equal(await page.$('.nav-item .live'), null);
		await page.waitForSelector('.clock button.play:enabled');
		assert.equal((await readTimers()).flow.active, null);
		assert.equal(await page.$('.clock.on'), null);
		assert.equal(await page.$eval('.work .time', el => el.textContent), work);
		assert.equal(await page.$eval('.rest .time', el => el.textContent), rest);
	}
	console.log('Cuenta regresiva, cambio de par e historial OK');
} finally {
	await browser.close();
}
