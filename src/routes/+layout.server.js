import { budget } from '#lib/server/spend.js';

// This month's spending, shown in the sidebar
export const load = () => ({ budget: budget() });
