import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { BASE, launchBrowser } from './browser.ts';

const out = '../artifacts/relojes';
mkdirSync(out, { recursive: true });
const browser = await launchBrowser();
try {
	const page = await browser.newPage();
	page.setDefaultTimeout(6000);
	await page.setViewport({ width: 1100, height: 820 });
	await page.goto(BASE);
	await page.evaluate(async () => {
		const res = await fetch('/api/auth/signup', {
			method: 'POST', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ name: 'Pomodoro', email: `presets-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() })
		});
		if (!res.ok) throw Error(await res.text());
	});
	await page.goto(BASE + '/pomodoro');
	await page.waitForSelector('.new-preset:enabled');
	const toggle = '.tools [aria-controls="pomo-panel"]';
	const widthOpen = await page.$eval('.stage', el => el.clientWidth);
	await page.click(toggle);
	assert.ok(await page.$('#pomo-panel[hidden]'));
	assert.ok(await page.$eval('.stage', el => el.clientWidth) > widthOpen);
	await page.click(toggle);
	assert.equal(await page.$('.step'), null);
	await page.click('.new-preset');
	await page.click('.step:not(.r,.c) button:last-child');
	await page.click('.form-actions button:first-child');
	assert.equal(await page.$eval('.ptime', el => el.textContent), '25:00');
	await page.click('.new-preset');
	await page.waitForSelector('.save-preset:enabled');
	await page.click('.save-preset');
	await page.waitForSelector('.step', { hidden: true });
	await page.waitForSelector('.presets .pick[aria-pressed="true"]');
	await page.click('.new-preset');
	assert.ok(await page.$('.save-preset:disabled'));
	for (const selector of ['.step:not(.r,.c)', '.step.r', '.step.c']) {
		await page.click(selector + ' button:last-child');
	}
	await page.waitForSelector('.save-preset:enabled');
	await page.click('.save-preset');
	await page.waitForSelector('.presets li:nth-child(2)');
	assert.equal(await page.$('.step'), null);
	await page.waitForNetworkIdle();
	await page.reload();
	await page.waitForSelector('.presets li:nth-child(2) .pick:enabled');
	assert.equal(await page.$eval('.ptime', el => el.textContent), '30:00');
	await page.click('.presets li:last-child .pick');
	await page.waitForFunction(() => document.querySelector('.ptime')?.textContent === '25:00');
	assert.equal(await page.$('.stage.on'), null);
	assert.match(await page.$eval('.pick[aria-pressed="true"]', el => el.textContent), /5 min.*× 4/);
	assert.equal(await page.$('.save-preset'), null);
	for (const width of [1100, 400]) {
		await page.setViewport({ width, height: 820 });
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		await page.screenshot({ path: `${out}/pomodoro-presets-${width}.png`, fullPage: true });
	}
	await page.click(toggle);
	await page.click('.play');
	await page.waitForSelector('.presets .pick:disabled');
	assert.ok(await page.$('.nav-item[title="Pomodoro"] .live'));
	await page.click('.actions button:last-child');
	await page.click('.actions button:last-child');
	await page.waitForSelector('.pcycle i:nth-child(2).cur');
	for (const width of [1100, 400]) {
		await page.setViewport({ width, height: 820 });
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		await page.screenshot({ path: `${out}/pomodoro-reset-${width}.png`, fullPage: true });
	}
	await page.click('.play');
	assert.equal(await page.$('.nav-item .live'), null);
	assert.equal(await page.$('.presets .pick:enabled'), null);
	await page.click(toggle);
	await page.click('.presets .del');
	await page.waitForFunction(() => document.querySelectorAll('.presets li').length === 1);
	assert.equal(await page.$('.stage.on'), null);
	await page.click('.tools .finish-session');
	await page.waitForSelector('.pcycle i:first-child.cur');
	assert.equal(await page.$('.tools .finish-session'), null);
	assert.equal(await page.$('.stage.on'), null);
	await page.reload();
	await page.waitForSelector('#pomo-panel[hidden]');
	await page.click(toggle);
	await page.waitForSelector('.presets .pick:enabled');
	assert.ok(await page.$('.pcycle i:first-child.cur'));
	assert.equal(await page.$eval('.ptime', el => el.textContent), '25:00');
	console.log('Configuraciones de Pomodoro OK');
} finally {
	await browser.close();
}
