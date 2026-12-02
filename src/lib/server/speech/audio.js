// Mono audio as Float32Array samples between -1 and 1.

// Reads the 16-bit mono WAV files this app and ffmpeg write.
export function readWav(buffer) {
	let at = 12;
	let rate = 24000;
	while (at + 8 <= buffer.length) {
		const id = buffer.toString('ascii', at, at + 4);
		const size = buffer.readUInt32LE(at + 4);
		if (id === 'fmt ') rate = buffer.readUInt32LE(at + 12);
		if (id === 'data') {
			const count = Math.min(size, buffer.length - at - 8) >> 1;
			return { rate, samples: Float32Array.from({ length: count }, (_, i) => buffer.readInt16LE(at + 8 + i * 2) / 32767) };
		}
		at += 8 + size + (size % 2);
	}
	throw new Error('Not a WAV file.');
}

// Joins the parts with a short pause and reports where each one starts and ends.
export function join(parts, rate, { pause = 0.15 } = {}) {
	const gaps = parts.map((_, i) => (i === parts.length - 1 ? 0 : Math.round(pause * rate)));
	const samples = new Float32Array(parts.reduce((total, part, i) => total + part.length + gaps[i], 0));

	let offset = 0;
	const windows = parts.map((part, i) => {
		samples.set(part, offset);
		const window = { start: offset / rate, end: (offset + part.length) / rate };
		offset += part.length + gaps[i];
		return window;
	});

	return { samples, windows };
}

export function resample(samples, from, to) {
	const output = new Float32Array(Math.floor((samples.length * to) / from));
	for (let i = 0; i < output.length; i++) {
		const position = (i * from) / to;
		const before = Math.floor(position);
		const after = Math.min(before + 1, samples.length - 1);
		output[i] = samples[before] + (samples[after] - samples[before]) * (position - before);
	}
	return output;
}

// 16-bit PCM, which every editor opens
export function toWav(samples, rate) {
	const bytes = samples.length * 2;
	const wav = Buffer.alloc(44 + bytes);
	wav.write('RIFF', 0);
	wav.writeUInt32LE(36 + bytes, 4);
	wav.write('WAVEfmt ', 8);
	wav.writeUInt32LE(16, 16);
	wav.writeUInt16LE(1, 20);
	wav.writeUInt16LE(1, 22);
	wav.writeUInt32LE(rate, 24);
	wav.writeUInt32LE(rate * 2, 28);
	wav.writeUInt16LE(2, 32);
	wav.writeUInt16LE(16, 34);
	wav.write('data', 36);
	wav.writeUInt32LE(bytes, 40);
	samples.forEach((sample, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2));
	return wav;
}
