import { json } from '@sveltejs/kit';
import { speechStatus } from '#lib/server/speech/engine.js';

export const GET = () => json({ status: speechStatus() });
