// Keeps the lips of an AI clip in step with the voice that is heard over it.
//
// A model that is given the voice returns it as the clip's own sound, and Wan 3.0 returns it a steady 0.28 s late,
// with the lips following that late sound. The finished video plays the voice from the start of the shot, so the
// picture has to start earlier by the same amount. This measures how late the sound is, by comparing how loud the
// voice that was sent and the sound that came back are over time. It costs nothing and changes nothing unless the
// two are clearly the same voice, shifted.
import { spawn } from 'node:child_process';
import { locate } from './ffmpeg.js';
import { fileExists, resolveData } from './files.js';

const rate = 8000;
// Loudness is taken every 20 ms
const step = 160;
// A sound up to a second late is looked for
const longest = 50;
// Later than this is worth correcting, and the two must match at least this well
const shortest = 3;
const clear = 0.8;

// How loud a file's sound is every 20 ms. Empty when it has none.
function loudness(file) {
	return new Promise((resolve) => {
		const chunks = [];
		let child;
		try {
			child = spawn(locate(), ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { windowsHide: true });
		} catch {
			return resolve([]);
		}
		child.stdout.on('data', (chunk) => chunks.push(chunk));
		child.stderr.on('data', () => {});
		child.on('error', () => resolve([]));
		child.on('close', (code) => {
			if (code !== 0) return resolve([]);
			const bytes = Buffer.concat(chunks);
			const samples = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - (bytes.length % 4)));
			const values = [];
			for (let i = 0; i + step <= samples.length; i += step) {
				let sum = 0;
				for (let j = 0; j < step; j++) sum += samples[i + j] ** 2;
				values.push(Math.sqrt(sum / step));
			}
			resolve(values);
		});
	});
}

// How alike the two are when the second is read `lag` steps later (1 is identical in shape, 0 is unrelated)
function alike(sent, heard, lag) {
	const n = Math.min(sent.length, heard.length - lag);
	if (n < 10) return 0;
	let a = 0;
	let b = 0;
	for (let i = 0; i < n; i++) {
		a += sent[i];
		b += heard[i + lag];
	}
	a /= n;
	b /= n;
	let both = 0;
	let left = 0;
	let right = 0;
	for (let i = 0; i < n; i++) {
		const x = sent[i] - a;
		const y = heard[i + lag] - b;
		both += x * y;
		left += x * x;
		right += y * y;
	}
	return left && right ? both / Math.sqrt(left * right) : 0;
}

// How many seconds later the sound of `clip` comes than the voice in `voice`. 0 when it is not that voice, is on
// time, or is too different to be sure.
export async function soundLag(clip, voice) {
	const [sent, heard] = await Promise.all([loudness(voice), loudness(clip)]);
	if (sent.length < 25 || heard.length < 25) return 0;
	let best = { lag: 0, match: -1 };
	let onTime = 0;
	for (let lag = 0; lag <= longest; lag++) {
		const match = alike(sent, heard, lag);
		if (lag === 0) onTime = match;
		if (match > best.match) best = { lag, match };
	}
	// A best match at the edge of what is searched may be a later one, so it is not trusted
	const sure = best.match >= clear && best.match - onTime >= 0.2 && best.lag >= shortest && best.lag < longest;
	return sure ? (best.lag * step) / rate : 0;
}

// How many seconds to skip at the start of a finished clip so its lips meet the voice it was made for. The voice
// that was sent is named in the request saved with the clip.
export async function lateStart(clip) {
	try {
		const voice = String(clip.request ?? '').match(/"([^"]+-voice\.wav)"/)?.[1];
		if (!voice || !clip.file || !(await fileExists(voice)) || !(await fileExists(clip.file))) return 0;
		return await soundLag(resolveData(clip.file), resolveData(voice));
	} catch {
		return 0;
	}
}
