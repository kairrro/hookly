import fs from 'node:fs/promises';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { resolveData } from '#lib/server/files.js';

// Only listed media types are served, so the database can never be downloaded.
const types = {
	'.jpg': 'image/jpeg',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.wav': 'audio/wav',
	'.mp4': 'video/mp4',
	'.srt': 'text/plain; charset=utf-8'
};

async function readRange(file, start, length) {
	const handle = await fs.open(file);
	try {
		const buffer = Buffer.alloc(length);
		await handle.read(buffer, 0, length, start);
		return buffer;
	} finally {
		await handle.close();
	}
}

export async function GET({ params, request }) {
	const type = types[path.extname(params.path).toLowerCase()];
	const file = type && resolveData(params.path);
	const info = file ? await fs.stat(file).catch(() => null) : null;
	if (!info?.isFile()) error(404, 'File not found');

	const headers = { 'content-type': type, 'cache-control': 'private, max-age=31536000, immutable', 'accept-ranges': 'bytes' };

	// Players ask for byte ranges in order to seek.
	const [, first, last] = request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/) ?? [];
	if (first === undefined) return new Response(await fs.readFile(file), { headers });

	const start = Number(first);
	const end = Math.min(last ? Number(last) : info.size - 1, info.size - 1);
	if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${info.size}` } });

	return new Response(await readRange(file, start, end - start + 1), {
		status: 206,
		headers: { ...headers, 'content-range': `bytes ${start}-${end}/${info.size}` }
	});
}
