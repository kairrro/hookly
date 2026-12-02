// A temporary public web address for a local file, because a video model can only download what is on the web.
// A small server hands out just the files being shared, at random addresses, through a Cloudflare quick tunnel
// that closes when nothing is shared.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { resolveData } from './files.js';
import { ModelError } from './model-error.js';

// No link outlives this, even if its clip never reports back.
const longest = 30 * 60_000;
// The free tunnel service now and then refuses a new tunnel (status 429). That fails within seconds, so it is tried
// again after these waits.
const waits = [3_000, 8_000];
// Kept across dev reloads, so one tunnel is shared and can still be closed.
const state = (globalThis.hooklyShare ??= { files: new Map(), tunnel: null });

// Where the tunnel tool is. Throws with the install command if it is missing.
export function locate() {
	const folders = [
		...(process.env.PATH ?? '').split(path.delimiter),
		// A program that was already running when winget installed it does not see it on PATH yet.
		path.join(process.env['ProgramFiles(x86)'] ?? '', 'cloudflared'),
		path.join(process.env.ProgramFiles ?? '', 'cloudflared'),
		path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links')
	];
	const program = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
	const found = folders.map((folder) => path.join(folder, program)).find((file) => fs.existsSync(file));
	if (!found) {
		throw new ModelError('AI videos that use the voiceover or a video need the free Cloudflare tunnel tool. Install it with: winget install Cloudflare.cloudflared');
	}
	return found;
}

function serve(request, response) {
	const entry = ['GET', 'HEAD'].includes(request.method) && state.files.get(request.url.split('?')[0].slice(1));
	const size = entry && fs.statSync(entry.file, { throwIfNoEntry: false })?.size;
	if (!size) return void response.writeHead(404).end();

	response.writeHead(200, { 'content-type': entry.type, 'content-length': size, 'cache-control': 'no-store' });
	if (request.method === 'HEAD') return void response.end();
	fs.createReadStream(entry.file).pipe(response);
}

// What the tunnel tool last complained about, for the error message: its lines that are not plain information.
function reasonFrom(log) {
	const lines = log
		.split(/\r?\n/)
		.map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s+/, '').trim())
		.filter(Boolean);
	const problems = lines.filter((line) => !/^(INF|DBG)\b/.test(line));
	return (problems.length ? problems : lines).slice(-2).join(' ').slice(-300);
}

async function openTunnel(program) {
	const server = http.createServer(serve);
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const local = `http://127.0.0.1:${server.address().port}`;
	const child = spawn(program, ['tunnel', '--no-autoupdate', '--url', local], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });

	const stop = () => child.kill();
	process.once('exit', stop);
	const closed = () => {
		process.off('exit', stop);
		server.close();
		server.closeAllConnections();
	};

	let log = '';
	const origin = await new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(Object.assign(new Error('it did not start in time'), { slow: true })), 40_000);
		const fail = (error) => {
			clearTimeout(timer);
			reject(error);
		};
		child.stderr.on('data', (chunk) => {
			log = (log + chunk).slice(-20_000);
			const url = log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0];
			if (url && log.includes('Registered tunnel connection')) {
				clearTimeout(timer);
				resolve(url);
			}
		});
		child.once('error', fail);
		child.once('exit', (code) => fail(new Error(`it stopped with code ${code}`)));
	}).catch((error) => {
		child.kill();
		closed();
		const reason = reasonFrom(log);
		const busy = /status 429|too many requests|rate limit/i.test(log);
		console.error(`[share] The tunnel tool failed: ${error.message}\n${log.trim().slice(-1500)}`);
		// Stopping early is worth another try; not starting in 40 s is not.
		throw Object.assign(
			new ModelError(
				`Could not open the temporary link for the voice or video: ${busy ? "Cloudflare's free link service is busy" : error.message}${reason ? ` (it said: ${reason})` : ''}.`
			),
			{ retry: !error.slow }
		);
	});

	// If the tunnel ends by itself, the next share opens a new one.
	child.once('exit', () => {
		closed();
		if (state.child === child) state.tunnel = null;
	});
	state.child = child;
	return { origin, close: stop };
}

async function openWithRetries() {
	const program = locate();
	for (let attempt = 1; ; attempt++) {
		try {
			return await openTunnel(program);
		} catch (error) {
			if (!error.retry || attempt > waits.length) {
				const tried = attempt > 1 ? ` Tried ${attempt} times.` : '';
				throw new ModelError(`${error.message}${tried} Nothing was charged. Try again in a minute.`);
			}
			await sleep(waits[attempt - 1]);
		}
	}
}

// Asks a public name server, so Windows doesn't remember that a brand new address did not exist yet.
const resolver = new dns.promises.Resolver();
resolver.setServers(['1.1.1.1', '8.8.8.8']);
const lookup = (host, options, callback) =>
	resolver.resolve4(host).then(
		(found) => (options.all ? callback(null, found.map((address) => ({ address, family: 4 }))) : callback(null, found[0], 4)),
		() => dns.lookup(host, options, callback)
	);

const status = (url) =>
	new Promise((resolve) => {
		const client = url.startsWith('https:') ? https : http;
		const request = client.request(url, { method: 'HEAD', lookup, timeout: 10_000 }, (response) => {
			response.resume();
			resolve(response.statusCode);
		});
		request.on('timeout', () => request.destroy());
		request.on('error', () => resolve(null));
		request.on('close', () => resolve(null));
		request.end();
	});

// A new address takes a few seconds to work. Nothing is paid for until it does.
async function reachable(url) {
	for (const until = Date.now() + 45_000; Date.now() < until; await sleep(1500)) {
		if ((await status(url)) === 200) return;
	}
	throw new ModelError('The temporary link for the voice or video did not come up. Nothing was charged. Try again.');
}

function closeTunnel() {
	const { tunnel } = state;
	state.tunnel = null;
	tunnel?.then(
		({ close }) => close(),
		() => {}
	);
}

// Returns the link and a function that takes it down again.
export async function share(relative, type) {
	const name = `${crypto.randomBytes(16).toString('hex')}${path.extname(relative)}`;
	state.files.set(name, { file: resolveData(relative), type });
	let timer;
	const release = () => {
		clearTimeout(timer);
		state.files.delete(name);
		if (!state.files.size) closeTunnel();
	};

	try {
		// A tunnel that failed to open is never kept for the next share.
		const { origin } = await (state.tunnel ??= openWithRetries().catch((error) => {
			state.tunnel = null;
			throw error;
		}));
		const url = `${origin}/${name}`;
		await reachable(url);
		timer = setTimeout(release, longest);
		timer.unref();
		return { url, release };
	} catch (error) {
		release();
		throw error;
	}
}
