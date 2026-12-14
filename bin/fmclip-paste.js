#!/usr/bin/env node
// Converts the clipboard as fmclip-convert does without an option, then pastes with Ctrl+V (Cmd+V
// on macOS), like ConvertAndPaste.vbs in FileMaker-PowerShell-Clipboard.
// Run it with --help to see how.

import { parseArgs } from 'node:util';
import { errorLogFile, reportError } from '../src/error-report.js';
import { resolveOptions, SETTING_OPTIONS } from '../src/settings.js';

const HELP = `Usage: fmclip-paste [options]

Converts whichever way the clipboard needs, as fmclip-convert does, then pastes with Ctrl+V
(Cmd+V on macOS) into the window in front.

Run it from a hotkey. On Windows, the hotkey tool has to start it with its window hidden, so
that the window the hotkey was pressed in stays in front. In a terminal, it doesn't convert
or paste: use fmclip-convert there.

On an error, it doesn't paste. It shows the error in a dialog, adds it to the error log with
the formats on the clipboard, and exits with code 1. The error log is:
  ${errorLogFile()}

Options: the same as fmclip-convert's for converting to text, and --error-dialog. Run
fmclip-convert --help to see them.`;

const args = process.argv.slice(2);

main().catch((error) => reportError(error, 'fmclip-paste', args));

async function main() {
	const { values } = parseArgs({
		args,
		options: { ...SETTING_OPTIONS, help: { type: 'boolean', short: 'h' } },
	});
	if (values.help) {
		console.log(HELP);
		return;
	}
	const { text } = resolveOptions(values);
	// Loaded only now, for this platform: win32-paste.js loads Windows' user32.dll.
	const { checkCanPaste, paste } = await import(process.platform === 'darwin' ? '../src/darwin-paste.js' : '../src/win32-paste.js');
	checkCanPaste();
	const { convertFMClipboard } = await import('../src/fm-clipboard.js');
	await convertFMClipboard(text);
	await paste();
}
