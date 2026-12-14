// Tests the command line end to end, through the real Windows clipboard, against Convert-FMClip.ps1.
//
// Usage: node test/clipboard-e2e.js
//
// It replaces what is on the clipboard many times, and doesn't put back what was there: copy
// anything you want to keep somewhere first.
//
// It checks that:
// - Converting text to FileMaker objects gives the same bytes as Convert-FMClip.ps1, and converting
//   FileMaker objects to text gives the same text, with each indent setting.
// - Indented text converts back to the same FileMaker data.
// - Only the kept formats stay on the clipboard, in order and byte for byte, and Windows makes
//   the formats it can from them.
// - The options, and their errors, work, and errors go in the error log with the clipboard's formats.
//   The error dialog is turned off, with FMCLIP_ERROR_DIALOG=false.
// - It waits while another program has the clipboard open, and gives up after about a second.
//
// It runs the command line with the Node.js that runs this test: run it with each version to test.
// It needs Windows PowerShell, and a clone of FileMaker-PowerShell-Clipboard: reference.js says how
// to set up test/config.local.json. It runs the clone's Convert-FMClip.ps1.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import {
	CF_BITMAP, CF_DIB, CF_TEXT, CF_UNICODETEXT,
	hasFormat, listFormats, readClipboard, registerFormat, writeClipboard,
} from '../src/win32-clipboard.js';
import { SETTINGS } from '../src/settings.js';
import { findConvertFMClip, runPowerShell, testEnvironment } from './reference.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'bin', 'fmclip-convert.js');

// Before touching the clipboard: this exits if test/config.local.json isn't set up.
const convertFMClipPath = findConvertFMClip();

// fmclip-convert's settings file goes in this folder, in place of the user's %APPDATA%.
const settingsHome = fs.mkdtempSync(path.join(os.tmpdir(), 'fmclip-test-'));
const settingsPath = path.join(settingsHome, 'filemaker-clipboard', '.env');
const errorLogPath = path.join(settingsHome, 'filemaker-clipboard', 'errors.log');
process.on('exit', () => fs.rmSync(settingsHome, { recursive: true, force: true }));

const CASES = [
	{
		format: 'Mac-XMSS',
		xml: '<fmxmlsnippet type="FMObjectList">\r\n'
			+ '\t<Step enable="True" id="89" name="# (comment)">\r\n'
			+ '\t\t<Text>line 1&#13;line 2 ¶ é 中 😀</Text>\r\n'
			+ '\t</Step>\r\n'
			+ '\t<Step enable="True" id="141" name="Set Variable">\r\n'
			+ '\t\t<Value><Calculation><![CDATA[Let ( [\r\n\t~a = "¶" ] ;\r\n\t~a )]]></Calculation></Value>\r\n'
			+ '\t\t<Name>$x</Name>\r\n'
			+ '\t</Step>\r\n'
			+ '</fmxmlsnippet>',
	},
	{
		format: 'Mac-XML2',
		xml: '<fmxmlsnippet type="LayoutObjectList"><Layout enclosingRectTop="0">'
			+ '<Object type="Text" name="a&#10;b"><Text>x</Text></Object></Layout></fmxmlsnippet>',
	},
	{
		format: 'Mac-XMSC',
		xml: '<?xml version="1.0" encoding="UTF-8"?><fmxmlsnippet type="FMObjectList">'
			+ '<Group id="1" name="Folder"><Script id="2" name="S"/></Group></fmxmlsnippet>',
	},
];
const STEP_XML = CASES[0].xml;

let failures = 0;
console.log('This test replaces the clipboard, and leaves on it whatever its last step put there.');

try {
	await testMatchesPowerShell();
	await testKeptFormats();
	await testCommands();
	await testClipboardHeldByAnotherProgram();
}
catch (error) {
	// A section that stops part way is a failure too, so the summary doesn't say all passed.
	check(`the test stopped with an error: ${error.stack}`, false);
}
finally {
	console.log(`\n${failures === 0 ? 'All passed' : `${failures} failed`}.`);
	process.exitCode = failures > 0 ? 1 : 0;
}

