import AudioLines from '@lucide/svelte/icons/audio-lines';
import Clapperboard from '@lucide/svelte/icons/clapperboard';
import Mic from '@lucide/svelte/icons/mic';
import Music from '@lucide/svelte/icons/music';
import PenLine from '@lucide/svelte/icons/pen-line';
import Settings from '@lucide/svelte/icons/settings';
import Type from '@lucide/svelte/icons/type';
import Users from '@lucide/svelte/icons/users';
import Video from '@lucide/svelte/icons/video';
import Wallet from '@lucide/svelte/icons/wallet';

export const nav = [
	{ href: '/', label: 'Create', icon: Clapperboard },
	{ href: '/videos', label: 'Videos', icon: Video },
	{ href: '/people', label: 'People', icon: Users },
	{ href: '/voice-test', label: 'Voice test', icon: AudioLines },
	{ href: '/settings', label: 'Settings', icon: Settings }
];

// Takes made of each line, so the best one can be picked
export const takesPerLine = 3;

// Sent with every voice request for a person who has no style of their own
export const defaultStyle =
	'Casual, like filming a quick selfie video for friends: natural pauses, slight emphasis on key words, relaxed. Not salesy, not a narrator.';

// The Gemini voice used when a person has none picked, chosen by whether their descriptions mention a woman
export const defaultVoices = { male: 'Zubenelgenubi', female: 'Callirrhoe' };

// Google's one-word description of each Gemini voice
export const geminiVoices = {
	Zephyr: 'bright', Puck: 'upbeat', Charon: 'informative', Kore: 'firm', Fenrir: 'excitable', Leda: 'youthful',
	Orus: 'firm', Aoede: 'breezy', Callirrhoe: 'easy-going', Autonoe: 'bright', Enceladus: 'breathy', Iapetus: 'clear',
	Umbriel: 'easy-going', Algieba: 'smooth', Despina: 'smooth', Erinome: 'clear', Algenib: 'gravelly',
	Rasalgethi: 'informative', Laomedeia: 'upbeat', Achernar: 'soft', Alnilam: 'firm', Schedar: 'even', Gacrux: 'mature',
	Pulcherrima: 'forward', Achird: 'friendly', Zubenelgenubi: 'casual', Vindemiatrix: 'gentle', Sadachbia: 'lively',
	Sadaltager: 'knowledgeable', Sulafat: 'warm'
};

export const angles = ['attraction', 'low effort', 'problem', 'curiosity', 'story', 'result'];

export const lengths = [10, 15, 20];

export const motions = [
	{ value: 'zoom-in', label: 'Zoom in' },
	{ value: 'zoom-out', label: 'Zoom out' },
	{ value: 'pan-left', label: 'Pan left' },
	{ value: 'pan-right', label: 'Pan right' }
];

export const shotTypes = [
	{ value: 'product', label: 'Product' },
	// An AI video of the person. Saved data still calls it 'talking'.
	{ value: 'talking', label: 'AI video' }
];

// The video model AI clips are made with until another is picked
export const defaultClipModel = 'alibaba/wan-3.0';

// Models that take the person, the product and the voiceover as references, named "Image 1" and so on in the
// prompt. voice: hears the voiceover, so the lips follow it. videos: also takes reference videos. bracket: the
// prompt writes [Image 1]. single: takes one picture only. Any other model starts its clip from the person's
// photo and cannot hear the voiceover.
const multimodal = { voice: true, videos: true, bracket: true };
export const referenceModels = {
	'alibaba/wan-3.0': { voice: true, videos: true },
	'alibaba/happyhorse-1.1': { bracket: true },
	'minimax/hailuo-3': { voice: true, videos: true },
	'bytedance/seedance-2.0': multimodal,
	'bytedance/seedance-2.0-fast': multimodal,
	'bytedance/seedance-2.0-mini': multimodal,
	'bytedance/seedance-2.5': multimodal,
	'bytedance/seedance-2.5-flash': multimodal,
	'heygen/heygen-avatar-6': { voice: true, videos: true, single: true },
	'heygen/heygen-avatar-6-turbo': { voice: true, videos: true, single: true },
	'heygen/avatar-iv': { voice: true, single: true }
};

