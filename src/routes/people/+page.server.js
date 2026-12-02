import { listPage } from '#lib/server/entities.js';

const page = listPage('people');

export const load = page.load;
export const actions = page.actions;