async function testMatchesPowerShell() {
	for (const { format, xml } of CASES) {
		console.log(`\n== Same results as PowerShell: ${format}`);
		const id = registerFormat(format);

		// Text to FileMaker objects, in PowerShell and then in Node, from the same clipboard text.
		// Convert-FMClip.ps1 converts this way because the clipboard has no FileMaker objects.
		await setText(xml);
		let result = convertFMClip();
		check('Convert-FMClip.ps1 converts the text to FileMaker objects', result.status === 0, result.stderr.trim());
		const expected = await getData(id);
		const keptByPowerShell = await getText();
		await setText(xml);
		result = convert('--to-fm');
		check('to-fm runs, and prints nothing', result.status === 0 && result.stdout === '', result.stderr.trim());
		const actual = await getData(id);
		check(`to-fm data matches PowerShell's byte for byte (${actual && actual.length} bytes)`,
			!!expected && !!actual && expected.equals(actual),
			expected && actual ? `PowerShell ${preview(fmXml(expected))}\n        Node       ${preview(fmXml(actual))}` : 'missing data');
		check('the length prefix is the UTF-8 byte count', !!actual && actual.readUInt32LE(0) === actual.length - 4);
		check('to-fm keeps the clipboard text', (await getText()) === xml && keptByPowerShell === xml);
		const names = await formatNames();
		check(`to-fm leaves only the FileMaker format and text: ${names.join(', ')}`,
			names.every((name) => name === format || ['CF_UNICODETEXT', 'CF_TEXT', 'CF_OEMTEXT', 'CF_LOCALE'].includes(name)));

		// FileMaker objects to text, each time from the same clipboard with only FileMaker's data.
		const styles = [
			['indented with a tab', { prettyPrint: true, indentChar: 'tab', indentation: 1 }, ['--to-text']],
			['indented with 2 spaces', { prettyPrint: true, indentChar: 'space', indentation: 2 },
				['--to-text', '--indent-char', 'space', '--indentation', '2']],
			['not indented', { prettyPrint: false }, ['--to-text', '--pretty-print', 'false']],
			['indented with 2 spaces, from the settings file', { prettyPrint: true, indentChar: 'space', indentation: 2 },
				['--to-text'], { file: 'FMCLIP_INDENT_CHAR=space\nFMCLIP_INDENTATION=2\n' }],
			['not indented, from an environment variable, which beats the file', { prettyPrint: false },
				['--to-text'], { env: { FMCLIP_PRETTY_PRINT: 'false' }, file: 'FMCLIP_PRETTY_PRINT=true\n' }],
			['indented with a tab, from an option, which beats both', { prettyPrint: true, indentChar: 'tab', indentation: 1 },
				['--to-text', '--indent-char', 'tab'], { env: { FMCLIP_INDENT_CHAR: 'space' }, file: 'FMCLIP_INDENT_CHAR=lf\n' }],
		];
		for (const [label, settings, args, userSettings = {}] of styles) {
			await writeClipboard([[id, actual]]);
			const byPowerShell = convertFMClip(settings);
			const expectedText = await getText();
			await writeClipboard([[id, actual]]);
			result = convertWith(userSettings, ...args);
			const actualText = await getText();
			check(`to-text ${label}: same text as Convert-FMClip.ps1`,
				byPowerShell.status === 0 && result.status === 0 && expectedText !== null && expectedText === actualText,
				`PowerShell ${byPowerShell.status === 0 ? preview(expectedText) : `failed: ${byPowerShell.stderr.trim()}`}`
				+ `\n        Node       ${preview(actualText)}`);
			const after = await getData(id);
			check(`to-text ${label}: FileMaker data unchanged`, !!after && after.equals(actual));
		}

		await writeClipboard([[id, actual]]);
		convert('--to-text');
		await setText(await getText());
		convert('--to-fm');
		const roundTrip = await getData(id);
		check('indented text converts back to the same FileMaker data', !!roundTrip && roundTrip.equals(actual));
	}
}

