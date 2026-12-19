import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-node';
import { defineConfig } from 'vite';

// En desarrollo (`npm run dev`), Vite reenvía /api al backend.
// En el contenedor, el servidor Node lo hace en src/hooks.server.ts.
const backend = process.env.BACKEND_URL ?? 'http://localhost:8095';

export default defineConfig({
	plugins: [sveltekit({ adapter: adapter() })],
	server: {
		proxy: { '/api': { target: backend, changeOrigin: true } }
	}
});
