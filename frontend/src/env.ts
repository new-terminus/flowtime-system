import { defineEnvVars } from '@sveltejs/kit/env';

// Variables de entorno del servidor del frontend.
export const variables = defineEnvVars({
	BACKEND_URL: {
		description: 'Dirección interna del backend al que se reenvía /api',
		schema: (value) => value || 'http://localhost:8095'
	}
});
