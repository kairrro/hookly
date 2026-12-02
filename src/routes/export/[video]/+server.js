import fs from 'node:fs/promises';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { resolveData } from '#lib/server/files.js';
import { zip } from '#lib/server/zip.js';
import { slug } from '#lib/slug.js';

// Everything that went into a video, ready to import into CapCut.
export async function GET({ params }) {
	const video = db
		.prepare('SELECT v.id, v.parts, b.name AS brand FROM videos v JOIN brands b ON b.id = v.brand_id WHERE v.id = ?')
		.get(Number(params.video));
	if (!video) error(404, 'This video does not exist');

	const parts = JSON.parse(video.parts);
	const files = [
		...parts.clips.map((file, index) => [`clips/${String(index + 1).padStart(2, '0')}.mp4`, file]),
		['voiceover.wav', parts.voiceover],
		// A video made with captions off has none.
		...(parts.subtitles ? [['captions.srt', parts.subtitles]] : []),
		...(parts.music ? [[`music${path.extname(parts.music)}`, parts.music]] : [])
	];
	const entries = await Promise.all(
		files.map(async ([name, file]) => ({ name, data: await fs.readFile(resolveData(file)) }))
	).catch(() => error(404, 'Some of the files for this video are missing. Generate it again.'));

	// Non-Latin brand names need the encoded form of the file name.
	const filename = `${slug(video.brand)}-capcut-${video.id}.zip`;
	return new Response(zip(entries), {
		headers: {
			'content-type': 'application/zip',
			'content-disposition': `attachment; filename="capcut-${video.id}.zip"; filename*=UTF-8''${encodeURIComponent(filename)}`
		}
	});
}
