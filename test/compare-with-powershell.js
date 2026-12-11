// Checks that src/xml.js reads and writes XML exactly as Convert-FMClip.ps1 does.
//
// Usage: node test/compare-with-powershell.js [file or folder ...]
//
// Without paths, it uses the cases in xml-edge-cases.js. Otherwise, it uses the files given
// and the .xml files in the folders given, such as a folder of sample clips. For each XML text, it
// compares the minified text and the text indented with each indent character
// Convert-FMClip.ps1 accepts. Invalid XML must fail in both.
//
// It needs Windows PowerShell, and a clone of FileMaker-PowerShell-Clipboard: reference.js says how
// to set up test/config.local.json. It runs only the Format-XML and Unformat-XML functions from the
// clone's Convert-FMClip.ps1, not the script, which would change the clipboard.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { formatXml, parseXml } from '../src/xml.js';
import { findConvertFMClip, runPowerShell } from './reference.js';
import edgeCases from './xml-edge-cases.js';

const { positionals: inputs } = parseArgs({ allowPositionals: true });
const convertFMClipPath = findConvertFMClip();

// Each indent is one character repeated, as Convert-FMClip.ps1's settings give it.
const STYLES = [
	{ name: 'minified', indentChars: '' },
	{ name: 'tab', indentChars: '\t' },
	{ name: 'two spaces', indentChars: '  ' },
	{ name: 'cr', indentChars: '\r' },
	{ name: 'lf', indentChars: '\n' },
];

const cases = inputs.length > 0 ? readCases(inputs) : edgeCases;
const dotnet = runConvertFMClip(cases);
let failures = 0;

cases.forEach((testCase, index) => {
	const expected = dotnet[index];
	const actual = runNode(testCase.xml);
	const problems = [];
	if ((expected.error === undefined) !== (actual.error === undefined)) {
		problems.push(`PowerShell ${describe(expected.error)}, Node ${describe(actual.error)}`);
	}
	else if (expected.error === undefined) {
		for (const { name } of STYLES) {
			const difference = compare(expected.styles[name], actual.styles[name]);
			if (difference) {
				problems.push(`${name}: ${difference}`);
			}
		}
	}
	if (problems.length === 0) {
		console.log(`ok    ${testCase.name}${expected.error ? ' (invalid in both)' : ''}`);
	}
	else {
		failures++;
		console.log(`FAIL  ${testCase.name}`);
		for (const problem of problems) {
			console.log(`        ${problem}`);
		}
	}
});

console.log(`\n${cases.length - failures} of ${cases.length} match.`);
process.exitCode = failures > 0 ? 1 : 0;

function readCases(paths) {
	const files = paths.flatMap((item) => {
		if (!fs.statSync(item).isDirectory()) {
			return [item];
		}
		return fs.readdirSync(item)
			.filter((name) => name.toLowerCase().endsWith('.xml'))
			.map((name) => path.join(item, name));
	});
	// Read the bytes as UTF-8 without removing a byte order mark, as the PowerShell side does.
	return files.map((file) => ({ name: file, xml: fs.readFileSync(file).toString('utf8') }));
}

function runNode(xml) {
	let document;
	try {
		document = parseXml(xml, 'The XML');
	}
	catch (error) {
		return { error: error.message };
	}
	const styles = {};
	for (const { name, indentChars } of STYLES) {
		styles[name] = { text: formatXml(document, indentChars) };
	}
	return { styles };
}

function runConvertFMClip(testCases) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fmclip-compare-'));
	try {
		testCases.forEach((testCase, index) => {
			fs.writeFileSync(path.join(folder, `${index}.in`), testCase.xml, 'utf8');
		});
		const styles = STYLES
			.map(({ name, indentChars }) => {
				const codes = [...indentChars].map((char) => char.charCodeAt(0)).join(',');
				return `@{ Name = '${name}'; Chars = [string]::new([char[]]@(${codes})) }`;
			})
			.join(', ');
		// No empty lines inside the block: piped PowerShell runs a block when an empty line follows it.
		// Convert-FMClip.ps1 indents with Format-XML, and minifies with Unformat-XML before converting
		// text to FileMaker objects.
		const commands = [
			'& {',
			'$utf8 = New-Object System.Text.UTF8Encoding $false',
			'$parsed = [System.Management.Automation.Language.Parser]::ParseFile($env:FMCLIP_CONVERT_FMCLIP, [ref]$null, [ref]$null)',
			'$functions = @($parsed.FindAll({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and @("Format-XML", "Unformat-XML") -contains $node.Name }, $true))',
			'if ($functions.Count -ne 2) { throw "$env:FMCLIP_CONVERT_FMCLIP does not define both Format-XML and Unformat-XML, which this test runs." }',
			'foreach ($function in $functions) { . ([scriptblock]::Create($function.Extent.Text)) }',
			`$styles = @(${styles})`,
			'foreach ($file in Get-ChildItem -LiteralPath $env:FMCLIP_COMPARE_FOLDER -Filter *.in) {',
			'  $base = $file.FullName.Substring(0, $file.FullName.Length - 3)',
			'  $xml = $utf8.GetString([System.IO.File]::ReadAllBytes($file.FullName))',
			'  try { $null = Unformat-XML $xml }',
			'  catch { [System.IO.File]::WriteAllText("$base.error", $_.Exception.Message, $utf8); continue }',
			'  foreach ($style in $styles) {',
			'    try {',
			'      if ($style.Chars) { $text = Format-XML $xml -indentChar $style.Chars[0] -indentation $style.Chars.Length }',
			'      else { $text = Unformat-XML $xml }',
			'      $extension = "out"',
			'    }',
			'    catch { $text = $_.Exception.Message; $extension = "error" }',
			'    [System.IO.File]::WriteAllText("$base.$($style.Name).$extension", $text, $utf8)',
			'  }',
			'}',
			'}',
			'',
			'',
		].join('\r\n');
		const result = runPowerShell(commands, {
			FMCLIP_CONVERT_FMCLIP: convertFMClipPath,
			FMCLIP_COMPARE_FOLDER: folder,
		});
		if (result.error || result.status !== 0 || result.stderr.trim()) {
			throw new Error(`PowerShell failed: ${result.error ? result.error.message : result.stderr}`);
		}
		const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined);
		return testCases.map((testCase, index) => {
			const base = path.join(folder, String(index));
			const error = read(`${base}.error`);
			if (error !== undefined) {
				return { error };
			}
			const styleResults = {};
			for (const { name } of STYLES) {
				const text = read(`${base}.${name}.out`);
				styleResults[name] = text !== undefined ? { text } : { error: read(`${base}.${name}.error`) };
			}
			return { styles: styleResults };
		});
	}
	finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}

function compare(expected, actual) {
	if (expected.error !== undefined || actual.error !== undefined) {
		return expected.error !== undefined && actual.error !== undefined
			? ''
			: `PowerShell ${describe(expected.error)}, Node ${describe(actual.error)}`;
	}
	if (expected.text === actual.text) {
		return '';
	}
	let at = 0;
	while (expected.text[at] === actual.text[at]) {
		at++;
	}
	const around = (text) => JSON.stringify(text.slice(Math.max(0, at - 30), at + 30));
	return `differs at character ${at}\n          PowerShell: ${around(expected.text)}\n          Node:       ${around(actual.text)}`;
}

function describe(error) {
	return error === undefined ? 'succeeded' : `failed (${error.trim()})`;
}
