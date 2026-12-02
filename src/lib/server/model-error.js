// billed: false only when we know the call cost nothing
export class ModelError extends Error {
	constructor(message, { billed = false, cost } = {}) {
		super(message);
		this.billed = billed;
		this.cost = cost;
	}
}
