// Fills the {placeholders} of the AI clip prompt. A prompt written as JSON stays JSON, and a line whose
// placeholder came out empty is dropped. Anything in braces that is not a known placeholder is left alone.
const fillText = (text, values) => text.replace(/\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));

function fillValue(value, values) {
	if (typeof value === 'string') return fillText(value, values).trim();
	if (Array.isArray(value)) return value.map((item) => fillValue(item, values)).filter((item) => item !== '');
	if (value && typeof value === 'object') {
		const entries = Object.entries(value).map(([key, item]) => [key, fillValue(item, values)]);
		return Object.fromEntries(entries.filter(([, item]) => item !== ''));
	}
	return value;
}

// A shot's own text that is a whole prompt, written out in braces, is used on its own for that shot. Anything else
// the shot says is only what happens in it, and goes into the shared prompt.
export const isWholePrompt = (text) => /^\s*\{[\s\S]*\}\s*$/.test(text);

export function fillPrompt(template, values) {
	let parsed = null;
	try {
		parsed = JSON.parse(template);
	} catch {
		// Not JSON: plain text.
	}
	if (parsed && typeof parsed === 'object') return JSON.stringify(fillValue(parsed, values), null, 2);
	return fillText(template, values).replace(/\n{3,}/g, '\n\n').trim();
}
