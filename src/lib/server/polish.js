// Makes generated speech sound recorded in a small room: tidy pauses, gentle processing, one loudness.
import fs from 'node:fs/promises';
import path from 'node:path';
import { ffmpeg } from './ffmpeg.js';
import { fileExists, resolveData, saveFile } from './files.js';

const loudness = -16;
const quiet = '-45dB';
const roomFile = 'voice/room.wav';

// A bathroom or bedroom as an impulse response: a few early echoes and a short, soft tail. The same every time.
function roomResponse(rate = 48000) {
	const response = new Float32Array(Math.round(rate * 0.3));
	for (const [ms, gain] of [[7, 0.5], [11, -0.35], [17, 0.3], [23, -0.22], [31, 0.16]]) response[Math.round((ms * rate) / 1000)] += gain;

	let seed = 7;
	const noise = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 1073741824 - 1;
	let soft = 0;
	for (let i = Math.round(rate * 0.02); i < response.length; i++) {
		soft += 0.35 * (noise() - soft);
		response[i] += soft * 0.25 * Math.exp(-(i / rate - 0.02) / 0.045);
	}
	const energy = Math.sqrt(response.reduce((sum, value) => sum + value * value, 0));

	// 32-bit float WAV
	const wav = Buffer.alloc(44 + response.length * 4);
	wav.write('RIFF', 0);
	wav.writeUInt32LE(36 + response.length * 4, 4);
	wav.write('WAVEfmt ', 8);
	wav.writeUInt32LE(16, 16);
	wav.writeUInt16LE(3, 20);
	wav.writeUInt16LE(1, 22);
	wav.writeUInt32LE(rate, 24);
	wav.writeUInt32LE(rate * 4, 28);
	wav.writeUInt16LE(4, 32);
	wav.writeUInt16LE(32, 34);
	wav.write('data', 36);
	wav.writeUInt32LE(response.length * 4, 40);
	response.forEach((value, i) => wav.writeFloatLE(value / energy, 44 + i * 4));
	return wav;
}

async function room() {
	if (!(await fileExists(roomFile))) await saveFile(roomFile, roomResponse());
	return resolveData(roomFile);
}

// Silence off both ends, and no pause longer than about 0.6 s
const tidy = [
	'aresample=48000',
	'aformat=channel_layouts=mono',
	`silenceremove=start_periods=1:start_threshold=${quiet}:start_silence=0.03`,
	'areverse',
	`silenceremove=start_periods=1:start_threshold=${quiet}:start_silence=0.08`,
	'areverse',
	`silenceremove=stop_periods=-1:stop_threshold=${quiet}:stop_duration=0.6:stop_silence=0`
];

// Writes 24 kHz mono at -16 LUFS. Both paths are absolute.
export async function level(source, output) {
	const log = await ffmpeg(['-i', source, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { loglevel: 'info' });
	const measured = Number(log.match(/"input_i"\s*:\s*"(-?[\d.]+)"/)?.[1]);
	// Audio too short or quiet to measure is left near its level.
	const gain = Number.isFinite(measured) ? Math.max(-30, Math.min(30, loudness - measured)) : 0;
	const filter = `volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:level=false:attack=5:release=50,aresample=24000`;
	await ffmpeg(['-i', source, '-af', filter, '-c:a', 'pcm_s16le', output]);
}

// Polishes one take. `tempo` changes the pace without changing the pitch; `rawRate` marks headerless PCM input.
export async function polish({ source, output, tempo = 1, rawRate }) {
	const input = [...(rawRate ? ['-f', 's16le', '-ar', String(rawRate), '-ac', '1'] : []), '-i', resolveData(source)];
	const voice = [
		...tidy,
		tempo !== 1 && `atempo=${tempo}`,
		'highpass=f=80',
		'acompressor=threshold=0.125:ratio=2.5:attack=15:release=200',
		'asplit=2[dry][send]'
	];
	const graph = [
		`[0:a]${voice.filter(Boolean).join(',')}`,
		'[send][1:a]afir=dry=1:wet=1:gtype=-1:irnorm=-1[wet]',
		// The room stays very quiet under the voice.
		'[dry][wet]amix=inputs=2:weights=1 0.07:normalize=0:duration=longest[out]'
	].join(';');

	const target = resolveData(output);
	await fs.mkdir(path.dirname(target), { recursive: true });
	const shaped = `${target}.shaped.wav`;
	try {
		await ffmpeg([...input, '-i', await room(), '-filter_complex', graph, '-map', '[out]', '-c:a', 'pcm_f32le', shaped]);
		await level(shaped, target);
	} finally {
		await fs.rm(shaped, { force: true });
	}
}
