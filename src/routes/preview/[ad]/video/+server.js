// The preview video, without text, built the first time it is asked for.
import { error, redirect } from '@sveltejs/kit';
import { ModelError } from '#lib/server/model-error.js';
import { previewVideo } from '#lib/server/preview.js';

export async function GET({ params, url }) {
	let file;
	try {
		file = await previewVideo(Number(params.ad), url.searchParams.get('v'));
	} catch (caught) {
		if (caught instanceof ModelError) error(503, caught.message);
		throw caught;
	}
	if (!file) error(404, 'This preview is out of date');
	redirect(307, `/files/${file}`);
}