async function testKeptFormats() {
	console.log('\n== Kept formats');
	const ids = {
		step: registerFormat('Mac-XMSS'),
		valueList: registerFormat('Mac-XMVL'),
		dotnet: registerFormat('System.String'),
		html: registerFormat('HTML Format'),
		fnam: registerFormat('Mac-FNAM'),
		png: registerFormat('PNG'),
		size: registerFormat('Mac-SIZE'),
		list: registerFormat('Mac-LIST'),
	};
	// FileMaker's formats for a PNG picture on a layout, as it wrote them for a 120 by 120 picture
	// named transparency-test.png. The PNG is only its signature: nothing reads it.
	const picture = [
		[ids.fnam, Buffer.from('21000000000000010533373b3d3f00152e283b34292a3b283f343923772e3f292e742a343d', 'hex')],
		[ids.png, Buffer.from('89504e470d0a1a0a', 'hex')],
		[ids.size, Buffer.from('0400000000780078', 'hex')],
		[ids.list, Buffer.from('0c000000464e414d504e476653495a45', 'hex')],
	];
	const keepsPicture = (data) => picture.every(([id, bytes]) => startsWith(data.get(id), bytes));
	// A 1 by 1 pixel, 24-bit picture, so Windows can make CF_BITMAP from it.
	const dib = Buffer.alloc(44);
	dib.writeUInt32LE(40, 0);
	dib.writeInt32LE(1, 4);
	dib.writeInt32LE(1, 8);
	dib.writeUInt16LE(1, 12);
	dib.writeUInt16LE(24, 14);
	dib.writeUInt32LE(4, 20);
	dib[40] = 0xff;
	const dotnet = Buffer.from('pretend .NET text from FileMaker');
	const html = Buffer.from('Version:0.9\r\nStartHTML:0\r\n<b>old</b>\0');
	const keptOrder = 'Mac-XMSS,CF_UNICODETEXT,Mac-FNAM,PNG,Mac-SIZE,Mac-LIST,CF_DIB,System.String';

	await writeClipboard([
		[ids.step, fmData(STEP_XML)], ...picture, [ids.html, html], [CF_TEXT, Buffer.from('old ANSI text\0', 'latin1')],
		[CF_UNICODETEXT, text('old text')], [CF_DIB, dib], [ids.dotnet, dotnet],
	]);
	let result = convert('--to-text');
	check('to-text runs, and prints nothing', result.status === 0 && result.stdout === '', result.stderr.trim());
	let data = await readClipboard([ids.step, ...picture.map(([id]) => id), CF_DIB, ids.dotnet, CF_TEXT]);
	let names = await formatNames();
	check(`to-text writes the kept formats in order: ${names.join(', ')}`, names.slice(0, 8).join() === keptOrder);
	check('to-text removes HTML Format', !names.includes('HTML Format'));
	check('to-text keeps the FileMaker data, the picture formats, CF_DIB and System.String byte for byte',
		startsWith(data.get(ids.step), fmData(STEP_XML)) && keepsPicture(data) && startsWith(data.get(CF_DIB), dib)
		&& startsWith(data.get(ids.dotnet), dotnet));
	const xml = await getText();
	const ansi = data.has(CF_TEXT) ? data.get(CF_TEXT).toString('latin1').split('\0')[0] : '';
	// ANSI can't hold 中 or 😀, so only the start is compared.
	check('to-text writes the XML, and Windows makes CF_TEXT from it, not from the old text',
		xml !== null && xml.startsWith('<fmxmlsnippet') && ansi.startsWith(xml.slice(0, 60)) && !ansi.includes('old'), preview(ansi));
	check('Windows offers CF_BITMAP, made from CF_DIB', hasFormat(CF_BITMAP));

	await writeClipboard([
		[ids.valueList, fmData('<a/>')], ...picture, [ids.html, html],
		[CF_UNICODETEXT, text(STEP_XML)], [CF_DIB, dib], [ids.dotnet, dotnet],
	]);
	result = convert('--to-fm');
	check('to-fm runs', result.status === 0, result.stderr.trim());
	data = await readClipboard([...picture.map(([id]) => id), CF_DIB, ids.dotnet]);
	names = await formatNames();
	check(`to-fm writes the kept formats in order: ${names.join(', ')}`, names.slice(0, 8).join() === keptOrder);
	check('to-fm removes HTML Format and the old FileMaker format', !names.includes('HTML Format') && !names.includes('Mac-XMVL'));
	check('to-fm keeps the text, the picture formats, CF_DIB and System.String byte for byte',
		(await getText()) === STEP_XML && keepsPicture(data) && startsWith(data.get(CF_DIB), dib) && startsWith(data.get(ids.dotnet), dotnet));

	result = convert('--formats');
	check('formats says what converting does with each format',
		/CF_DIB\s+kept: picture/.test(result.stdout) && /PNG\s+kept: picture file/.test(result.stdout)
		&& /CF_BITMAP\s+made by Windows from CF_DIB/.test(result.stdout)
		&& /System\.String\s+kept: text for \.NET programs/.test(result.stdout),
		result.stdout);
}

