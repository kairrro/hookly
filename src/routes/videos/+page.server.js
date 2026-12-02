import { productName } from '#lib/server/product.js';
import { finishedAds } from '#lib/server/studio.js';

export const load = () => ({ ads: finishedAds(), name: productName() });
