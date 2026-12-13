// The command line's settings: each comes from its option, else from an environment variable,
// else from the user's settings file, else its default.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, parseEnv } from 'node:util';

// Each setting: its option, its variable in the environment and the settings file, and its default.
export const SETTINGS = Object.freeze([
	{ option: 'pretty-print', variable: 'FMCLIP_PRETTY_PRINT', fallback: 'true' },
	{ option: 'indent-char', variable: 'FMCLIP_INDENT_CHAR', fallback: 'tab' },
	{ option: 'indentation', variable: 'FMCLIP_INDENTATION', fallback: '1' },
	{ option: 'error-dialog', variable: 'FMCLIP_ERROR_DIALOG', fallback: 'true' },
].map(Object.freeze));

// The settings' options, for parseArgs.
export const SETTING_OPTIONS = Object.freeze(Object.fromEntries(
	SETTINGS.map(({ option }) => [option, Object.freeze({ type: 'string' })])));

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
 * Creates the settings file, with every setting commented out, unless it already exists: it never
 * changes a file that does. Returns { file, created }: the file's path, and whether it created it.
 * Throws if it can't create the file.
 */
export function createSettingsFile() {
	const file = settingsFile();
	try {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		// wx: fails if the file exists, even if another program has just created it.
		fs.writeFileSync(file, settingsTemplate(), { flag: 'wx' });
	}
	catch (error) {
		if (error.code === 'EEXIST') {
			return { file, created: false };
		}
		throw new Error(`Could not create the settings file ${file}: ${error.message}`);
	}
	return { file, created: true };
}

// The text of a new settings file: comments only, so every setting keeps its default. With the
// platform's line breaks, for Windows editors that still want CRLF.
function settingsTemplate() {
	const fallback = (variable) => SETTINGS.find((setting) => setting.variable === variable).fallback;
	return [
		'# Settings for fmclip-convert and fmclip-paste, from the filemaker-clipboard package.',
		'# To change one, remove the # at the start of its line, then change its value.',
		'# Environment variables of the same names override this file, and options override both.',
		'# A name that isn\'t one of these settings is an error, so that a typing mistake is noticed.',
		'',
		'# Indent XML text: true or false.',
		`# FMCLIP_PRETTY_PRINT=${fallback('FMCLIP_PRETTY_PRINT')}`,
		'',
		'# What to indent with: tab, space, cr or lf.',
		`# FMCLIP_INDENT_CHAR=${fallback('FMCLIP_INDENT_CHAR')}`,
		'',
		'# How many of those per level: a whole number, 0 or more.',
		`# FMCLIP_INDENTATION=${fallback('FMCLIP_INDENTATION')}`,
		'',
		'# Show errors in a dialog too: true or false. Scripts that run fmclip-convert should turn',
		'# it off with --error-dialog false, or they wait until someone closes the dialog.',
		`# FMCLIP_ERROR_DIALOG=${fallback('FMCLIP_ERROR_DIALOG')}`,
		'',
	].join(os.EOL);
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
		throw new Error(`The settings file ${file} has ${unknown.join(', ')}, which fmclip-convert and fmclip-paste don't use. `
			+ `It uses ${known.join(', ')}.`);
	}
	return settings;
}

/**
 * Returns the settings, checked: { text, errorDialog }. text holds the options for converting to
 * text, as convertFromFMClipboard takes them, and errorDialog whether to show errors in a dialog.
 * values holds the options given, as parseArgs returns them. Throws as resolveSettings does, or
 * if a value isn't valid.
 */
export function resolveOptions(values) {
	const settings = resolveSettings(values);
	return {
		text: {
			prettyPrint: parseBoolean(settings['pretty-print'], 'pretty-print (FMCLIP_PRETTY_PRINT)'),
			indentChar: parseIndentChar(settings['indent-char'], 'indent-char (FMCLIP_INDENT_CHAR)'),
			indentation: parseCount(settings.indentation, 'indentation (FMCLIP_INDENTATION)'),
		},
		errorDialog: parseBoolean(settings['error-dialog'], 'error-dialog (FMCLIP_ERROR_DIALOG)'),
	};
}

/**
 * Whether to show an error in a dialog, from the command line's arguments, for after an error: it
 * never throws. If the options or the settings file can't be read, it goes by the option and the
 * environment variable alone. Anything but false shows the dialog, so that an error is seen.
 */
export function errorDialogWanted(args) {
	let option;
	try {
		option = parseArgs({ args, options: { 'error-dialog': SETTING_OPTIONS['error-dialog'] }, strict: false })
			.values['error-dialog'];
	}
	catch {
		// Go by the environment variable and the settings file.
	}
	if (typeof option !== 'string') {
		option = undefined;
	}
	let value;
	try {
		value = resolveSettings({ 'error-dialog': option })['error-dialog'];
	}
	catch {
		value = option ?? process.env.FMCLIP_ERROR_DIALOG ?? 'true';
	}
	return !/^false$/i.test(value.trim());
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
