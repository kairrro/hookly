// "Make video" and a shot's own button: work out what is missing and what it costs, ask once, then queue it all.
import { fingerprint } from './hash.js';
import { ModelError } from './model-error.js';
import { alreadyRunning, enqueue, isBusy } from './queue.js';
import { quoteRewrite } from './rewrite.js';
import { getSettings } from './settings.js';
import { locate as findTunnelTool } from './share.js';
import {
	fps,
	guessSeconds,
	isCurrent,
	materials,
	pauseSeconds,
	resolveShot,
	serves,
	shotsOf,
	tailSeconds,
	timeline
} from './shots.js';
import { budget, fits, overLimit } from './spend.js';
import { needsRewrite, takeOrders, voiceLines } from './takes.js';
import { clipOption, needsLink, planOf, priceClip, unpriced } from './talking.js';
import { quoteTakes } from './tts.js';
import { currentVoiceover } from './voiceover.js';
import { takesPerLine } from '#lib/config.js';

// Words a spoken rewrite may add to a line, so its takes are not priced too low
const added = 'okay so, honestly, like, you know';

const roundUp = (usd) => Math.max(0, Math.ceil(usd * 10_000 - 1e-6)) / 10_000;

// What the voice needs first: the spoken version written, and takes for the lines without any.
async function voiceWork(ad, state) {
	const rewrite = needsRewrite(ad);
	if (!rewrite && state.problem) throw new ModelError(state.problem);

	// Spoken lines that don't exist yet are priced from the script, with room for the added words.
	const orders = rewrite
		? [...new Set(voiceLines(ad).script)].map((line) => ({
				settings: state.settings,
				key: line,
				text: `${line} ${added}`,
				count: takesPerLine,
				made: []
			}))
		: takeOrders(state, state.lines.filter((line) => !line.takes.length));

	return {
		rewrite: rewrite ? await quoteRewrite(ad) : null,
		takes: orders.length ? await quoteTakes(orders) : null,
		// Changes when what would be spoken, or how, changes
		content: [rewrite, state.settings, orders.map((order) => order.key)]
	};
}

// How long an AI clip's shot will last: known from the voiceover or its picked take, otherwise guessed from the
// words.
function clipSeconds(shot, { frames, voice, person }, last) {
	if (frames) return { likely: frames[shot.position] / fps, most: frames[shot.position] / fps };
	const pause = last ? tailSeconds : pauseSeconds;
	const line = voice?.lines[shot.position];
	if (line?.picked) return { likely: line.picked.duration + pause, most: line.picked.duration + pause + 0.1 };
	const guess = guessSeconds(line?.text ?? shot.text, person.speed) + (last ? tailSeconds : 0);
	return { likely: guess, most: guess * 1.2 + 0.4 };
}

// What a clip is sent, in words, so the price dialog says exactly what leaves this computer.
function sends(plan) {
	const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
	const pictures = plan.images.length - plan.faces - (plan.product ? 1 : 0);
	const parts = [
		count(plan.faces, 'face image', 'face images'),
		plan.product && 'the product photo',
		pictures > 0 && count(pictures, 'of your pictures', 'of your pictures'),
		plan.videos.length > 0 && count(plan.videos.length, 'of your videos', 'of your videos'),
		plan.voice && 'the voice line'
	].filter(Boolean);
	const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
	return `Sends ${list}, with the prompt.`;
}

