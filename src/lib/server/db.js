import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export const dataDir = path.resolve('data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new Database(path.join(dataDir, 'hookly.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
	CREATE TABLE IF NOT EXISTS brands (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		name TEXT NOT NULL,
		website TEXT NOT NULL DEFAULT '',
		instagram TEXT NOT NULL DEFAULT '',
		target TEXT NOT NULL DEFAULT '',
		claims TEXT NOT NULL DEFAULT '',
		notes TEXT NOT NULL DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS photos (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
		file TEXT NOT NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS people (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		name TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		voice TEXT NOT NULL DEFAULT 'af_heart',
		speed REAL NOT NULL DEFAULT 1.07,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS faces (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		file TEXT NOT NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS hooks (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		text TEXT NOT NULL,
		angle TEXT NOT NULL,
		niche TEXT NOT NULL DEFAULT '',
		source TEXT NOT NULL DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS settings (
		key TEXT PRIMARY KEY,
		value TEXT NOT NULL
	);
	CREATE TABLE IF NOT EXISTS spend (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usd REAL NOT NULL,
		model TEXT NOT NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS ads (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		brand_id INTEGER REFERENCES brands(id) ON DELETE CASCADE,
		photo_id INTEGER REFERENCES photos(id) ON DELETE SET NULL,
		person_id INTEGER REFERENCES people(id) ON DELETE SET NULL,
		length INTEGER NOT NULL DEFAULT 15,
		hook TEXT NOT NULL DEFAULT '',
		script TEXT NOT NULL DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS generations (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
		brand_id INTEGER NOT NULL,
		provider TEXT NOT NULL,
		model TEXT NOT NULL,
		prompt TEXT NOT NULL,
		response TEXT NOT NULL DEFAULT '',
		options TEXT NOT NULL DEFAULT '[]',
		cost REAL NOT NULL DEFAULT 0,
		error TEXT NOT NULL DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS voiceovers (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
		voice TEXT NOT NULL,
		speed REAL NOT NULL,
		text TEXT NOT NULL,
		file TEXT NOT NULL,
		duration REAL NOT NULL,
		lines TEXT NOT NULL,
		captions TEXT NOT NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS shots (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
		position INTEGER NOT NULL,
		text TEXT NOT NULL,
		type TEXT NOT NULL DEFAULT 'product',
		photo_id INTEGER REFERENCES photos(id) ON DELETE SET NULL,
		motion TEXT,
		clip TEXT,
		thumbnail TEXT,
		fingerprint TEXT,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS jobs (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
		kind TEXT NOT NULL,
		shot_id INTEGER REFERENCES shots(id) ON DELETE CASCADE,
		redo INTEGER NOT NULL DEFAULT 0,
		status TEXT NOT NULL DEFAULT 'queued',
		progress REAL NOT NULL DEFAULT 0,
		error TEXT NOT NULL DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS videos (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
		brand_id INTEGER NOT NULL,
		file TEXT NOT NULL,
		thumbnail TEXT NOT NULL,
		duration REAL NOT NULL,
		fingerprint TEXT NOT NULL,
		parts TEXT NOT NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS clips (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
		fingerprint TEXT NOT NULL,
		model TEXT NOT NULL,
		prompt TEXT NOT NULL,
		request TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'sending',
		remote_id TEXT NOT NULL DEFAULT '',
		booking INTEGER NOT NULL,
		cost REAL NOT NULL,
		file TEXT,
		error TEXT NOT NULL DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS takes (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
		line TEXT NOT NULL,
		text TEXT NOT NULL,
		provider TEXT NOT NULL,
		model TEXT NOT NULL,
		voice TEXT NOT NULL DEFAULT '',
		instructions TEXT NOT NULL DEFAULT '',
		speed REAL NOT NULL,
		raw TEXT NOT NULL,
		file TEXT NOT NULL,
		duration REAL NOT NULL,
		cost REAL NOT NULL DEFAULT 0,
		note TEXT NOT NULL DEFAULT '',
		picked INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS ad_files (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
		kind TEXT NOT NULL,
		file TEXT NOT NULL,
		name TEXT NOT NULL,
		seconds REAL NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE IF NOT EXISTS portraits (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		model TEXT NOT NULL,
		prompt TEXT NOT NULL,
		file TEXT,
		cost REAL NOT NULL DEFAULT 0,
		error TEXT NOT NULL DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
`);

// Columns added after a table already existed. True when the column is new.
function addColumn(table, column, definition) {
	const exists = db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(table, column);
	if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
	return !exists;
}

addColumn('ads', 'music', "TEXT NOT NULL DEFAULT ''");
// A voice picked for this ad instead of the person's own
addColumn('ads', 'speech_voice', "TEXT NOT NULL DEFAULT ''");
addColumn('shots', 'face_id', 'INTEGER REFERENCES faces(id) ON DELETE SET NULL');
// What the user confirmed for a paid job
addColumn('jobs', 'approved_usd', 'REAL');
addColumn('jobs', 'approved_clip', 'TEXT');
if (addColumn('people', 'voice_provider', "TEXT NOT NULL DEFAULT ''")) {
	// The new default pace, for people who never changed it
	db.exec('UPDATE people SET speed = 1.07 WHERE speed = 1');
}
addColumn('people', 'speech_voice', "TEXT NOT NULL DEFAULT ''");
addColumn('people', 'voice_description', "TEXT NOT NULL DEFAULT ''");
addColumn('people', 'style', "TEXT NOT NULL DEFAULT ''");
// "Make it spoken": the rewrite, and the script lines it was written from
addColumn('ads', 'spoken_on', 'INTEGER NOT NULL DEFAULT 1');
addColumn('ads', 'spoken', "TEXT NOT NULL DEFAULT ''");
addColumn('ads', 'spoken_for', "TEXT NOT NULL DEFAULT ''");
addColumn('voiceovers', 'takes', "TEXT NOT NULL DEFAULT ''");
// What the user confirmed for a voice job, and whether a talking job must buy a new clip
addColumn('jobs', 'approval', 'TEXT');
addColumn('jobs', 'fresh', 'INTEGER NOT NULL DEFAULT 0');

// The captions of a video: on or off, and edited
addColumn('ads', 'captions_on', 'INTEGER NOT NULL DEFAULT 1');
addColumn('ads', 'caption_edits', "TEXT NOT NULL DEFAULT '{}'");
// What happens in an AI video shot. A clip remembers its own length.
addColumn('shots', 'prompt', "TEXT NOT NULL DEFAULT ''");
addColumn('clips', 'seconds', 'REAL NOT NULL DEFAULT 0');
// The video size picked when a clip was bought. Empty for clips from before sizes could be picked: 720p.
addColumn('clips', 'size', "TEXT NOT NULL DEFAULT ''");
// Pictures made on the Images page
db.exec(`CREATE TABLE IF NOT EXISTS pictures (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	model TEXT NOT NULL,
	shape TEXT NOT NULL,
	prompt TEXT NOT NULL,
	file TEXT,
	cost REAL NOT NULL DEFAULT 0,
	error TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);

// One-time updates to saved data
const version = db.pragma('user_version', { simple: true });
if (version < 1) {
	// Kokoro was removed. People who had one of its female voices keep a female voice.
	db.exec("UPDATE people SET speech_voice = 'Callirrhoe' WHERE speech_voice = '' AND substr(voice, 1, 3) IN ('af_', 'bf_')");
	db.pragma('user_version = 1');
}
if (version < 2) {
	db.transaction(() => {
		// The hook is the first line of the script now.
		db.exec(
			"UPDATE ads SET script = CASE WHEN hook = '' THEN script WHEN script = '' THEN hook ELSE hook || char(10) || script END, hook = ''"
		);
		// A whole prompt pasted into a shot (it starts with a brace) moved to Settings, where it is filled in for every
		// shot. Custom shots are AI videos now.
		db.exec("UPDATE shots SET prompt = '' WHERE prompt LIKE '{%'");
		db.exec("UPDATE shots SET type = 'talking' WHERE type = 'custom'");
		db.pragma('user_version = 2');
	})();
}
if (version < 3) {
	// A person has one description now. Where the two said the same, or only the voice one was written, the voice
	// one is kept as it is, so takes already made still match. Otherwise the two are joined.
	db.exec(`UPDATE people SET description = CASE
		WHEN trim(description) = '' OR lower(trim(replace(description, 'Voice: ', ''))) = lower(trim(voice_description)) THEN voice_description
		ELSE trim(description) || ' ' || trim(voice_description) END
		WHERE trim(voice_description) != ''`);
	db.pragma('user_version = 3');
}

// Table and column names come from code, never from user input.
export function insert(table, values) {
	const keys = Object.keys(values);
	const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((key) => `@${key}`).join(', ')})`;
	return db.prepare(sql).run(values).lastInsertRowid;
}

export function update(table, id, values) {
	const sets = Object.keys(values).map((key) => `${key} = @${key}`);
	db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = @id`).run({ ...values, id });
}