async function testCommands() {
	console.log('\n== Commands and errors');
	await writeClipboard([[registerFormat('Mac-XMSS'), fmData('<a/>')]]);
	let result = convert();
	check('with no option, converts FileMaker objects to text, and prints nothing',
		result.status === 0 && result.stdout === '' && (await getText()) !== null, result.stderr);

	await setText(STEP_XML);
	result = convert();
	check('with no option, converts text to FileMaker objects, and prints nothing',
		result.status === 0 && result.stdout === '' && (await getData(registerFormat('Mac-XMSS'))) !== null, result.stderr);

	// Convert-FMClip.ps1 before 2.2.0 always writes a folder in the script format, so this isn't compared with it.
	const folderXml = '<fmxmlsnippet type="FMObjectList"><Group id="1" name="Folder"><Group id="2" name="Empty" />'
		+ '<CustomFunction id="3" name="CF"><Calculation><![CDATA[1]]></Calculation></CustomFunction></Group></fmxmlsnippet>';
	await setText(folderXml);
	result = convert('--to-fm');
	const folderData = await getData(registerFormat('Mac-XMFN'));
	check('a custom function folder goes in the custom function format',
		result.status === 0 && !!folderData && fmXml(folderData) === folderXml && (await getData(registerFormat('Mac-XMSC'))) === null,
		result.stderr);

	// FileMaker Pro 19 and 20.3 copy a theme as "Mac-", and 21.1 and 26.1 as "Mac-XMTH". Convert-FMClip.ps1
	// before 2.2.0 knows only "Mac-", so this isn't compared with it.
	const themeXml = '<fmxmlsnippet type="FMObjectList"><Theme platform="desktop" group="custom" name="T" /></fmxmlsnippet>';
	const themeIds = { new: registerFormat('Mac-XMTH'), old: registerFormat('Mac-') };
	for (const [label, id] of Object.entries(themeIds)) {
		await writeClipboard([[id, fmData(themeXml)]]);
		result = convertWith({ env: { FMCLIP_PRETTY_PRINT: 'false' } }, '--to-text');
		const themeText = await getText();
		check(`to-text reads a theme from ${label === 'new' ? 'Mac-XMTH' : 'Mac-'}`,
			result.status === 0 && themeText === themeXml, result.stderr || preview(themeText));
	}
	await setText(themeXml);
	result = convert('--to-fm');
	const themeData = await readClipboard(Object.values(themeIds));
	check('to-fm writes a theme as Mac-XMTH, then Mac-, with the same data',
		result.status === 0 && (await formatNames()).slice(0, 2).join() === 'Mac-XMTH,Mac-'
		&& !!themeData.get(themeIds.new) && fmXml(themeData.get(themeIds.new)) === themeXml
		&& !!themeData.get(themeIds.old) && themeData.get(themeIds.old).equals(themeData.get(themeIds.new)),
		result.stderr);

	await setText('Set Variable [ $x ; Value: 1 ]');
	result = convert();
	check(`text that isn't XML fails with a message: ${result.stderr.trim()}`,
		result.status === 1 && /not valid XML/.test(result.stderr));
	const logLines = fs.existsSync(errorLogPath) ? fs.readFileSync(errorLogPath, 'utf8').split('\r\n') : [];
	check('the error goes in the error log, with the formats on the clipboard',
		/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\tfmclip-convert\t.*not valid XML/.test(logLines[0])
		&& logLines[1] === '\tFormats on the clipboard:' && /^\t\s+13  CF_UNICODETEXT\s+kept: text$/.test(logLines[2])
		&& logLines.slice(1, -1).every((line) => line.startsWith('\t')) && logLines.at(-1) === '',
		logLines.join('\n'));

	await setText('<fmxmlsnippet type="FMObjectList"><Unknown/></fmxmlsnippet>');
	result = convert('--to-fm');
	check(`an unsupported type fails: ${result.stderr.trim()}`,
		result.status === 1 && /type Unknown are not supported/.test(result.stderr));

	result = convert('--to-text');
	check(`to-text without FileMaker objects fails: ${result.stderr.trim()}`,
		result.status === 1 && /does not contain any FileMaker objects/.test(result.stderr));

	result = convert('--to-text', '--indent-char', 'x');
	check(`a bad option fails: ${result.stderr.trim()}`, result.status === 1);

	result = convert('--to-text', '--to-fm');
	check(`two of --to-text, --to-fm, --formats and --init-settings fail: ${result.stderr.trim()}`,
		result.status === 1 && /one of --to-text, --to-fm, --formats and --init-settings at most/.test(result.stderr));

	result = convert('--init-settings');
	const created = fs.existsSync(settingsPath) ? fs.readFileSync(settingsPath, 'utf8') : '';
	check('init-settings creates a settings file of comments only, with every setting, and prints where it is',
		result.status === 0 && result.stdout.includes(settingsPath) && /^Created/.test(result.stdout)
			&& Object.keys(parseEnv(created)).length === 0
			&& SETTINGS.every(({ variable, fallback }) => created.includes(`# ${variable}=${fallback}`)),
		created);

	result = convertWith({ file: 'FMCLIP_INDENT=space\n' }, '--init-settings');
	check('init-settings leaves a settings file that exists, even one with a mistake, and prints where it is',
		result.status === 0 && result.stdout.includes(settingsPath) && /already exists/.test(result.stdout)
			&& fs.readFileSync(settingsPath, 'utf8') === 'FMCLIP_INDENT=space\n',
		result.stdout + result.stderr);

	result = convert('to-text');
	check(`a subcommand, which there are no longer, fails: ${result.stderr.trim()}`, result.status === 1);

	result = convertWith({ file: 'FMCLIP_INDENT_CHAR=x\n' }, '--to-text');
	check(`a bad value in the settings file fails: ${result.stderr.trim()}`,
		result.status === 1 && /FMCLIP_INDENT_CHAR/.test(result.stderr));

	result = convertWith({ file: 'FMCLIP_INDENT=space\n' }, '--to-text');
	check(`an unknown name in the settings file fails: ${result.stderr.trim()}`,
		result.status === 1 && /FMCLIP_INDENT\b.*don't use/.test(result.stderr));

	result = convert('--formats');
	check('formats lists the clipboard',
		result.status === 0 && /CF_UNICODETEXT\s+kept: text/.test(result.stdout) && /CF_TEXT\s+made by Windows/.test(result.stdout),
		result.stdout);
}

async function testClipboardHeldByAnotherProgram() {
	console.log('\n== Another program holding the clipboard');
	// Windows only keeps two programs from opening the clipboard at once if one of them uses a
	// window, so test both kinds of program.
	for (const withWindow of [true, false]) {
		const kind = withWindow ? 'with a window' : 'without a window';
		await setText(STEP_XML);

		let holder = await holdClipboard(400, withWindow);
		let started = Date.now();
		let result = convert('--to-fm');
		check(`held ${kind} for 0.4 s: waits, then converts (${Date.now() - started} ms)`, result.status === 0, result.stderr);
		await holder.exited;

		holder = await holdClipboard(3000, withWindow);
		started = Date.now();
		result = convert('--to-fm');
		check(`held ${kind} for 3 s: gives up after about 1 s (${Date.now() - started} ms): ${result.stderr.trim()}`,
			result.status === 1 && /Could not open the clipboard/.test(result.stderr));
		await holder.exited;
	}
}

// Opens the clipboard in another process, with or without a window, for ms milliseconds. Resolves
// once it is open, with { exited }: a promise that resolves when that process exits. (Resolving
// with that promise itself would wait for it.)
function holdClipboard(ms, withWindow) {
	const child = spawn(process.execPath, ['--input-type=module', '-e', `
		import koffi from 'koffi';
		const user32 = koffi.load('user32.dll');
		const OpenClipboard = user32.func('int __stdcall OpenClipboard(void *owner)');
		const CloseClipboard = user32.func('int __stdcall CloseClipboard()');
		const CreateWindowExW = user32.func('void * __stdcall CreateWindowExW(uint32_t exStyle, str16 className, str16 windowName, uint32_t style, int x, int y, int width, int height, void *parent, void *menu, void *instance, void *param)');
		const window = ${withWindow} ? CreateWindowExW(0, 'STATIC', null, 0, 0, 0, 0, 0, null, null, null, null) : null;
		// Another program, such as a clipboard manager, may be reading the clipboard just after the
		// last step changed it: try 10 times, 100 ms apart, as fmclip-convert does.
		for (let tries = 1; !OpenClipboard(window); tries++) {
			if (tries === 10) {
				process.exit(2);
			}
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		console.log('open');
		setTimeout(() => {
			CloseClipboard();
			process.exit(0);
		}, ${ms});
	`], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
	const exited = new Promise((resolve) => child.once('exit', resolve));
	return new Promise((resolve, reject) => {
		child.stdout.once('data', () => resolve({ exited }));
		child.once('exit', (code) => reject(new Error(`The process holding the clipboard exited with code ${code}.`)));
	});
}

function check(label, ok, detail = '') {
	if (!ok) {
		failures++;
	}
	console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? `\n        ${detail}` : ''}`);
}

// Runs Convert-FMClip.ps1, which converts whichever way the clipboard needs. Its Convert-FMClip.*
// environment variables override its parameters, so they carry the settings.
function convertFMClip({ prettyPrint = true, indentChar = 'tab', indentation = 1 } = {}) {
	return runPowerShell(
		'try { & $env:FMCLIP_CONVERT_FMCLIP } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }\r\n\r\n',
		{
			FMCLIP_CONVERT_FMCLIP: convertFMClipPath,
			'Convert-FMClip.prettyPrint': prettyPrint ? 'True' : 'False',
			'Convert-FMClip.prettyPrintChar': indentChar,
			'Convert-FMClip.prettyPrintIndentation': String(indentation),
		});
}

// Runs fmclip-convert without the user's settings, so that its defaults are tested.
function convert(...args) {
	return convertWith({}, ...args);
}

// Runs fmclip-convert with the settings in env, and with a settings file of the text given, if any. Its
// settings file and error log are in a folder of the test's own, not the user's, which starts empty
// each time. Errors aren't shown in a dialog, which would wait for someone to close it.
function convertWith({ env = {}, file } = {}, ...args) {
	fs.rmSync(path.dirname(settingsPath), { recursive: true, force: true });
	if (file !== undefined) {
		fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
		fs.writeFileSync(settingsPath, file);
	}
	return spawnSync(process.execPath, [cli, ...args], {
		encoding: 'utf8',
		env: testEnvironment({ APPDATA: settingsHome, XDG_CONFIG_HOME: settingsHome, FMCLIP_ERROR_DIALOG: 'false', ...env }),
	});
}

function text(value) {
	return Buffer.from(value + '\0', 'utf16le');
}

function setText(value) {
	return writeClipboard([[CF_UNICODETEXT, text(value)]]);
}

async function getText() {
	const bytes = (await readClipboard([CF_UNICODETEXT])).get(CF_UNICODETEXT);
	return bytes ? bytes.toString('utf16le').split('\0')[0] : null;
}

async function getData(id) {
	return (await readClipboard([id])).get(id) || null;
}

async function formatNames() {
	return (await listFormats()).map((format) => format.name);
}

// FileMaker's data on Windows: a 4-byte little-endian length, then that many bytes of UTF-8 XML.
function fmData(xml) {
	const bytes = Buffer.from(xml, 'utf8');
	const data = Buffer.alloc(4 + bytes.length);
	data.writeUInt32LE(bytes.length, 0);
	bytes.copy(data, 4);
	return data;
}

function fmXml(data) {
	return data.toString('utf8', 4, 4 + data.readUInt32LE(0));
}

// Windows can round the size of clipboard data up, so compare only the bytes that were written.
function startsWith(actual, expected) {
	return !!actual && actual.length >= expected.length && actual.subarray(0, expected.length).equals(expected);
}

function preview(value) {
	return JSON.stringify(value).slice(0, 100);
}
