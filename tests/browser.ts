import puppeteer, { type Page } from 'puppeteer-core';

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

/** Acceso de las capturas privadas desde una página del mismo origen. */
export async function loginDemo(page: Page) {
	const status = await page.evaluate(async () => {
		const response = await fetch('/api/auth/login', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email: 'nora@ejemplo.com', password: 'flowtime' })
		});
		return response.status;
	});
	if (status !== 200) throw new Error(`No se pudo iniciar sesión con la cuenta de ejemplo (${status}). Se requiere flowtime seed.`);
}
