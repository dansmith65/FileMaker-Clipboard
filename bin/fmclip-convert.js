#!/usr/bin/env node
// Converts FileMaker objects on the clipboard to and from XML text, like Convert-FMClip.ps1 on
// Windows and FmClipTools on macOS.
// Run it with --help to see how.

import { parseArgs } from 'node:util';
import {
	convertFMClipboard, convertFromFMClipboard, convertToFMClipboard, listClipboardFormats,
} from '../src/fm-clipboard.js';
import { errorLogFile, formatLine, reportError } from '../src/error-report.js';
import { createSettingsFile, resolveOptions, SETTING_OPTIONS, settingsFile } from '../src/settings.js';

const HELP = `Usage: fmclip-convert [--to-text | --to-fm | --formats | --init-settings] [options]

Without any of those, it converts whichever way the clipboard needs:
FileMaker objects to XML text if it has any, otherwise XML text to FileMaker objects.

  --to-text    Convert FileMaker objects to XML text.
  --to-fm      Convert XML text to FileMaker objects.
  --formats    List the formats on the clipboard, and what converting does with each.
  --init-settings
               Create the settings file, with every setting commented out, and print
               where it is. If it already exists, print where it is and leave it as it is.

Options for converting to text:
  --pretty-print true|false        Indent the XML. Default: true.
  --indent-char tab|space|cr|lf    What to indent with. Default: tab.
  --indentation <n>                How many of those per level. Default: 1.

Other options:
  --error-dialog true|false        Show errors in a dialog too. Default: true.

To change the defaults, set FMCLIP_PRETTY_PRINT, FMCLIP_INDENT_CHAR, FMCLIP_INDENTATION or
FMCLIP_ERROR_DIALOG in the settings file, one per line, such as FMCLIP_INDENT_CHAR=space.
--init-settings creates it, with each setting explained. It is:
  ${settingsFile()}
Environment variables of the same names override the file, and options override both.

On success, converting prints nothing. On an error, it prints the message, shows it in a
dialog, adds it to the error log with the formats on the clipboard, and exits with code 1.
The error log is:
  ${errorLogFile()}`;

const args = process.argv.slice(2);

main().catch((error) => reportError(error, 'fmclip-convert', args));

async function main() {
	const { values } = parseArgs({
		args,
		options: {
			...SETTING_OPTIONS,
			'to-text': { type: 'boolean' },
			'to-fm': { type: 'boolean' },
			formats: { type: 'boolean' },
			'init-settings': { type: 'boolean' },
			help: { type: 'boolean', short: 'h' },
		},
	});
	if (values.help) {
		console.log(HELP);
		return;
	}
	const actions = ['to-text', 'to-fm', 'formats', 'init-settings'].filter((action) => values[action]);
	if (actions.length > 1) {
		throw new Error(`Give one of --to-text, --to-fm, --formats and --init-settings at most. Run fmclip-convert --help to see how.`);
	}
	const action = actions[0] || 'auto';
	if (action === 'init-settings') {
		// It doesn't read the settings, so that it still says where the file is if it has a mistake.
		const { file, created } = createSettingsFile();
		console.log(created
			? `Created the settings file, with every setting commented out:\n  ${file}`
			: `The settings file already exists, and was left as it is:\n  ${file}`);
		return;
	}
	// Every action reads the settings, for error-dialog, so a mistake in them shows up at once.
	const { text } = resolveOptions(values);

	switch (action) {
		case 'auto':
			await convertFMClipboard(text);
			break;
		case 'to-text':
			await convertFromFMClipboard(text);
			break;
		case 'to-fm':
			await convertToFMClipboard();
			break;
		case 'formats':
			for (const format of await listClipboardFormats()) {
				console.log(formatLine(format));
			}
			break;
	}
}
