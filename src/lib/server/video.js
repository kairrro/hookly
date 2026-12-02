import fs from 'node:fs/promises';
import path from 'node:path';
import { colour } from './clip.js';
import { db, insert } from './db.js';
import { ffmpeg } from './ffmpeg.js';
import { fileExists, resolveData, saveFile } from './files.js';
import { fontsFrom } from './fonts.js';
import { fingerprint } from './hash.js';
import { getSettings } from './settings.js';
import { fps } from './shots.js';
import { toAss, videoText } from './subtitles.js';
import { toSrt } from './speech/captions.js';
import { videoSizes } from '#lib/config.js';

const musicVolume = 0.15;

export const latestVideo = (adId) => db.prepare('SELECT * FROM videos WHERE ad_id = ? ORDER BY id DESC LIMIT 1').get(adId);

// Changes whenever the finished video would come out differently.
export const videoFingerprint = (ad, voiceover, shots) => {
	const size = getSettings().clipResolution;
	// 720p is left out, so videos finished before sizes could be picked still count as up to date.
	return fingerprint([voiceover.id, shots.map((shot) => shot.clip), ad.music, videoText(ad, voiceover.captions), ...(size === '720p' ? [] : [size])]);
};

// Filters for the voice with quiet music under it, from the inputs holding each
export function soundtrack(seconds, voice, music) {
	const length = seconds.toFixed(3);
	const speech = `[${voice}:a]aresample=48000,apad=whole_dur=${length}`;
	if (music === undefined) return [`${speech}[audio]`];
	return [
		`${speech}[voice]`,
		`[${music}:a]aresample=48000,atrim=0:${length},volume=${musicVolume},afade=t=out:st=${Math.max(0, seconds - 1).toFixed(3)}:d=1[music]`,
		'[voice][music]amix=inputs=2:duration=first:normalize=0[audio]'
	];
}

// Joins the clips, burns in the captions, and mixes the voice with quiet music.
export async function assembleVideo({ ad, voiceover, shots, frames, onprogress }) {
	const settings = getSettings();
	const seconds = frames.reduce((total, count) => total + count, 0) / fps;
	const folder = `ads/${ad.id}/video-${Date.now()}`;
	const parts = { clips: shots.map((shot) => shot.clip), voiceover: voiceover.file, music: '' };

	if (ad.music) {
		const source = path.join(settings.musicFolder, ad.music);
		const bytes = await fs.readFile(source).catch(() => null);
		if (!bytes) throw new Error(`The music file ${ad.music} is no longer in the music folder. Pick another.`);
		// A copy, so the export stays the same even if the music folder changes.
		parts.music = `${folder}/music${path.extname(ad.music).toLowerCase()}`;
		await saveFile(parts.music, bytes);
	}

	const text = videoText(ad, voiceover.captions, settings);
	const captions = text.layers.filter((layer) => layer.kind === 'caption');
	if (captions.length) {
		parts.subtitles = `${folder}/captions.srt`;
		await saveFile(parts.subtitles, toSrt(captions));
	}

	const cwd = resolveData(folder);
	// Paths relative to the working folder need no escaping.
	const clips = shots.map((shot) => `file '${path.relative(cwd, resolveData(shot.clip)).replaceAll('\\', '/')}'`);
	await saveFile(`${folder}/clips.txt`, clips.join('\n'));
	if (text.layers.length) await saveFile(`${folder}/captions.ass`, await toAss(text));
	const burn = text.layers.length ? `ass=captions.ass:fontsdir=${fontsFrom(cwd)}` : 'null';
	// Everything is put together at 1080 x 1920, then shrunk to the size picked.
	const [width, height] = videoSizes[settings.clipResolution];
	const shrink = height < 1920 ? `,scale=${width}:${height}:flags=lanczos` : '';

	await ffmpeg(
		[
			'-f', 'concat', '-safe', '0', '-i', 'clips.txt',
			'-i', resolveData(voiceover.file),
			...(parts.music ? ['-stream_loop', '-1', '-i', resolveData(parts.music)] : []),
			'-filter_complex', [`[0:v]${burn}${shrink}[video]`, ...soundtrack(seconds, 1, parts.music ? 2 : undefined)].join(';'),
			'-map', '[video]', '-map', '[audio]', '-t', seconds.toFixed(3),
			'-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', ...colour,
			'-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
			'-movflags', '+faststart', 'video.mp4'
		],
		{ cwd, seconds, onprogress }
	);
	await ffmpeg(['-ss', String(Math.min(0.5, seconds / 2)), '-i', 'video.mp4', '-frames:v', '1', '-vf', 'scale=270:480', 'thumbnail.jpg'], { cwd });
	if (!(await fileExists(`${folder}/video.mp4`))) throw new Error('ffmpeg produced no video.');

	insert('videos', {
		ad_id: ad.id,
		brand_id: ad.brand_id,
		file: `${folder}/video.mp4`,
		thumbnail: `${folder}/thumbnail.jpg`,
		duration: seconds,
		fingerprint: videoFingerprint(ad, voiceover, shots),
		parts: JSON.stringify(parts)
	});
}