// Everything still to do for the video (or for one shot), with the price of each paid step.
async function assess(ad, only) {
	const context = materials(ad);
	const shots = shotsOf(ad.id).map((shot) => resolveShot(shot, ad, context));
	if (!shots.length) throw new ModelError('Write a script first.');

	const voiceover = currentVoiceover(ad);
	const frames = voiceover && timeline(voiceover);
	const current = (shot) => Boolean(frames) && isCurrent(shot, frames[shot.position]);
	const wanted = shots.filter((shot) => (only ? shot.id === only : !current(shot)));
	if (only && !wanted.length) throw new ModelError('That shot is no longer in the script.');
	if (!context.photos.length && wanted.some((shot) => shot.type === 'product')) {
		throw new ModelError('Add a product photo first.');
	}
	const voice = voiceover ? null : await voiceWork(ad, context.voice);

	// Redoing a shot that is already up to date asks for a new take.
	const fresh = Boolean(only) && current(wanted[0]);
	const work = { paid: [], collect: [], local: [] };
	const claimed = new Set();
	const lengthOf = (shot) => clipSeconds(shot, { frames, voice: context.voice, person: context.person }, shot.position === shots.length - 1);
	for (const shot of wanted) {
		const paid = shot.type !== 'product';
		// Shots that show the same thing share one clip, made by the first of them. A clip that does not follow the
		// voice is shared only between shots of one length.
		const claim = paid && (shot.hears ? shot.wanted : `${shot.wanted}:${Math.ceil(lengthOf(shot).most)}`);
		const first = paid && !claimed.has(claim);
		const usable = shot.take && (!frames || serves(shot.take, frames[shot.position]));
		if (first && shot.waiting) work.collect.push(shot);
		else if (first && (fresh || !usable)) work.paid.push(shot);
		else work.local.push(shot);
		if (first) claimed.add(claim);
	}

	// Every AI clip is made with the one video model picked on the page.
	const option = work.paid.length ? await clipOption(context.model) : null;
	const clips = work.paid.map((shot) => {
		const length = lengthOf(shot);
		const plan = planOf(option, shot);
		const likely = priceClip(option, length.likely, plan);
		if (!likely) throw new ModelError(`Shot ${shot.position + 1}: ${unpriced(option)}`);
		const most = priceClip(option, length.most, plan) ?? likely;
		// A space that doesn't break keeps the number with its unit.
		const seconds = most.seconds === likely.seconds ? `${likely.seconds}\u00a0s` : `${likely.seconds} to ${most.seconds}\u00a0s`;
		const yours = plan.inputSeconds ? ` and ${plan.inputSeconds}\u00a0s of your video` : '';
		return {
			shot,
			link: needsLink(option, shot),
			label: `AI video, shot ${shot.position + 1} (${option.label}, ${option.resolution}, ${seconds}${yours})`,
			detail: sends(plan),
			likely: likely.usd,
			usd: most.usd
		};
	});

	const items = [
		voice?.rewrite?.usd && { kind: 'rewrite', label: 'Spoken version of the script', likely: voice.rewrite.usd, usd: voice.rewrite.usd },
		voice?.takes && { kind: 'voice', label: `Voice, ${voice.takes.takes} takes`, likely: voice.takes.usd, usd: voice.takes.usd },
		...clips.map(({ label, detail, likely, usd }) => ({ kind: 'clip', label, detail, likely, usd }))
	].filter(Boolean);
	const total = (field) => roundUp(items.reduce((sum, item) => sum + item[field], 0));

	return {
		voiceover,
		voice,
		fresh,
		work,
		clips,
		quote: {
			only,
			items,
			likely: total('likely'),
			usd: total('usd'),
			// Ties a confirmation to this exact work
			key: fingerprint([only, fresh, voice?.content, voice?.rewrite?.model, clips.map((clip) => clip.shot.signature), getSettings().clipResolution]),
			// Whether a voice or a video of the user's has to go on a temporary web link
			link: clips.some((clip) => clip.link)
		}
	};
}

export async function generate(ad, { only = null, approval = null } = {}) {
	if (isBusy(ad.id)) throw alreadyRunning();
	if (!ad.person_id) throw new ModelError('Pick a person first. Their voice reads the script.');
	const { voiceover, voice, fresh, work, clips, quote } = await assess(ad, only);

	if (clips.length) {
		if (!getSettings().openrouterKey) throw new ModelError('Add your OpenRouter API key in Settings to make AI clips.');
		// Only a clip with a voice or a video of the user's needs the web.
		if (quote.link) findTunnelTool();
	}
	if (quote.usd > 0) {
		if (!fits(quote.usd)) throw overLimit(only ? 'This shot' : 'This video', quote.usd);
		// Nothing is paid unless this work was confirmed, at this price or higher.
		if (approval?.key !== quote.key || !(approval.usd + 1e-9 >= quote.usd)) return { confirm: { ...quote, ...budget() } };
	}

	enqueue(ad, {
		// The voice job may write the spoken version and make takes, up to what was confirmed.
		voice: voiceover
			? null
			: { rewrite: voice.rewrite && { usd: voice.rewrite.usd, model: voice.rewrite.model }, upTo: voice.takes?.usd ?? 0 },
		redo: Boolean(only),
		talking: [
			...clips.map(({ shot, usd }) => ({ shot, approved: { usd, signature: shot.signature, fresh } })),
			...work.collect.map((shot) => ({ shot }))
		],
		local: work.local
	});
}
