// The live preview on the Create page: the shots in order with the voice and music but without text, and each
// piece of text drawn by libass on its own see-through layer, which the page shows over the video in time.
import fs from 'node:fs/promises';
import path from 'node:path';
import { findAd } from './ads.js';
import { colour } from './clip.js';
import { ffmpeg } from './ffmpeg.js';
import { fileExists, removeFile, removeFolder, resolveData, saveFile } from './files.js';
import { addedFonts, fontsFrom } from './fonts.js';
import { fingerprint } from './hash.js';
import { toPng } from './png.js';
import { getSettings, musicTracks } from './settings.js';
import { fps, materials, resolveShot, shotsOf, timeline } from './shots.js';
import { groupWords } from './speech/captions.js';
import { editedCaptions, toAss, videoText } from './subtitles.js';
import { voiceLines } from './takes.js';
import { soundtrack } from './video.js';
import { currentVoiceover, latestVoiceover } from './voiceover.js';

// Half the video's size, which is plenty for the preview
const width = 540;
const height = 960;

// What the preview of an ad shows. The last voiceover is used as long as it says the words as they are now.
export function previewPlan(ad, shots) {
	const { lines } = voiceLines(ad);
	const says = (voiceover) =>
		Boolean(voiceover) && shots.length === lines.length && voiceover.lines.length === lines.length && voiceover.lines.every((line, i) => line.text === lines[i]);
	const voiceover = [currentVoiceover(ad), latestVoiceover(ad.id)].find(says) ?? null;

	if (!voiceover) {
		// Before there is a voiceover, the first words stand in for the captions.
		const words = (shots[0]?.text ?? '').split(/\s+/).filter(Boolean).map((text) => ({ text, start: 0, end: 2 }));
		const first = groupWords(words)[0];
		const text = videoText(ad, first ? [{ ...first, start: 0, end: 2 }] : []);
		return { ad, shots, text, captions: [], key: textKey(text) };
	}

	const frames = timeline(voiceover);
	const seconds = frames.reduce((total, count) => total + count, 0) / fps;
	const text = videoText(ad, voiceover.captions);
	// What is on screen in each shot: its clip, or its picture while it has none
	const pictures = shots.map((shot) => shot.clip ?? (shot.type === 'talking' ? shot.face?.file : shot.photo?.file) ?? null);
	return {
		ad,
		shots,
		voiceover,
		frames,
		seconds,
		text,
		captions: editedCaptions(ad, voiceover.captions),
		key: textKey(text),
		pictures,
		videoKey: fingerprint([voiceover.id, pictures, frames, ad.music])
	};
}

const textKey = (text) => fingerprint([text, addedFonts().map((font) => font.file)]);

// What the page needs to show the preview
export function previewState(ad, shots) {
	const plan = previewPlan(ad, shots);
	return {
		video: plan.videoKey ? `/preview/${ad.id}/video?v=${plan.videoKey}` : null,
		layers: plan.text.layers.map((layer, i) => ({ kind: layer.kind, start: layer.start, end: layer.end, src: `/preview/${ad.id}/text/${i}?v=${plan.key}` })),
		captions: plan.captions
	};
}

function planFor(adId) {
	const ad = findAd(adId);
	if (!ad) return null;
	const context = materials(ad);
	return previewPlan(ad, shotsOf(ad.id).map((shot) => resolveShot(shot, ad, context)));
}

// One build per file, however many requests ask for it
const building = (globalThis.hooklyPreviews ??= new Map());

function once(key, build) {
	if (!building.has(key)) building.set(key, build().finally(() => building.delete(key)));
	return building.get(key);
}

// Earlier previews of an ad are of no further use. Recent ones are left, as they may still be loading.
async function tidy(folder, kept) {
	const kind = kept.slice(0, kept.indexOf('-') + 1);
	for (const name of await fs.readdir(resolveData(folder))) {
		const target = resolveData(`${folder}/${name}`);
		const info = await fs.stat(target).catch(() => null);
		if (name === kept || !name.startsWith(kind) || !info || Date.now() - info.mtimeMs < 10 * 60_000) continue;
		await fs.rm(target, { recursive: true, force: true });
	}
}

