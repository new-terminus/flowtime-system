import puppeteer from 'puppeteer-core';

export const BASE = process.env.BASE ?? 'http://127.0.0.1:5180';

export function launchBrowser({ disableGpu = true } = {}) {
	const executablePath = process.env.CHROME_PATH;
	const args = ['--no-first-run', '--no-default-browser-check', '--lang=es-ES'];
	if (disableGpu) args.push('--disable-gpu');
	return puppeteer.launch({
		...(executablePath ? { executablePath } : { channel: 'chrome' }),
		headless: true,
		pipe: true,
		args
	});
}
