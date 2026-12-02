import fs from 'node:fs';
import path from 'node:path';
import { dataDir, db } from './db.js';
import { defaultClipModel, defaultClipPrompt } from '#lib/config.js';

const defaultMusic = path.join(dataDir, 'music');
fs.mkdirSync(defaultMusic, { recursive: true });

const defaults = {
	openrouterKey: '',
	monthlyLimit: '10',
	scriptProvider: 'openrouter',
	openrouterModel: 'anthropic/claude-haiku-5.5',
	ollamaModel: 'llama3.2:3b',
	speechModel: 'google/gemini-3.8-flash-tts',
	// The line the voice test page reads
	voiceSample: 'Okay so... real quick, before you scroll. Honestly, I almost didn\'t post this, but here we are.',
	captionFont: 'Arial Black',
	captionSize: '72',
	captionPosition: 'bottom',
	captionLook: 'outline',
	// The video model of AI clips, and how a clip is asked for
	clipModel: defaultClipModel,
	// The size of AI videos and of the finished ad
	clipResolution: '720p',
	clipPrompt: defaultClipPrompt,
	musicFolder: defaultMusic
};

export function getSettings() {
	// Rows for settings that no longer exist are ignored, so an old secret is never sent to the browser.
	const rows = db.prepare('SELECT key, value FROM settings').all().filter((row) => row.key in defaults);
	return { ...defaults, ...Object.fromEntries(rows.map((row) => [row.key, row.value])) };
}

export function saveSettings(values) {
	const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
	db.transaction(() => {
		for (const [key, value] of Object.entries(values)) upsert.run(key, String(value));
	})();
}

export function musicTracks(folder) {
	try {
		return fs.readdirSync(folder).filter((name) => /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(name));
	} catch {
		return null;
	}
}
