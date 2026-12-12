// The command line's settings: each comes from its option, else from an environment variable,
// else from the user's settings file, else its default.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

// Each setting: its option, its variable in the environment and the settings file, and its default.
export const SETTINGS = Object.freeze([
	{ option: 'pretty-print', variable: 'FMCLIP_PRETTY_PRINT', fallback: 'true' },
	{ option: 'indent-char', variable: 'FMCLIP_INDENT_CHAR', fallback: 'tab' },
	{ option: 'indentation', variable: 'FMCLIP_INDENTATION', fallback: '1' },
].map(Object.freeze));

/**
 * The path of the user's settings file: filemaker-clipboard\.env in %APPDATA% on Windows, and
 * filemaker-clipboard/.env in $XDG_CONFIG_HOME or ~/.config elsewhere. The folder is named after
 * the package. It is in the user's folder, not the package's, so that installing a new version
 * keeps it.
 */
export function settingsFile() {
	const folder = process.platform === 'win32'
		? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
		: process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
	return path.join(folder, 'filemaker-clipboard', '.env');
}

/**
 * Returns the value of each setting, by option name, as a string. values holds the options given,
 * as parseArgs returns them. Throws if the settings file can't be read, or has a name that isn't
 * a setting, which is likely a typing mistake.
 */
export function resolveSettings(values) {
	const file = settingsFile();
	const fromFile = readSettingsFile(file);
	const result = {};
	for (const { option, variable, fallback } of SETTINGS) {
		const value = [values[option], process.env[variable], fromFile[variable]].find((v) => v !== undefined);
		result[option] = value !== undefined ? value.trim() : fallback;
	}
	return result;
}

function readSettingsFile(file) {
	let text;
	try {
		text = fs.readFileSync(file, 'utf8');
	}
	catch (error) {
		if (error.code === 'ENOENT') {
			return {};
		}
		throw new Error(`Could not read the settings file ${file}: ${error.message}`);
	}
	const settings = parseEnv(text);
	const known = SETTINGS.map((setting) => setting.variable);
	const unknown = Object.keys(settings).filter((name) => !known.includes(name));
	if (unknown.length > 0) {
		throw new Error(`The settings file ${file} has ${unknown.join(', ')}, which fmclip-convert doesn't use. `
			+ `It uses ${known.join(', ')}.`);
	}
	return settings;
}
