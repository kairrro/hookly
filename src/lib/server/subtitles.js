// The captions of a video as an ASS file for ffmpeg's libass. The preview and the export are drawn from the
// same file, so they look the same.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { ffmpeg } from './ffmpeg.js';
import { removeFolder, resolveData, saveFile } from './files.js';
import { fontNames, fontsFrom } from './fonts.js';
import { getSettings } from './settings.js';
import { builtInFonts, captionLooks } from '#lib/config.js';

const width = 1080;
const height = 1920;
const side = 90;

const places = {
	top: { align: 8, margin: 260 },
	middle: { align: 5, margin: 0 },
	// Clear of the caption and buttons that social apps draw along the bottom
	bottom: { align: 2, margin: 380 }
};

const lookOf = (value) => captionLooks.find((look) => look.value === value) ?? captionLooks[0];

// The saved style of one kind of text, with a font that still exists
function styleOf(kind, settings, fonts) {
	const font = settings[`${kind}Font`];
	return {
		font: fonts.includes(font) ? font : 'Arial Black',
		size: Number(settings[`${kind}Size`]),
		position: settings[`${kind}Position`],
		look: lookOf(settings[`${kind}Look`]).value
	};
}

function parse(json) {
	try {
		return JSON.parse(json) ?? {};
	} catch {
		return {};
	}
}

// Every caption with the user's edit, if any. Its key is its words, and which time they come up.
export function editedCaptions(ad, captions) {
	const edits = parse(ad.caption_edits);
	const seen = new Map();
	return captions.map(({ text, start, end }) => {
		seen.set(text, (seen.get(text) ?? 0) + 1);
		const key = `${text}#${seen.get(text)}`;
		return { key, original: text, text: edits[key] ?? text, start, end };
	});
}

export const shownCaptions = (ad, captions) =>
	ad.captions_on === 0
		? []
		: editedCaptions(ad, captions)
				.filter((caption) => caption.text.trim())
				.map(({ text, start, end }) => ({ text, start, end }));

// Everything written on a video, with the style it is drawn in
export function videoText(ad, captions, settings = getSettings()) {
	return {
		styles: { caption: styleOf('caption', settings, fontNames()) },
		layers: shownCaptions(ad, captions).map((caption) => ({ kind: 'caption', ...caption }))
	};
}

function clock(seconds) {
	const cs = Math.round(seconds * 100);
	const pad = (value) => String(value).padStart(2, '0');
	return `${Math.floor(cs / 360_000)}:${pad(Math.floor(cs / 6000) % 60)}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`;
}

// Braces and backslashes are commands in ASS, so they are replaced.
const clean = (text) => text.replace(/\\/g, '/').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\s+/g, ' ').trim();

const hex = (value) => Math.round(value).toString(16).padStart(2, '0');
// '#rrggbb' the way ASS writes it, blue first
const bgr = (colour) => `${colour.slice(5, 7)}${colour.slice(3, 5)}${colour.slice(1, 3)}`;
const ass = (colour, see = 0) => `&H${hex(see * 255)}${bgr(colour)}`.toUpperCase();

function styleLine(name, { font, size, position, look }) {
	const { text, edge, halo, box } = lookOf(look);
	// Bold is only added to Windows fonts that aren't already heavy; an added font is used as it is.
	const bold = builtInFonts.includes(font) && !/Black|Impact/.test(font) ? -1 : 0;
	const border = box ? 0 : halo ? Math.max(2, Math.round(size / 16)) : Math.max(2, Math.round(size / 14));
	const around = halo ? ass('#000000', 0.35) : ass(edge ?? text);
	const { align, margin } = places[position] ?? places.bottom;
	return `Style: ${name},${font},${size},${ass(text)},${ass(text)},${around},${around},${bold},0,0,0,100,100,0,0,1,${border},0,${align},${side},${side},${margin},1`;
}

const document = (styles, events, size = [width, height]) =>
	[
		'[Script Info]',
		'ScriptType: v4.00+',
		`PlayResX: ${size[0]}`,
		`PlayResY: ${size[1]}`,
		'WrapStyle: 0',
		'ScaledBorderAndShadow: yes',
		'',
		'[V4+ Styles]',
		'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
		...styles,
		'',
		'[Events]',
		'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
		...events,
		''
	].join('\n');

const dialogue = (layer, start, end, style, text) => `Dialogue: ${layer},${clock(start)},${clock(end)},${style},,0,0,0,,${text}`;

// How wide lines come out in a font, and how high its capitals sit, read off ffmpeg's drawing of them
const measured = new Map();

