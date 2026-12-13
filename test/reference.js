// Finds the project the tests compare against, and runs it. For the test scripts only: on a
// problem, it prints a message and exits.
//
// test/config.local.json says where your clones of the projects to compare against are. Copy
// test/config.example.json to it, and fill in the section for the platform you test on:
// - windows.fileMakerPowerShellClipboard: a clone of
//   https://github.com/dansmith65/FileMaker-PowerShell-Clipboard
// - mac.fmClipTools: a clone of https://github.com/DanShockley/FmClipTools. No test uses it yet.
//
// The tests compare against the clone as it is: whatever is checked out there, with any changes
// not committed.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_FILE = path.join(root, 'test', 'config.local.json');
const POWERSHELL_PROJECT = 'https://github.com/dansmith65/FileMaker-PowerShell-Clipboard';
const FMCLIPTOOLS_PROJECT = 'https://github.com/DanShockley/FmClipTools';

/**
 * Returns the path of Convert-FMClip.ps1 in the folder that test/config.local.json gives.
 */
export function findConvertFMClip() {
	if (process.platform !== 'win32') {
		fail('This test needs Windows, and Windows PowerShell.');
	}
	const folder = configuredFolder('windows', 'fileMakerPowerShellClipboard', POWERSHELL_PROJECT);
	const script = path.join(folder, 'Convert-FMClip.ps1');
	if (!fs.existsSync(script)) {
		fail(`${folder} has no Convert-FMClip.ps1. Set windows.fileMakerPowerShellClipboard in`
			+ ` test/config.local.json to the folder of your clone of ${POWERSHELL_PROJECT}.`);
	}
	return script;
}

/**
 * Returns the paths of FmClipTools' two converting scripts in the folder that test/config.local.json
 * gives: { toXml, toFM }. Run one with osascript: it converts the clipboard, as fmclip-convert
 * --to-text --pretty-print false or --to-fm does. Its folder must also have the
 * fmObjectTranslator.applescript that it loads.
 */
export function findFmClipTools() {
	if (process.platform !== 'darwin') {
		fail('This test needs macOS.');
	}
	const folder = configuredFolder('mac', 'fmClipTools', FMCLIPTOOLS_PROJECT);
	const scripts = {
		toXml: path.join(folder, 'Scripts', 'fmClip - Clipboard FM Objects to XML.applescript'),
		toFM: path.join(folder, 'Scripts', 'fmClip - Clipboard XML to FM Objects.applescript'),
	};
	if (![...Object.values(scripts), path.join(folder, 'Scripts', 'fmObjectTranslator.applescript')].every((file) => fs.existsSync(file))) {
		fail(`${folder} doesn't have FmClipTools' scripts in its Scripts folder. Set mac.fmClipTools in`
			+ ` test/config.local.json to the folder of your clone of ${FMCLIPTOOLS_PROJECT}.`);
	}
	return scripts;
}

/**
 * Pipes commands into Windows PowerShell. PowerShell runs a block of piped lines only once an
 * empty line follows it, so end each block with one. env adds environment variables.
 * The execution policy is Bypass, so scripts run whatever the computer's policy is, without
 * asking about files downloaded from the internet.
 */
export function runPowerShell(commands, env = {}) {
	const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-'];
	return spawnSync('powershell.exe', args, {
		input: commands,
		encoding: 'utf8',
		env: testEnvironment(env),
	});
}

/**
 * Returns this process's environment variables, without the settings that Convert-FMClip.ps1
 * reads (the Convert-FMClip.* ones Set-Configuration.ps1 sets) or that fmclip-convert reads
 * (FMCLIP_PRETTY_PRINT, FMCLIP_INDENT_CHAR, FMCLIP_INDENTATION and FMCLIP_ERROR_DIALOG), and with
 * env added. Leaving them out makes the tests give the same results for everyone.
 */
export function testEnvironment(env = {}) {
	const result = {};
	for (const [name, value] of Object.entries(process.env)) {
		if (!/^convert-fmclip\.|^fmclip_(pretty_print|indent_char|indentation|error_dialog)$/i.test(name)) {
			result[name] = value;
		}
	}
	return { ...result, ...env };
}

// Returns the absolute path of the folder that test/config.local.json gives in section.key.
function configuredFolder(section, key, cloneOf) {
	const name = `${section}.${key}`;
	let config;
	try {
		config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^﻿/, ''));
	}
	catch (error) {
		fail(error.code === 'ENOENT'
			? `test/config.local.json is missing. Copy test/config.example.json to it, and set ${name} to the folder of your clone of ${cloneOf}.`
			: `test/config.local.json isn't valid JSON: ${error.message}. In JSON, write each \\ in a path as \\\\, or as /.`);
	}
	const value = config && config[section] ? config[section][key] : undefined;
	if (typeof value !== 'string' || value.trim() === '') {
		fail(`Set ${name} in test/config.local.json to the folder of your clone of ${cloneOf}.`);
	}
	const folder = path.resolve(root, value);
	if (!fs.existsSync(folder)) {
		fail(`${folder}, from ${name} in test/config.local.json, doesn't exist.`);
	}
	return folder;
}

function fail(message) {
	console.error(message);
	process.exit(1);
}
