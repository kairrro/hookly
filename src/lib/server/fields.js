export function readFields(data, fields) {
	const values = {};

	for (const field of fields) {
		const text = String(data.get(field.name) ?? '').replace(/\r\n/g, '\n').trim();
		const label = field.label.toLowerCase();

		if (field.required && !text) return { error: `${field.label} is required` };
		if (field.maxlength && text.length > field.maxlength) return { error: `${field.label} can be up to ${field.maxlength} characters` };

		if (field.options && !field.options.some((option) => (option.value ?? option) === text)) {
			return { error: `Choose a valid ${label}` };
		}

		if (field.type === 'number' || field.type === 'range') {
			const number = Number(text);
			if (!text || !Number.isFinite(number) || number < field.min || number > (field.max ?? Infinity)) {
				const range = field.max === undefined ? `${field.min} or more` : `between ${field.min} and ${field.max}`;
				return { error: `${field.label} must be ${range}` };
			}
			values[field.name] = number;
			continue;
		}

		values[field.name] = text;
	}

	return { values };
}
