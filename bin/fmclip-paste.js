#!/usr/bin/env node
// Runs fmclip-convert, then pastes with Ctrl+V (Cmd+V on macOS), like ConvertAndPaste.vbs in
// FileMaker-PowerShell-Clipboard.
// Run it with --help to see how.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const HELP = `Usage: fmclip-paste [options]

Runs fmclip-convert, which converts whichever way the clipboard needs, then pastes with
Ctrl+V (Cmd+V on macOS). Run it with a hotkey: it pastes into the window the hotkey was
pressed in, once its own window, if it has one, has closed.

If converting fails, it doesn't paste: fmclip-convert prints the error and waits for a key.

Options: the same as fmclip-convert's for converting to text. Run fmclip-convert --help to
see them.`;

const CONVERT_SCRIPT = fileURLToPath(new URL('./fmclip-convert.js', import.meta.url));

main().catch((error) => {
	process.stderr.write(`${error.message}\n`);
	process.exitCode = 1;
});

async function main() {
	const args = process.argv.slice(2);
	const { values } = parseArgs({
		args,
		options: {
			'pretty-print': { type: 'string' },
			'indent-char': { type: 'string' },
			indentation: { type: 'string' },
			help: { type: 'boolean', short: 'h' },
		},
	});
	if (values.help) {
		console.log(HELP);
		return;
	}

	// fmclip-convert shares this process's console, so its messages show there, and it can wait for a key.
	const convert = spawn(process.execPath, [CONVERT_SCRIPT, ...args], { stdio: 'inherit' });
	const [code] = await once(convert, 'exit');
	if (code !== 0) {
		process.exitCode = code === null ? 1 : code;
		return;
	}
	// Loaded only now, for this platform: win32-paste.js loads Windows' user32.dll.
	const { pasteAfterExit } = await import(process.platform === 'darwin' ? '../src/darwin-paste.js' : '../src/win32-paste.js');
	await pasteAfterExit();
}
