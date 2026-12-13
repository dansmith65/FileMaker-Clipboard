// Reads and writes the macOS clipboard by running darwin-pasteboard.applescript with osascript.
// NOT TESTED YET: written on Windows. See darwin-pasteboard.applescript for how it works.
//
// Data goes between the two through files in a temporary folder, so bytes arrive as they are.

import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const SCRIPT = fileURLToPath(new URL('./darwin-pasteboard.applescript', import.meta.url));
const execFileAsync = promisify(execFile);
const CLASS_CODE = /^[A-Za-z0-9 ]{4}$/;
// A pasteboard type with no class, such as com.filemaker.data.size. It is also a file name.
const PASTEBOARD_TYPE = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/**
 * What is on the clipboard, without the data: { types, classes }. types are the pasteboard types,
 * in order. classes are AppleScript's clipboard info, in order: { name, code, size }, where name
 * is the class as AppleScript writes it, such as "«class XMSS»" or "string", and code is its
 * four-character code if AppleScript writes it as «class code», and otherwise null.
 *
 * It is synchronous, so that getFMClipboardFormat can be, as on Windows.
 */
export function getClipboardInfo() {
	const output = runSync(['info']);
	const types = [];
	const classes = [];
	for (const line of output.split('\n')) {
		const [kind, name, size] = line.split('\t');
		if (kind === 'type') {
			types.push(name);
		}
		else if (kind === 'class') {
			const match = /^«class (.{4})»$/.exec(name);
			classes.push({ name, code: match ? match[1] : null, size: Number(size) });
		}
	}
	return { types, classes };
}

/**
 * Reads formats from the clipboard: names are four-character class codes, such as "XMSS",
 * pasteboard types, such as "com.filemaker.data.size", "theme" or "text". Returns a Map from name
 * to a Buffer, with the names the clipboard has.
 */
export async function readClipboard(names) {
	names.forEach(checkName);
	return withFolder(async (folder) => {
		await run(['read', folder, ...names]);
		const data = new Map();
		for (const name of names) {
			const file = path.join(folder, name);
			if (fs.existsSync(file)) {
				data.set(name, fs.readFileSync(file));
			}
		}
		return data;
	});
}

/**
 * Replaces the clipboard with text, a string, and the formats in entries: an array of
 * [name, Buffer], where name is a four-character class code, a pasteboard type or "theme". They
 * are written in that order, with the text after the first.
 */
export async function writeClipboard(text, entries) {
	entries.forEach(([name]) => checkName(name));
	return withFolder(async (folder) => {
		fs.writeFileSync(path.join(folder, 'text'), text, 'utf8');
		for (const [name, bytes] of entries) {
			fs.writeFileSync(path.join(folder, name), bytes);
		}
		await run(['write', folder, ...entries.map(([name]) => name)]);
	});
}

/**
 * The four-character code in a pasteboard type that stands for a classic Mac OSType, or null.
 * macOS names such types "CorePasteboardFlavorType 0x584D5353", or with a dynamic type identifier
 * such as "dyn.ah62d4rv4gk8zuxnykk". That one encodes "?0=6:2=XMTB": key 2 is the OSType.
 */
export function osTypeOf(type) {
	const flavor = /^CorePasteboardFlavorType 0x([0-9A-Fa-f]{8})$/.exec(type);
	if (flavor) {
		return Buffer.from(flavor[1], 'hex').toString('latin1');
	}
	if (!type.startsWith('dyn.a')) {
		return null;
	}
	const match = /(?:^|:)2=([^:]*)/.exec(decodeDynamicType(type));
	return match ? match[1] : null;
}

// Dynamic type identifiers: "dyn.a", then the text, 5 bits per character, most significant first,
// in this alphabet. Leftover bits at the end are dropped.
function decodeDynamicType(type) {
	const alphabet = 'abcdefghkmnpqrstuvwxyz0123456789';
	let bits = 0;
	let value = 0;
	const bytes = [];
	for (const char of type.slice('dyn.a'.length)) {
		const digit = alphabet.indexOf(char);
		if (digit === -1) {
			return '';
		}
		value = ((value << 5) | digit) & 0xfff;
		bits += 5;
		if (bits >= 8) {
			bits -= 8;
			bytes.push((value >> bits) & 0xff);
		}
	}
	return Buffer.from(bytes).toString('latin1');
}

function checkName(name) {
	if (!CLASS_CODE.test(name) && !PASTEBOARD_TYPE.test(name) && name !== 'theme' && name !== 'text') {
		throw new Error(`Not a clipboard class code or pasteboard type: ${name}`);
	}
}

async function withFolder(action) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'filemaker-clipboard-'));
	try {
		return await action(folder);
	}
	finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}

const OPTIONS = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 };

async function run(args) {
	try {
		const { stdout } = await execFileAsync('osascript', [SCRIPT, ...args], OPTIONS);
		return stdout.replace(/\n$/, '');
	}
	catch (error) {
		throw clipboardError(error);
	}
}

function runSync(args) {
	try {
		return execFileSync('osascript', [SCRIPT, ...args], { ...OPTIONS, stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\n$/, '');
	}
	catch (error) {
		throw clipboardError(error);
	}
}

function clipboardError(error) {
	const detail = (error.stderr || '').trim() || error.message;
	return new Error(`Could not use the clipboard: ${detail}`);
}
