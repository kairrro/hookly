// Whisper supplies the timing; the words and their spelling come from the script.

const plain = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// Longest common subsequence: index pairs where the script and what was heard agree.
function matches(script, heard) {
	const table = Array.from({ length: script.length + 1 }, () => new Uint16Array(heard.length + 1));
	for (let i = script.length - 1; i >= 0; i--) {
		for (let j = heard.length - 1; j >= 0; j--) {
			table[i][j] = script[i] === heard[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
		}
	}

	const pairs = [];
	for (let i = 0, j = 0; i < script.length && j < heard.length; ) {
		if (script[i] === heard[j]) pairs.push([i++, j++]);
		else if (table[i + 1][j] >= table[i][j + 1]) i++;
		else j++;
	}
	return pairs;
}

// Splits a stretch of time between words according to their length.
function share(words, from, to) {
	const total = words.reduce((sum, word) => sum + word.length + 1, 0);
	let start = from;
	return words.map((text) => {
		const end = start + ((Math.max(to, from) - from) * (text.length + 1)) / total;
		const timed = { text, start, end };
		start = end;
		return timed;
	});
}

export function timeWords(line, heard, window) {
	// A lone dash or similar stays attached to the word before it.
	const words = [];
	for (const token of line.split(/\s+/).filter(Boolean)) {
		if (!plain(token) && words.length) words[words.length - 1] += ` ${token}`;
		else words.push(token);
	}

	// A word the model placed outside this line is no help with timing it.
	const near = heard.filter((word) => word.end >= window.start && word.start <= window.end);
	const anchors = [[-1, -1], ...matches(words.map(plain), near.map((word) => plain(word.text))), [words.length, near.length]];
	const timed = anchors.slice(1).flatMap(([i, j], index) => {
		const [lastI, lastJ] = anchors[index];
		const between = words.slice(lastI + 1, i);
		const unmatched = near.slice(lastJ + 1, j);
		const from = unmatched[0]?.start ?? near[lastJ]?.end ?? window.start;
		const to = unmatched.at(-1)?.end ?? near[j]?.start ?? window.end;
		const shared = between.length ? share(between, from, to) : [];
		return i < words.length ? [...shared, { text: words[i], start: near[j].start, end: near[j].end }] : shared;
	});

	// Keep every word inside its line and in order.
	let earliest = window.start;
	return timed.map(({ text, start, end }) => {
		const from = Math.min(Math.max(start, earliest), window.end);
		earliest = from;
		return { text, start: from, end: Math.min(Math.max(end, from), window.end) };
	});
}

const pause = /[.!?,;:…]["')]?$/;
const abbreviation = /^(mr|mrs|ms|dr|prof|st|jr|sr|vs|etc|e\.g|i\.e)\.$/i;

// Short on-screen phrases: up to four words, breaking at punctuation, never leaving one word over.
export function groupWords(words, maxWords = 4, maxLength = 22) {
	const captions = [];
	let group = [];

	words.forEach((word, index) => {
		group.push(word);
		const text = group.map((item) => item.text).join(' ');
		const left = words.length - index - 1;
		const full = group.length >= maxWords || text.length >= maxLength;

		if (!left || (pause.test(word.text) && !abbreviation.test(word.text)) || (full && left > 1)) {
			captions.push({ text, start: group[0].start, end: word.end });
			group = [];
		}
	});

	return captions;
}

// Captions that start together would show on top of each other.
export const stacked = (captions) => captions.some((caption, index) => index && caption.start <= captions[index - 1].start);

export function buildCaptions(lines, windows, heard, duration) {
	const words = heard
		.filter((word) => Number.isFinite(word.start))
		.map((word) => ({ ...word, end: word.end ?? word.start + 0.2 }));

	const captions = lines.flatMap((line, index) => {
		// A heard word belongs to the line whose stretch of audio holds its middle.
		const from = index ? (windows[index - 1].end + windows[index].start) / 2 : 0;
		const to = windows[index + 1] ? (windows[index].end + windows[index + 1].start) / 2 : Infinity;
		const mine = words.filter(({ start, end }) => (start + end) / 2 >= from && (start + end) / 2 < to);
		const phrases = groupWords(timeWords(line, mine, windows[index]));
		// If the timing came out unusable, the line is spread evenly over its audio instead.
		return stacked(phrases) ? groupWords(timeWords(line, [], windows[index])) : phrases;
	});

	const round = (seconds) => Math.round(seconds * 1000) / 1000;
	return captions.map(({ text, start, end }, index) => {
		const next = captions[index + 1]?.start ?? duration;
		// Close small gaps so captions do not flicker.
		return { text, start: round(start), end: round(Math.max(next - end < 0.35 ? next : end, start + 0.1)) };
	});
}

function timestamp(seconds) {
	const ms = Math.round(seconds * 1000);
	const pad = (value, width = 2) => String(value).padStart(width, '0');
	return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export const toSrt = (captions) =>
	captions.map(({ text, start, end }, index) => `${index + 1}\n${timestamp(start)} --> ${timestamp(end)}\n${text}\n`).join('\n');
