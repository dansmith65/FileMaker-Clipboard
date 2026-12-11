#!/usr/bin/env node
// Converts FileMaker objects on the Windows clipboard to and from XML text, like Convert-FMClip.ps1.
// Run it with --help to see how.

import { parseArgs } from 'node:util';
import {
	convertFromFMClipboard, convertToFMClipboard, getFMClipboardFormat, listClipboardFormats,
} from '../src/fm-clipboard.js';

const HELP = `Usage: fmclip [command] [options]

Commands:
  (none)    Convert whichever way the clipboard needs: FileMaker objects to XML text if
            it has any, otherwise XML text to FileMaker objects. After an error, it waits
            for a key, so that a window opened by a hotkey stays open.
  to-text   Convert FileMaker objects to XML text.
  to-fm     Convert XML text to FileMaker objects.
  formats   List the formats on the clipboard, and what converting does with each.

Options for converting to text:
  --pretty-print true|false        Indent the XML. Default: true.
  --indent-char tab|space|cr|lf    What to indent with. Default: tab.
  --indentation <n>                How many of those per level. Default: 1.

Set-Configuration.ps1 changes the defaults: options override it.

On success, it prints the type of objects converted, such as Step.
On an error, it prints the message and exits with code 1.`;

let waitOnError = false;

main().catch(async (error) => {
	process.stderr.write(`${error.message}\n`);
	process.exitCode = 1;
	if (waitOnError && process.stdin.isTTY) {
		await waitForKey();
	}
});

async function main() {
	const { values, positionals } = parseArgs({
		options: {
			'pretty-print': { type: 'string' },
			'indent-char': { type: 'string' },
			indentation: { type: 'string' },
			help: { type: 'boolean', short: 'h' },
		},
		allowPositionals: true,
	});
	if (values.help) {
		console.log(HELP);
		return;
	}
	if (positionals.length > 1) {
		throw new Error(`Give one command at most. Run fmclip --help to see how.`);
	}
	const command = positionals[0] || 'auto';

	// Options override the environment variables that Set-Configuration.ps1 sets.
	const setting = (option, variable, fallback) => {
		const value = values[option] !== undefined ? values[option] : process.env[`Convert-FMClip.${variable}`];
		return value !== undefined ? value.trim() : fallback;
	};
	const toText = () => convertFromFMClipboard({
		prettyPrint: parseBoolean(setting('pretty-print', 'prettyPrint', 'true'), 'pretty-print'),
		indentChar: setting('indent-char', 'prettyPrintChar', 'tab'),
		indentation: parseCount(setting('indentation', 'prettyPrintIndentation', '1'), 'indentation'),
	});

	switch (command) {
		case 'auto':
			waitOnError = true;
			console.log(getFMClipboardFormat() ? await toText() : await convertToFMClipboard());
			break;
		case 'to-text':
			console.log(await toText());
			break;
		case 'to-fm':
			console.log(await convertToFMClipboard());
			break;
		case 'formats':
			await printFormats();
			break;
		default:
			throw new Error(`Unknown command: ${command}. Run fmclip --help to see the commands.`);
	}
}

async function printFormats() {
	for (const { id, name, note } of await listClipboardFormats()) {
		console.log(`${String(id).padStart(6)}  ${name.padEnd(32)}  ${note}`);
	}
}

function parseBoolean(value, name) {
	// Like .NET's Convert.ToBoolean, which Convert-FMClip.ps1 uses: Set-Configuration.ps1 stores True or False.
	if (/^true$/i.test(value)) {
		return true;
	}
	if (/^false$/i.test(value)) {
		return false;
	}
	throw new Error(`${name} must be true or false, not ${value}.`);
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