async function measure(style, lines) {
	const key = (line) => JSON.stringify([style.font, style.size, line]);
	const missing = [...new Set(['H', ...lines])].filter((line) => !measured.has(key(line)));
	if (missing.length) {
		const canvas = [6000, style.size * 3];
		const folder = `measure/${crypto.randomUUID()}`;
		const events = missing.map((line, i) =>
			dialogue(0, i, i + 1, 'line', `{\\an5\\pos(${canvas[0] / 2},${canvas[1] / 2})\\q2\\bord0\\1c&HFFFFFF&}${line}`)
		);
		await saveFile(`${folder}/measure.ass`, document([styleLine('line', { ...style, look: 'outline', position: 'middle' })], events, canvas));
		try {
			const cwd = resolveData(folder);
			await ffmpeg(
				[
					'-f', 'lavfi', '-i', `color=c=black:s=${canvas.join('x')}:r=1:d=${missing.length}`,
					'-vf', `ass=measure.ass:fontsdir=${fontsFrom(cwd)},bbox=min_val=40,metadata=mode=print:file=boxes.txt`,
					'-frames:v', String(missing.length), '-f', 'null', '-'
				],
				{ cwd }
			);
			const boxes = (await fs.readFile(resolveData(`${folder}/boxes.txt`), 'utf8')).split(/^frame:/m).slice(1);
			const found = new Map(
				boxes.map((box) => {
					const value = (name) => Number(box.match(new RegExp(`lavfi\\.bbox\\.${name}=(\\d+)`))?.[1]);
					return [Number(box.match(/^\d+/)[0]), { width: value('w'), top: value('y1') - canvas[1] / 2, bottom: value('y2') - canvas[1] / 2 }];
				})
			);
			missing.forEach((line, i) => measured.set(key(line), found.get(i) ?? { width: 0, top: 0, bottom: 0 }));
		} finally {
			await removeFolder(folder);
		}
	}
	return (line) => measured.get(key(line));
}

// Words packed into lines of up to this many characters
function fill(words, limit) {
	const lines = [];
	for (const word of words) {
		if (lines.length && `${lines.at(-1)} ${word}`.length <= limit) lines[lines.length - 1] += ` ${word}`;
		else lines.push(word);
	}
	return lines;
}

// The text as one line if it fits the width, else as few lines of about equal length as fit
async function wrap(text, style, room) {
	const whole = await measure(style, [text]);
	if (whole(text).width <= room) return { lines: [text], sizes: whole };

	const words = text.split(' ');
	const longest = Math.max(...words.map((word) => word.length));
	// About as many characters as fit, judged by the whole line's width
	for (let limit = Math.floor((text.length * room) / whole(text).width); ; limit -= 2) {
		let even = limit;
		while (even > longest && fill(words, even - 1).length === fill(words, limit).length) even--;
		const lines = fill(words, even);
		const sizes = await measure(style, lines);
		// A single word too wide for the screen is left as it is.
		if (limit <= longest || lines.every((line) => sizes(line).width <= room)) return { lines, sizes };
	}
}

// A rectangle with round corners, as an ASS drawing
function rounded(w, h, r) {
	const k = Math.round(r * 0.45);
	return `m ${r} 0 l ${w - r} 0 b ${w - k} 0 ${w} ${k} ${w} ${r} l ${w} ${h - r} b ${w} ${h - k} ${w - k} ${h} ${w - r} ${h} l ${r} ${h} b ${k} ${h} 0 ${h - k} 0 ${h - r} l 0 ${r} b 0 ${k} ${k} 0 ${r} 0`;
}

// One caption as ASS events: [layer, text]. A label look draws a box behind each line.
async function draw(text, style) {
	const { box, see = 0, halo } = lookOf(style.look);
	if (!box) return [[1, `${halo ? `{\\blur${Math.round(style.size / 10)}}` : ''}${text}`]];

	const pad = Math.round(style.size * 0.32);
	const tall = Math.round(style.size * 1.12);
	const gap = Math.round(style.size * 0.08);
	const { lines, sizes } = await wrap(text, style, width - 2 * side - 2 * pad);
	const total = lines.length * tall + (lines.length - 1) * gap;
	const top = { top: places.top.margin, middle: (height - total) / 2, bottom: height - places.bottom.margin - total }[style.position];
	// Moves the text so its capitals sit in the middle of the box.
	const lift = -(sizes('H').top + sizes('H').bottom) / 2;

	return lines.flatMap((line, i) => {
		const wide = sizes(line).width + 2 * pad;
		const y = Math.round(top + i * (tall + gap));
		const shape = `{\\an7\\pos(${Math.round((width - wide) / 2)},${y})\\p1\\bord0\\1c&H${bgr(box).toUpperCase()}&\\1a&H${hex(see * 255).toUpperCase()}&}${rounded(wide, tall, Math.round(style.size * 0.24))}{\\p0}`;
		return [
			[0, shape],
			[1, `{\\an5\\pos(${width / 2},${Math.round(y + tall / 2 + lift)})\\q2}${line}`]
		];
	});
}

// The ASS file for a video's text. With `slots`, each layer is shown alone for one second, in order, so each
// can be drawn on its own for the preview.
export async function toAss({ styles, layers }, { slots = false } = {}) {
	// Every label's text is measured in one go, which is much faster than one at a time.
	if (layers.length && lookOf(styles.caption.look).box) await measure(styles.caption, layers.map((layer) => clean(layer.text)));
	const events = [];
	for (const [index, layer] of layers.entries()) {
		const [start, end] = slots ? [index, index + 1] : [layer.start, layer.end];
		for (const [order, text] of await draw(clean(layer.text), styles.caption)) events.push(dialogue(order, start, end, 'caption', text));
	}
	return document([styleLine('caption', styles.caption)], events);
}