async function buildVideo(plan, file) {
	const { ad, frames, pictures, seconds, voiceover } = plan;
	const settings = getSettings();
	const track = ad.music && musicTracks(settings.musicFolder)?.includes(ad.music) ? path.join(settings.musicFolder, ad.music) : null;
	const inputs = [];
	const filters = [];

	for (const [i, picture] of pictures.entries()) {
		const length = frames[i] / fps;
		const found = picture && (await fileExists(picture));
		// A still picture is one frame, held like the last frame of a short clip.
		if (found) inputs.push(['-i', resolveData(picture)]);
		else inputs.push(['-f', 'lavfi', '-i', `color=c=0x18181b:s=${width}x${height}:r=${fps}:d=${length}`]);
		filters.push(
			`[${i}:v]fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=increase:out_range=tv,crop=${width}:${height},setsar=1,format=yuv420p,` +
				`tpad=stop_mode=clone:stop_duration=${length.toFixed(3)},trim=end_frame=${frames[i]},setpts=PTS-STARTPTS[v${i}]`
		);
	}

	const voice = inputs.length;
	inputs.push(['-i', resolveData(voiceover.file)]);
	if (track) inputs.push(['-stream_loop', '-1', '-i', track]);
	filters.push(`${pictures.map((_, i) => `[v${i}]`).join('')}concat=n=${pictures.length}:v=1:a=0[video]`);
	filters.push(...soundtrack(seconds, voice, track ? voice + 1 : undefined));

	const part = `${file}.part.mp4`;
	await saveFile(part, '');
	await ffmpeg([
		...inputs.flat(),
		'-filter_complex', filters.join(';'),
		'-map', '[video]', '-map', '[audio]', '-t', seconds.toFixed(3),
		'-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', ...colour,
		'-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
		resolveData(part)
	]);
	await fs.rename(resolveData(part), resolveData(file));
}

// The preview video's file under data/, or null when the key is out of date
export async function previewVideo(adId, key) {
	const plan = planFor(adId);
	if (!plan?.videoKey || plan.videoKey !== key) return null;
	const folder = `ads/${adId}/preview`;
	const file = `${folder}/base-${key}.mp4`;
	if (!(await fileExists(file))) {
		await once(file, async () => {
			await buildVideo(plan, file);
			await tidy(folder, `base-${key}.mp4`);
		});
	}
	return file;
}

// ffmpeg draws see-through pictures with colours multiplied by their opacity, in the narrow TV range.
function straighten(pixels) {
	for (let i = 0; i < pixels.length; i += 4) {
		const alpha = pixels[i + 3];
		if (!alpha) continue;
		for (let channel = i; channel < i + 3; channel++) {
			const value = Math.round((((pixels[channel] * 255) / alpha - 16) * 255) / 219);
			pixels[channel] = Math.max(0, Math.min(255, value));
		}
	}
}

async function drawLayers(text, folder) {
	const count = text.layers.length;
	await saveFile(`${folder}/text.ass`, await toAss(text, { slots: true }));
	const cwd = resolveData(folder);
	await ffmpeg(
		[
			'-f', 'lavfi', '-i', `color=c=black@0.0:s=1080x1920:r=1:d=${count},format=rgba`,
			'-vf', `ass=text.ass:alpha=1:fontsdir=${fontsFrom(cwd)},scale=${width}:${height}:flags=area`,
			'-frames:v', String(count), '-f', 'rawvideo', '-pix_fmt', 'rgba', 'text.raw'
		],
		{ cwd }
	);
	const raw = await fs.readFile(resolveData(`${folder}/text.raw`));
	const size = width * height * 4;
	for (let i = 0; i < count; i++) {
		const pixels = raw.subarray(i * size, (i + 1) * size);
		straighten(pixels);
		await saveFile(`${folder}/${i}.png`, toPng(pixels, width, height));
	}
	await removeFile(`${folder}/text.raw`);
}

// One text layer as a PNG, or null when the key is out of date
export async function previewLayer(adId, index, key) {
	const plan = planFor(adId);
	if (!plan || plan.key !== key || !plan.text.layers[index]) return null;
	const folder = `ads/${adId}/preview`;
	const name = `text-${key}`;
	const done = `${folder}/${name}/done`;
	if (!(await fileExists(done))) {
		await once(done, async () => {
			await removeFolder(`${folder}/${name}`);
			await drawLayers(plan.text, `${folder}/${name}`);
			await saveFile(done, '');
			await tidy(folder, name);
		});
	}
	return fs.readFile(resolveData(`${folder}/${name}/${index}.png`));
}