// HeyGen sets the length from the audio, so OpenRouter wants credits for the longest video it could make.
export const clipNotes = {
	'heygen/heygen-avatar-6-turbo': 'Needs a large OpenRouter balance, likely $30 or more.',
	'heygen/heygen-avatar-6': 'Needs a large OpenRouter balance, likely $60 or more.'
};

// What a clip may cost over its listed price, so a quote is never too low. A 2 s Wan clip listed at $0.20 was charged
// $0.30, and so was every other Wan clip so far (3 s and 4 s too), so this quote is an upper limit, not the likely price.
export const clipMarkups = { 'alibaba/wan-3.0': 1.5 };

// Video models that edit a video, or whose price changes with what is sent, are not offered.
export const skippedClipModels = ['runway/aleph-2', 'heygen/heygen-video-1'];

// What a shot does when it is not described
export const defaultAction = 'looks at the lens and talks casually';

// How a clip is asked for. Each shot fills in the {placeholders}: {person} and {product} name the pictures sent,
// {action} is what the shot's card says happens, {line} the words said, {seconds} the clip's length and {voice}
// tells a model that hears the voiceover to use it. A line left empty is dropped.
export const defaultClipPrompt = JSON.stringify(
	{
		format: 'vertical 9:16, {seconds} seconds, front-facing phone camera selfie video',
		subject: '{person}, holding {product} with the label facing the camera',
		action: '{action}',
		dialogue: '{line}',
		voice: '{voice}',
		camera: [
			"handheld at arm's length, slight natural shake and tiny drift",
			'framing a little off-center, they subtly re-adjust the phone once',
			'phone auto-exposure shifts slightly as they move',
			'focus briefly hunts when the product comes closer to the lens',
			'slight wide-angle phone lens look, no cinematic depth of field'
		],
		lighting_and_setting: [
			'natural window light from one side, slightly uneven, soft shadows',
			'real lived-in bathroom: a towel, a few toiletries, slight clutter',
			'no studio lighting, no perfect set'
		],
		skin_and_appearance: [
			'realistic skin texture with visible pores, slight shine on the forehead and nose',
			'small natural imperfections, faint under-eye shadows',
			'natural hair with flyaways, slightly asymmetrical face',
			'everyday clothes with real wrinkles and folds'
		],
		body_language: [
			'blinks naturally every 2 to 5 seconds, sometimes a quick double blink',
			'mostly looks at the lens, but glances away once while thinking, then back',
			'small head tilts and nods while talking',
			'eyebrows rise slightly on key words',
			'relaxed shoulders, shifts weight slightly, visible natural breathing',
			'free hand gestures casually, briefly touches face or hair once',
			'subtle micro-expressions: half smile, slight squint when amused'
		],
		speech: [
			'casual, slightly lazy enunciation, like talking to a friend',
			'uneven pacing: a short thinking pause mid-sentence, speeds up a little when excited',
			'small breath in before starting to talk',
			'mouth movements match the words naturally, lips relax between phrases',
			'phone-mic audio with a little room echo and faint background noise'
		],
		avoid: [
			'studio lighting, cinematic look, smooth gimbal movement',
			'perfect airbrushed skin, plastic or waxy face',
			'constant unblinking stare, stiff posture, frozen hands',
			'robotic or over-exaggerated mouth movement',
			'extra or merged fingers, warped product label, morphing face',
			'on-screen text or subtitles'
		]
	},
	null,
	2
);

// The cheap image model that draws a person's face images
export const faceModel = { id: 'black-forest-labs/flux-3-image-klein', label: 'FLUX 3 Klein', resolution: '1K' };

// A typical speaking pace at speed 1, pauses included
export const wordsPerSecond = 3.1;

const personFields = [
	{ name: 'name', label: 'Name', required: true },
	// The voices of the speech model picked in Settings are filled in on the server.
	{ name: 'speech_voice', label: 'Voice', type: 'select', options: [] },
	{ name: 'description', label: 'Description', type: 'textarea', wide: true, placeholder: '32-year-old woman, shoulder-length brown hair, cream knit sweater, bright kitchen', hint: 'Age, look and outfit. Added to every video prompt.' },
	{ name: 'voice_description', label: 'Voice description', type: 'textarea', wide: true, placeholder: 'Man in his mid-40s, warm, slightly raspy, relaxed', hint: 'How they sound. Sent with every voice request.' },
	{ name: 'style', label: 'Style instruction', type: 'textarea', wide: true, placeholder: defaultStyle, hint: 'How they talk. Sent with every voice request. Left empty, the casual style shown is used.' },
	{ name: 'speed', label: 'Voice speed', type: 'range', min: 0.7, max: 1.3, step: 0.01, wide: true }
];

