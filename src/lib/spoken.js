// The voice model cuts off very long input, so long lines are split at a natural break.
function splitLong(line, max = 250) {
	if (line.length <= max) return [line];
	const at = ['. ', ', ', ' '].map((mark) => line.lastIndexOf(mark, max)).find((index) => index > max / 2);
	const cut = at === undefined ? max : at + 1;
	return [line.slice(0, cut).trim(), ...splitLong(line.slice(cut).trim(), max)];
}

// What gets said, in order: each line of the script. Its first line is the hook.
export const spokenLines = (script) => script.split('\n').flatMap((line) => splitLong(line.trim())).filter(Boolean);
