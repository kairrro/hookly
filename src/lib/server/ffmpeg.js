import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ModelError } from './model-error.js';

let found;

const list = (folder) => (fs.existsSync(folder) ? fs.readdirSync(folder) : []);

// A program that was already running when winget installed ffmpeg does not see it on PATH yet.
export function locate() {
	if (found && fs.existsSync(found)) return found;
	const winget = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
	const folders = [
		...(process.env.PATH ?? '').split(path.delimiter),
		...list(winget)
			.filter((name) => name.startsWith('Gyan.FFmpeg'))
			.flatMap((name) => list(path.join(winget, name)).map((version) => path.join(winget, name, version, 'bin')))
	];
	const program = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
	found = folders.map((folder) => path.join(folder, program)).find((file) => fs.existsSync(file));
	if (!found) throw new ModelError('ffmpeg was not found. Install it with: winget install Gyan.FFmpeg');
	return found;
}

// Runs ffmpeg and reports progress as a fraction of the expected output length. Resolves with the end of its log.
export function ffmpeg(args, { cwd, seconds, onprogress, loglevel = 'error' } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(locate(), ['-hide_banner', '-loglevel', loglevel, '-nostats', '-progress', 'pipe:1', '-y', ...args], {
			cwd,
			windowsHide: true
		});
		let errors = '';
		child.stderr.on('data', (chunk) => (errors = (errors + chunk).slice(-2000)));
		child.stdout.on('data', (chunk) => {
			const done = String(chunk).match(/out_time_us=\d+/g)?.at(-1);
			if (done && seconds) onprogress?.(Math.min(1, Number(done.split('=')[1]) / 1_000_000 / seconds));
		});
		child.on('error', reject);
		child.on('close', (code) => {
			if (code === 0) return resolve(errors);
			const reason = errors.trim().split('\n').slice(-3).join(' ') || `exit code ${code}`;
			reject(new ModelError(`ffmpeg failed: ${reason}`));
		});
	});
}
