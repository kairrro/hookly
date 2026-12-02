// SvelteKit skips its cross-site check under `vite dev`, which is how this app runs.
export function handle({ event, resolve }) {
	const { request, url } = event;
	const safe = request.method === 'GET' || request.method === 'HEAD';

	if (!safe && request.headers.get('origin') !== url.origin) {
		return new Response('Cross-site requests are forbidden', { status: 403 });
	}

	return resolve(event);
}
