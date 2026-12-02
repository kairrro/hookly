import fs from 'node:fs/promises';
import path from 'node:path';
import { ffmpeg } from './ffmpeg.js';
import { resolveData } from './files.js';
import { fps } from './shots.js';

// The photo is enlarged to 4x the output first, which keeps slow movement from jittering.
const width = 4320;
const height = 7680;

// Standard HD colour tags
export const colour = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];

const centreX = 'iw/2-(iw/zoom/2)';
const centreY = 'ih/2-(ih/zoom/2)';
const moves = {
	'zoom-in': (frames) => ({ z: `1+0.15*on/${frames}`, x: centreX, y: centreY }),
	'zoom-out': (frames) => ({ z: `1.15-0.15*on/${frames}`, x: centreX, y: centreY }),
	'pan-left': (frames) => ({ z: '1.12', x: `(iw-iw/zoom)*(1-on/${frames})`, y: centreY }),
	'pan-right': (frames) => ({ z: '1.12', x: `(iw-iw/zoom)*on/${frames}`, y: centreY })
};

// Fills a frame of the given size, with transparent parts on white.
export const onWhite = (w, h) =>
	[
		`[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1,format=rgba,split[photo][base]`,
		'[base]drawbox=color=white:replace=1:thickness=fill[white]',
		'[white][photo]overlay=format=auto'
	].join(';');

// Writes one shot's clip and its thumbnail.
async function encode(args, { frames, clip, thumbnail, onprogress }) {
	const output = resolveData(clip);
	await fs.mkdir(path.dirname(output), { recursive: true });
	await ffmpeg([...args, '-frames:v', String(frames), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', ...colour, output], {
		seconds: frames / fps,
		onprogress
	});
	await ffmpeg(['-ss', String(frames / fps / 2), '-i', output, '-frames:v', '1', '-vf', 'scale=270:480', resolveData(thumbnail)]);
}

// Animates one product photo into a 1080x1920 clip.
export async function renderProductClip({ photo, motion, frames, ...output }) {
	const { z, x, y } = moves[motion](frames);
	// Every clip gets the same colour range and matrix: joining JPEG and PNG shots would otherwise wash some out.
	const filter = `${onWhite(width, height)},scale=out_range=tv:out_color_matrix=bt709,format=yuv444p,zoompan=z='${z}':x='${x}':y='${y}':d=${frames}:s=1080x1920:fps=${fps},format=yuv420p[video]`;
	await encode(['-i', resolveData(photo), '-filter_complex', filter, '-map', '[video]'], { frames, ...output });
}

// Gives a generated clip the same shape as a product clip: 1080x1920, 30 fps, the exact length, no sound.
// `start` is how many seconds of the clip to skip, for a clip whose lips come later than the voice.
export async function fitClip({ source, frames, start = 0, ...output }) {
	const skip = Math.round(start * fps);
	const filter = [
		`fps=${fps}`,
		...(skip > 0 ? [`trim=start_frame=${skip}`, 'setpts=PTS-STARTPTS'] : []),
		'scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos:out_range=tv',
		'crop=1080:1920',
		'setsar=1',
		'format=yuv420p',
		'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709',
		// A clip that comes back a little short holds its last frame.
		`tpad=stop_mode=clone:stop_duration=${(frames / fps).toFixed(3)}`
	].join(',');
	await encode(['-i', resolveData(source), '-vf', filter], { frames, ...output });
}

// The face image as the 9:16 JPEG a model is given.
export async function cropFace(source, output) {
	await fs.mkdir(path.dirname(resolveData(output)), { recursive: true });
	await ffmpeg(['-i', resolveData(source), '-filter_complex', `${onWhite(1080, 1920)}[face]`, '-map', '[face]', '-frames:v', '1', '-q:v', '3', resolveData(output)]);
}

// A picture as a video model is given it for reference: a JPEG of up to 1536 px on its longer side and at
// least 480 on its shorter, with see-through parts on white.
export async function referenceImage(source, output) {
	await fs.mkdir(path.dirname(resolveData(output)), { recursive: true });
	const size = (side) => `'trunc(${side}*min(1536/max(iw,ih),max(1,480/min(iw,ih)))/2)*2'`;
	const filter = [
		`[0:v]scale=w=${size('iw')}:h=${size('ih')}:flags=lanczos,setsar=1,format=rgba,split[photo][base]`,
		'[base]drawbox=color=white:replace=1:thickness=fill[white]',
		'[white][photo]overlay=format=auto[picture]'
	].join(';');
	await ffmpeg(['-i', resolveData(source), '-filter_complex', filter, '-map', '[picture]', '-frames:v', '1', '-q:v', '3', resolveData(output)]);
}

// Part of the voiceover, padded with silence to the length asked for.
export async function cutAudio({ source, start, seconds, length, output }) {
	await fs.mkdir(path.dirname(resolveData(output)), { recursive: true });
	const filter = `atrim=start=${start.toFixed(4)}:duration=${seconds.toFixed(4)},asetpts=PTS-STARTPTS,apad=whole_dur=${length.toFixed(4)}`;
	await ffmpeg(['-i', resolveData(source), '-af', filter, '-c:a', 'pcm_s16le', resolveData(output)]);
}
