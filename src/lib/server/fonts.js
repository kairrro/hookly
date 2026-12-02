// Fonts for the text on videos: the Windows ones, plus .ttf and .otf files added to data/fonts.
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './db.js';
import { ModelError } from './model-error.js';
import { builtInFonts } from '#lib/config.js';

export const fontsDir = path.join(dataDir, 'fonts');
fs.mkdirSync(fontsDir, { recursive: true });

const fontFile = /\.(ttf|otf|ttc)$/i;
const maxBytes = 30 * 1024 * 1024;
// 1.0, 'OTTO' and 'true'
const formats = [0x00010000, 0x4f54544f, 0x74727565];

// The full name inside a font file, which is what ffmpeg finds the font by. Null if it isn't a font.
export function readFont(bytes) {
	try {
		// A collection is named after its first font.
		const start = bytes.toString('latin1', 0, 4) === 'ttcf' ? bytes.readUInt32BE(12) : 0;
		if (!formats.includes(bytes.readUInt32BE(start))) return null;

		const tables = {};
		for (let i = 0; i < bytes.readUInt16BE(start + 4); i++) {
			const at = start + 12 + i * 16;
			tables[bytes.toString('latin1', at, at + 4)] = bytes.readUInt32BE(at + 8);
		}
		const table = tables.name;
		const strings = table + bytes.readUInt16BE(table + 4);
		const names = {};
		for (let i = 0; i < bytes.readUInt16BE(table + 2); i++) {
			const [platform, , language, id, length, offset] = [0, 2, 4, 6, 8, 10].map((n) => bytes.readUInt16BE(table + 6 + i * 12 + n));
			const raw = bytes.subarray(strings + offset, strings + offset + length);
			const text = platform === 1 ? raw.toString('latin1') : Buffer.from(raw).swap16().toString('utf16le');
			// An English Windows name wins over any other.
			const rank = platform !== 3 ? 1 : language === 0x409 ? 3 : 2;
			if (rank > (names[id]?.rank ?? 0)) names[id] = { rank, text };
		}
		const name = (names[4] ?? names[1])?.text.replace(/\0/g, '').trim();
		// A variable font only ever shows its default weight.
		return name ? { name, variable: 'fvar' in tables } : null;
	} catch {
		return null;
	}
}

const known = new Map();

// The added fonts, read again only when a file changes
export function addedFonts() {
	return fs
		.readdirSync(fontsDir)
		.filter((file) => fontFile.test(file))
		.sort((a, b) => a.localeCompare(b))
		.flatMap((file) => {
			const { mtimeMs, size } = fs.statSync(path.join(fontsDir, file));
			const stamp = `${mtimeMs}:${size}`;
			if (known.get(file)?.stamp !== stamp) known.set(file, { stamp, font: readFont(fs.readFileSync(path.join(fontsDir, file))) });
			const { font } = known.get(file);
			return font ? [{ file, ...font }] : [];
		});
}

// Every font to choose from, the added ones first
export const fontNames = () => [...new Set([...addedFonts().map((font) => font.name), ...builtInFonts])];

export async function addFont(upload) {
	if (!fontFile.test(upload.name)) throw new ModelError(`${upload.name} is not a .ttf or .otf font file.`);
	if (upload.size > maxBytes) throw new ModelError(`${upload.name} is over 30 MB.`);
	const bytes = Buffer.from(await upload.arrayBuffer());
	const font = readFont(bytes);
	// A comma would break the subtitle file, which is a list separated by commas.
	if (!font || /[,\r\n]/.test(font.name) || font.name.startsWith('@')) throw new ModelError(`${upload.name} could not be read as a font.`);
	if (fontNames().includes(font.name)) throw new ModelError(`${font.name} is already in the list.`);

	const { name, ext } = path.parse(upload.name.replace(/[^\w .()-]+/g, '_'));
	let file = `${name}${ext}`;
	for (let n = 2; fs.existsSync(path.join(fontsDir, file)); n++) file = `${name}-${n}${ext}`;
	fs.writeFileSync(path.join(fontsDir, file), bytes);
	return font;
}

// Only a file the list knows can be removed.
export function removeFont(file) {
	if (addedFonts().some((font) => font.file === file)) fs.rmSync(path.join(fontsDir, file));
}

// The fonts folder as ffmpeg is given it from a working folder: a relative path needs no escaping.
export const fontsFrom = (cwd) => path.relative(cwd, fontsDir).replaceAll('\\', '/');
