// The one product every ad advertises: a name and some photos. It lives in the `brands` table, which only ever
// holds this one row, so older ads keep working.
import { db, insert } from './db.js';
import { removeFile, saveImages } from './files.js';
import { ModelError } from './model-error.js';

export function productId() {
	return db.prepare('SELECT id FROM brands ORDER BY id LIMIT 1').get()?.id ?? insert('brands', { name: 'My product' });
}

export const productName = () => db.prepare('SELECT name FROM brands WHERE id = ?').get(productId()).name;

export async function addPhotos(uploads) {
	const brand = productId();
	const { files, error } = await saveImages(uploads, `brands/${brand}`);
	if (error) throw new ModelError(error);
	for (const file of files) insert('photos', { brand_id: brand, file });
}

export async function removePhoto(id) {
	const photo = db.prepare('DELETE FROM photos WHERE id = ? RETURNING file').get(id);
	if (photo) await removeFile(photo.file);
}