export const kinds = {
	people: {
		title: 'People',
		noun: 'person',
		icon: Users,
		fields: personFields,
		intro: 'The faces and voices that speak your scripts.',
		summary: 'description',
		empty: { title: 'Add your first person', text: 'A saved AI person has face images, a description and a voice.' },
		images: { title: 'Face images', hint: 'Add 2 to 4 images of the same face.', fit: 'object-cover', min: 2, max: 4 }
	}
};

// Fonts Windows has; files added in Settings join them
export const builtInFonts = ['Arial', 'Arial Black', 'Impact', 'Segoe UI Black', 'Trebuchet MS', 'Verdana'];

// How captions are drawn. A box is a rounded label behind each line; see is how see-through it is.
export const captionLooks = [
	{ value: 'outline', label: 'Outline', text: '#ffffff', edge: '#101010' },
	{ value: 'yellow', label: 'Yellow', text: '#ffe14d', edge: '#101010' },
	{ value: 'shadow', label: 'Soft shadow', text: '#ffffff', halo: true },
	{ value: 'label', label: 'White label', text: '#101010', box: '#ffffff' },
	{ value: 'dark', label: 'Dark label', text: '#ffffff', box: '#101010', see: 0.25 },
	{ value: 'highlight', label: 'Yellow label', text: '#101010', box: '#ffe14d' }
];

export const captionPositions = [
	{ value: 'top', label: 'Top' },
	{ value: 'middle', label: 'Middle' },
	{ value: 'bottom', label: 'Bottom' }
];

const scriptProviders = [
	{ value: 'openrouter', label: 'OpenRouter (paid)' },
	{ value: 'ollama', label: 'Ollama (free, on this laptop)' }
];

export const captionSizes = { min: 40, max: 140 };

// The style of the captions: prefix is 'caption'
export const styleFields = (prefix, fonts = []) => [
	{ name: `${prefix}Font`, label: 'Font', type: 'select', options: fonts },
	{ name: `${prefix}Look`, label: 'Look', type: 'looks', options: captionLooks },
	{ name: `${prefix}Size`, label: 'Size', type: 'range', unit: 'px', ...captionSizes, step: 1 },
	{ name: `${prefix}Position`, label: 'Position', type: 'segment', options: captionPositions }
];

export const sectionIcons = { paid: Wallet, scripts: PenLine, voice: Mic, clips: Video, music: Music, fonts: Type };

export const settingsSections = [
	{
		id: 'paid',
		title: 'OpenRouter and spending',
		fields: [
			{ name: 'openrouterKey', label: 'OpenRouter API key', type: 'password', placeholder: 'Paste a new key' },
			{ name: 'monthlyLimit', label: 'Monthly spend limit (USD)', type: 'number', min: 0, step: 0.01 }
		]
	},
	{
		id: 'scripts',
		title: 'Scripts',
		fields: [
			{ name: 'scriptProvider', label: 'Script generator', type: 'select', options: scriptProviders },
			{ name: 'openrouterModel', label: 'OpenRouter model', required: true },
			{ name: 'ollamaModel', label: 'Ollama model', required: true }
		]
	},
	{
		id: 'voice',
		title: 'Voice',
		fields: [
			// The speech models and their prices are filled in on the server.
			{ name: 'speechModel', label: 'Voice model', type: 'select', options: [], wide: true, hint: 'Any OpenRouter speech model. Voices are paid per take.' }
		]
	},
	{
		id: 'clips',
		title: 'AI clips',
		fields: [
			{
				name: 'clipPrompt',
				label: 'Prompt',
				type: 'textarea',
				wide: true,
				required: true,
				rows: 22,
				maxlength: 8000,
				hint: 'Sent with every AI clip, filled in for each shot: {person} {product} {action} {line} {seconds} {voice}. JSON or plain text.'
			}
		]
	},
	{
		id: 'music',
		title: 'Music',
		fields: [{ name: 'musicFolder', label: 'Music folder', required: true, wide: true, hint: 'Full path to a folder with your audio files.' }]
	},
	// Font files are added and removed on their own, not saved with the rest.
	{ id: 'fonts', title: 'Fonts', fields: [] }
];
