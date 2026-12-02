export function useForm({ reset = false, onSuccess } = {}) {
	const state = $state({ busy: false, done: false, error: '' });

	const submit = () => {
		Object.assign(state, { busy: true, done: false, error: '' });

		return async ({ result, update, formElement }) => {
			await update({ reset });
			state.busy = false;
			if (result.type === 'failure') state.error = result.data?.error ?? 'Something went wrong';
			if (result.type === 'success') {
				state.done = true;
				onSuccess?.(formElement);
			}
		};
	};

	const edited = () => (state.done = false);

	return { state, submit, edited };
}
