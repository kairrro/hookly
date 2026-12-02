// Form choices that come from OpenRouter's list of speech models.
import * as openrouter from './openrouter.js';
import { getSettings } from './settings.js';
import { defaultVoice, priceTake } from './tts.js';
import { defaultStyle, geminiVoices, kinds, settingsSections } from '#lib/config.js';
import { money } from '#lib/money.js';

// A line of about the usual length, for showing what each model costs
const sample = 'Okay so, here is a line of about fifteen words, the usual length of one.';

// An empty list when OpenRouter can't be reached
const speechModels = () => openrouter.speechModels().catch(() => []);

// A saved value stays selectable, even when the list lacks it.
const keeping = (options, saved) =>
	saved && !options.some((option) => option.value === saved) ? [...options, { value: saved, label: saved }] : options;

const withOptions = (fields, name, options) => fields.map((field) => (field.name === name ? { ...field, options } : field));

const voiceOption = (voice) => (geminiVoices[voice] ? `${voice} · ${geminiVoices[voice]}` : voice);

// The person form, with the voices of the speech model picked in Settings
export async function personFields(person) {
	const { speechModel } = getSettings();
	const voices = (await speechModels()).find((model) => model.id === speechModel)?.supported_voices ?? [];
	const fallback = defaultVoice(speechModel, person) || voices[0];
	const options = [
		{ value: '', label: fallback ? `Default: ${voiceOption(fallback)}` : 'Default' },
		...voices.map((voice) => ({ value: voice, label: voiceOption(voice) }))
	];
	return withOptions(kinds.people.fields, 'speech_voice', keeping(options, person.speech_voice));
}

// The settings form, with every speech model and its price
export async function settingsFields() {
	const options = (await speechModels())
		.map((model) => {
			const price = priceTake(model, sample, defaultStyle);
			return { value: model.id, label: price === null ? model.name : `${model.name} · up to ${money(price)} a take` };
		})
		.sort((a, b) => a.label.localeCompare(b.label));
	const saved = keeping(options, getSettings().speechModel);
	return settingsSections.map((section) => ({ ...section, fields: withOptions(section.fields, 'speechModel', saved) }));
}
