// Reports an error from fmclip-convert or fmclip-paste, which may run without a window: it prints
// the message to stderr, adds it to the error log with the formats on the clipboard, and shows it
// in a dialog, unless the error-dialog setting (--error-dialog, FMCLIP_ERROR_DIALOG) is false.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { errorDialogWanted, settingsFile } from './settings.js';

// The log keeps this many errors, the most recent.
const MAX_ENTRIES = 100;

/**
 * The path of the error log: errors.log, in the settings file's folder.
 */
export function errorLogFile() {
	return path.join(path.dirname(settingsFile()), 'errors.log');
}

/**
 * A line of fmclip-convert --formats, for an entry of listClipboardFormats.
 */
export function formatLine({ id, name, note }) {
	return `${String(id).padStart(6)}  ${name.padEnd(32)}  ${note}`;
}

/**
 * Reports error, from command, run with the arguments args, and sets the exit code to 1. Returns
 * once the dialog, if any, is closed. Never throws: if the log or the dialog fails, it says so on
 * stderr.
 */
export async function reportError(error, command, args) {
	const message = error instanceof Error ? error.message : String(error);
	process.stderr.write(`${message}\n`);
	process.exitCode = 1;
	try {
		await addToLog(command, message);
	}
	catch (logError) {
		process.stderr.write(`Could not add the error to ${errorLogFile()}: ${logError.message}\n`);
	}
	if (!errorDialogWanted(args)) {
		return;
	}
	try {
		// Loaded only now, for this platform: win32-dialog.js loads Windows' user32.dll.
		const { showError } = await import(process.platform === 'darwin' ? './darwin-dialog.js' : './win32-dialog.js');
		await showError(command, message);
	}
	catch (dialogError) {
		process.stderr.write(`Could not show the error in a dialog: ${dialogError.message}\n`);
	}
}

// Adds an entry to the log: a line with the time, the command and the message, then the formats on
// the clipboard, each line after the first starting with a tab. Keeps the last MAX_ENTRIES entries.
async function addToLog(command, message) {
	const [first, ...more] = message.split(/\r?\n/);
	const entry = [`${timestamp(new Date())}\t${command}\t${first}`, ...more.map((line) => `\t${line}`), ...await formatLines()];
	const file = errorLogFile();
	let entries = [];
	try {
		entries = splitEntries(fs.readFileSync(file, 'utf8'));
	}
	catch (readError) {
		if (readError.code !== 'ENOENT') {
			throw readError;
		}
		fs.mkdirSync(path.dirname(file), { recursive: true });
	}
	entries.push(entry);
	const lines = entries.slice(-MAX_ENTRIES).flat();
	fs.writeFileSync(file, lines.join(os.EOL) + os.EOL);
}

// The formats on the clipboard, as the lines of an entry. They say what each format is, never
// what it holds.
async function formatLines() {
	try {
		const { listClipboardFormats } = await import('./fm-clipboard.js');
		const formats = await listClipboardFormats();
		if (formats.length === 0) {
			return ['\tThe clipboard is empty.'];
		}
		return ['\tFormats on the clipboard:', ...formats.map((format) => `\t${formatLine(format)}`)];
	}
	catch (error) {
		return [`\tCould not read the formats on the clipboard: ${error.message}`];
	}
}

// The log's entries, each an array of its lines: a line that starts with a tab belongs to the
// entry above it.
function splitEntries(text) {
	const entries = [];
	for (const line of text.split(/\r?\n/)) {
		if (line.startsWith('\t') && entries.length > 0) {
			entries.at(-1).push(line);
		}
		else if (line !== '') {
			entries.push([line]);
		}
	}
	return entries;
}

// The local date and time, such as 2026-12-13 14:02:11.
function timestamp(date) {
	const pad = (n) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
		+ ` ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
