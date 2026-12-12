#!/usr/bin/env node
// Converts FileMaker objects on the clipboard to and from XML text, like Convert-FMClip.ps1 on
// Windows and FmClipTools on macOS.
// Run it with --help to see how.

import { parseArgs } from 'node:util';
import {
	convertFMClipboard, convertFromFMClipboard, convertToFMClipboard, listClipboardFormats,
} from '../src/fm-clipboard.js';
import { resolveSettings, settingsFile } from '../src/settings.js';

const HELP = `Usage: fmclip-convert [--to-text | --to-fm | --formats] [options]

Without --to-text, --to-fm or --formats, it converts whichever way the clipboard needs:
FileMaker objects to XML text if it has any, otherwise XML text to FileMaker objects. After
an error, it waits for a key, so that a window opened by a hotkey stays open.

  --to-text    Convert FileMaker objects to XML text.
  --to-fm      Convert XML text to FileMaker objects.
  --formats    List the formats on the clipboard, and what converting does with each.

Options for converting to text:
  --pretty-print true|false        Indent the XML. Default: true.
  --indent-char tab|space|cr|lf    What to indent with. Default: tab.
  --indentation <n>                How many of those per level. Default: 1.

To change the defaults, set FMCLIP_PRETTY_PRINT, FMCLIP_INDENT_CHAR or FMCLIP_INDENTATION in
the settings file, one per line, such as FMCLIP_INDENT_CHAR=space. It is:
  ${settingsFile()}
Environment variables of the same names override the file, and options override both.

On success, converting prints nothing. On an error, it prints the message and exits with
code 1.`;

let waitOnError = false;

main().catch(async (error) => {
	process.stderr.write(`${error.message}\n`);
	process.exitCode = 1;
	if (waitOnError && process.stdin.isTTY) {
		await waitForKey();
	}
});

async function main() {
	const { values } = parseArgs({
		options: {
			'pretty-print': { type: 'string' },
			'indent-char': { type: 'string' },
			indentation: { type: 'string' },
			'to-text': { type: 'boolean' },
			'to-fm': { type: 'boolean' },
			formats: { type: 'boolean' },
			help: { type: 'boolean', short: 'h' },
		},
	});
	if (values.help) {
		console.log(HELP);
		return;
	}
	const actions = ['to-text', 'to-fm', 'formats'].filter((action) => values[action]);
	if (actions.length > 1) {
		throw new Error(`Give one of --to-text, --to-fm and --formats at most. Run fmclip-convert --help to see how.`);
	}
	const action = actions[0] || 'auto';

	// The settings for converting to text.
	const textOptions = () => {
		const settings = resolveSettings(values);
		return {
			prettyPrint: parseBoolean(settings['pretty-print'], 'pretty-print (FMCLIP_PRETTY_PRINT)'),
			indentChar: parseIndentChar(settings['indent-char'], 'indent-char (FMCLIP_INDENT_CHAR)'),
			indentation: parseCount(settings.indentation, 'indentation (FMCLIP_INDENTATION)'),
		};
	};

	switch (action) {
		case 'auto':
			waitOnError = true;
			await convertFMClipboard(textOptions());
			break;
		case 'to-text':
			await convertFromFMClipboard(textOptions());
			break;
		case 'to-fm':
			await convertToFMClipboard();
			break;
		case 'formats':
			await printFormats();
			break;
	}
}

async function printFormats() {
	for (const { id, name, note } of await listClipboardFormats()) {
		console.log(`${String(id).padStart(6)}  ${name.padEnd(32)}  ${note}`);
	}
}

function parseBoolean(value, name) {
	// In any case, like .NET's Convert.ToBoolean, which Convert-FMClip.ps1 uses.
	if (/^true$/i.test(value)) {
		return true;
	}
	if (/^false$/i.test(value)) {
		return false;
	}
	throw new Error(`${name} must be true or false, not ${value}.`);
}

function parseIndentChar(value, name) {
	if (!['tab', 'space', 'cr', 'lf'].includes(value)) {
		throw new Error(`${name} must be tab, space, cr or lf, not ${value}.`);
	}
	return value;
}

function parseCount(value, name) {
	if (!/^\d+$/.test(value)) {
		throw new Error(`${name} must be a whole number, 0 or more, not ${value}.`);
	}
	return Number(value);
}

function waitForKey() {
	process.stderr.write('Press any key to continue...');
	process.stdin.setRawMode(true);
	return new Promise((resolve) => {
		process.stdin.once('data', () => {
			process.stdin.setRawMode(false);
			process.stdin.pause();
			process.stderr.write('\n');
			resolve();
		});
	});
}
