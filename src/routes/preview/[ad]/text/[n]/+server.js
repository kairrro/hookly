// One caption of the preview, drawn on a see-through layer the size of the video.
import { error } from '@sveltejs/kit';
import { ModelError } from '#lib/server/model-error.js';
import { previewLayer } from '#lib/server/preview.js';

export async function GET({ params, url }) {
	let image;
	try {
		image = await previewLayer(Number(params.ad), Number(params.n), url.searchParams.get('v'));
	} catch (caught) {
		if (caught instanceof ModelError) error(503, caught.message);
		throw caught;
	}
	if (!image) error(404, 'This preview is out of date');
	// The address changes whenever the picture would.
	return new Response(image, { headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=31536000, immutable' } });
}
