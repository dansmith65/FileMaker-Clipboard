#!/usr/bin/env node
// Runs fmclip, then pastes with Ctrl+V, like ConvertAndPaste.vbs in FileMaker-PowerShell-Clipboard.
// Run it with --help to see how.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { pasteAfterExit } from '../src/win32-paste.js';

const HELP = `Usage: fmclip-paste [options]

Runs fmclip without a command, which converts whichever way the clipboard needs, then pastes
with Ctrl+V. Run it with a hotkey: it pastes into the window the hotkey was pressed in, once
its own window has closed.

If converting fails, it doesn't paste: fmclip prints the error and waits for a key.

Options: the same as fmclip's for converting to text. Run fmclip --help to see them.`;

const FMCLIP_SCRIPT = fileURLToPath(new URL('./fmclip.js', import.meta.url));

main().catch((error) => {
	process.stderr.write(`${error.message}\n`);
	process.exitCode = 1;
});

async function main() {
	const args = process.argv.slice(2);
	const { values, positionals } = parseArgs({
		args,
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
	if (positionals.length > 0) {
		throw new Error('fmclip-paste takes no command. Run fmclip-paste --help to see how.');
	}

	// fmclip shares this process's console, so its messages show there, and it can wait for a key.
	const fmclip = spawn(process.execPath, [FMCLIP_SCRIPT, ...args], { stdio: 'inherit' });
	const [code] = await once(fmclip, 'exit');
	if (code !== 0) {
		process.exitCode = code === null ? 1 : code;
		return;
	}
	await pasteAfterExit();
}
