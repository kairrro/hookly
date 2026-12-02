import { error, fail, redirect } from '@sveltejs/kit';
import { db, insert, update } from './db.js';
import { readFields } from './fields.js';
import { removeFile, removeFolder, saveImages } from './files.js';
import { kinds } from '#lib/config.js';

const tables = {
	people: { images: 'faces', owner: 'person_id' }
};

export function listPage(kind) {
	const { images, owner } = tables[kind];

	const load = () => ({
		records: db
			.prepare(
				`SELECT r.*,
					(SELECT file FROM ${images} WHERE ${owner} = r.id ORDER BY id LIMIT 1) AS image,
					(SELECT COUNT(*) FROM ${images} WHERE ${owner} = r.id) AS imageCount
				FROM ${kind} r ORDER BY r.name COLLATE NOCASE`
			)
			.all()
	});

	const actions = {
		add: async ({ request }) => {
			const name = String((await request.formData()).get('name') ?? '').trim();
			if (!name) return fail(400, { error: 'Name is required' });
			redirect(303, `/${kind}/${insert(kind, { name })}`);
		}
	};

	return { load, actions };
}

// fieldsFor: the form's fields for a record, when some choices are only known on the server
export function detailPage(kind, fieldsFor = async () => kinds[kind].fields) {
	const { noun, images: imageConfig } = kinds[kind];
	const { images, owner } = tables[kind];

	function find(params) {
		const record = db.prepare(`SELECT * FROM ${kind} WHERE id = ?`).get(Number(params.id));
		if (!record) error(404, `This ${noun} does not exist`);
		return record;
	}

	const imagesOf = (id) => db.prepare(`SELECT id, file FROM ${images} WHERE ${owner} = ? ORDER BY id`).all(id);

	const load = async ({ params }) => {
		const record = find(params);
		return { record, images: imagesOf(record.id), fields: await fieldsFor(record) };
	};

	const actions = {
		save: async ({ params, request }) => {
			const record = find(params);
			const { values, error: message } = readFields(await request.formData(), await fieldsFor(record));
			if (message) return fail(400, { error: message });
			// A person's one description is also what the voice is told.
			update(kind, record.id, { ...values, voice_description: values.description });
		},

		upload: async ({ params, request }) => {
			const record = find(params);
			const uploads = (await request.formData()).getAll('images').filter((file) => file instanceof File && file.size);
			if (!uploads.length) return fail(400, { error: 'Choose at least one image' });

			const room = (imageConfig.max ?? Infinity) - imagesOf(record.id).length;
			if (uploads.length > room) {
				return fail(400, { error: `The limit is ${imageConfig.max} images. You can add ${room} more.` });
			}

			const { files, error: message } = await saveImages(uploads, `${kind}/${record.id}`);
			if (message) return fail(400, { error: message });
			for (const file of files) insert(images, { [owner]: record.id, file });
		},

		removeImage: async ({ params, request }) => {
			const record = find(params);
			const id = Number((await request.formData()).get('image'));
			const image = db.prepare(`DELETE FROM ${images} WHERE id = ? AND ${owner} = ? RETURNING file`).get(id, record.id);
			if (image) await removeFile(image.file);
		},

		delete: async ({ params }) => {
			const record = find(params);
			db.prepare(`DELETE FROM ${kind} WHERE id = ?`).run(record.id);
			await removeFolder(`${kind}/${record.id}`);
			redirect(303, `/${kind}`);
		}
	};

	return { load, actions };
}
