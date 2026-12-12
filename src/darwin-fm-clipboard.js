// Converts FileMaker objects on the macOS clipboard to and from XML text, as FmClipTools does.
// fm-clipboard.js loads this on macOS: see it for what each function does.
//
// NOT TESTED YET: written on Windows from FmClipTools' fmObjectTranslator.applescript (4.1.6).
// CLAUDE.local.md lists what to check on a Mac.
//
// FileMaker's data on the macOS clipboard is UTF-8 XML, without the length that comes first on
// Windows. Its formats are AppleScript classes, «class XMSS» and so on, except themes, which are
// the pasteboard type dyn.agk8u.

import { FM_TYPES, indentFromOptions, objectTypeOf } from './fm-objects.js';
import { getClipboardInfo, osTypeOf, readClipboard, writeClipboard } from './darwin-pasteboard.js';
import { formatXml, parseXml } from './xml.js';

const THEME_TYPE = 'dyn.agk8u';

// Text written on macOS has LF line breaks.
const NEW_LINE = '\n';

/**
 * FileMaker's clipboard formats, and the type of objects each one holds, in the order
 * convertFromFMClipboard looks for them: the class code from FM_TYPES, such as "XMSS", or the
 * pasteboard type dyn.agk8u for themes.
 */
export const FM_FORMATS = Object.freeze(FM_TYPES.map(({ code, type }) => Object.freeze({ format: code || THEME_TYPE, type })));

// KEPT FORMATS
// Besides FileMaker's own format and the text, converting keeps only these classes, if they are on
// the clipboard. On Windows, FileMaker adds them for a PNG picture on a layout, as the formats
// Mac-FNAM, PNG and Mac-SIZE; PNGf is the Mac name of PNG. That FileMaker adds them on macOS too
// is a guess, not checked yet, and it may add others, such as TIFF.
const PICTURE_CLASSES = new Map([
	['FNAM', 'kept: FileMaker picture file name'],
	['PNGf', 'kept: picture file'],
	['SIZE', 'kept: FileMaker picture size'],
]);
const TEXT_TYPES = new Set([
	'public.utf8-plain-text', 'public.utf16-plain-text', 'public.utf16-external-plain-text', 'NSStringPboardType',
]);

export function getFMClipboardFormat() {
	return findFMFormat(getClipboardInfo());
}

export async function listClipboardFormats() {
	const info = getClipboardInfo();
	const fmNotes = new Map();
	for (const { format, type } of FM_FORMATS) {
		fmNotes.set(format, fmNotes.has(format) ? `${fmNotes.get(format)} or ${type}` : `kept: FileMaker ${type}`);
	}
	const noteFor = (code) => fmNotes.get(code) || PICTURE_CLASSES.get(code);
	const types = info.types.map((type) => {
		const code = type === THEME_TYPE ? THEME_TYPE : osTypeOf(type);
		const note = (code !== null && noteFor(code))
			|| (TEXT_TYPES.has(type) && 'kept: text')
			|| (type === 'public.png' && PICTURE_CLASSES.get('PNGf'))
			|| (code ? `removed (class ${code})` : 'removed');
		return { id: 'type', name: type, note };
	});
	// AppleScript's names for the same data, which is how converting finds FileMaker's formats.
	const classes = info.classes.map(({ name, code }) => ({
		id: 'class', name, note: (code && noteFor(code)) || 'AppleScript class',
	}));
	return [...types, ...classes];
}

export async function convertFromFMClipboard(options = {}) {
	const indent = indentFromOptions(options);
	const info = getClipboardInfo();
	const entry = findFMFormat(info);
	if (!entry) {
		throw new Error('The clipboard does not contain any FileMaker objects.');
	}
	const name = readName(entry.format);
	const pictures = [...PICTURE_CLASSES.keys()].filter((code) => hasClass(info, code));
	const data = await readClipboard([name, ...pictures]);
	const bytes = data.get(name);
	if (!bytes) {
		throw new Error(`The FileMaker ${entry.type} data on the clipboard could not be read.`);
	}

	let xml = decodeFMData(bytes, entry.type);
	if (indent !== null) {
		const document = parseXml(xml, `The FileMaker ${entry.type} data on the clipboard`);
		xml = formatXml(document, indent, NEW_LINE);
	}

	// Keep FileMaker's data and the pictures as they are, and write the XML as the text.
	await writeClipboard(xml, [[name, bytes], ...keptPictures(pictures, data)]);
	return entry.type;
}

export async function convertToFMClipboard({ xml } = {}) {
	let source;
	let pictures = [];
	if (xml === undefined) {
		source = 'The clipboard text';
		const info = getClipboardInfo();
		const codes = [...PICTURE_CLASSES.keys()].filter((code) => hasClass(info, code));
		const data = await readClipboard(['text', ...codes]);
		xml = data.has('text') ? data.get('text').toString('utf8') : '';
		if (!xml) {
			throw new Error('The clipboard does not contain any text.');
		}
		pictures = keptPictures(codes, data);
	}
	else {
		source = 'The xml value';
		if (!xml) {
			throw new Error('The xml value is empty.');
		}
	}

	const document = parseXml(xml, source);
	const { code, type } = objectTypeOf(document, source);
	const bytes = Buffer.from(formatXml(document), 'utf8');
	await writeClipboard(xml, [[code || 'theme', bytes], ...pictures]);
	return type;
}

function findFMFormat(info) {
	return FM_FORMATS.find(({ format }) => (format === THEME_TYPE ? info.types.includes(THEME_TYPE) : hasClass(info, format))) || null;
}

// Whether the clipboard has a class, by AppleScript's clipboard info or by a pasteboard type.
function hasClass(info, code) {
	return info.classes.some((item) => item.code === code)
		|| info.types.some((type) => osTypeOf(type) === code)
		|| (code === 'PNGf' && info.types.includes('public.png'));
}

// The name darwin-pasteboard.js reads a format by.
function readName(format) {
	return format === THEME_TYPE ? 'theme' : format;
}

function keptPictures(codes, data) {
	return codes.filter((code) => data.has(code)).map((code) => [code, data.get(code)]);
}

function decodeFMData(bytes, type) {
	// FmClipTools removes every ETX character (ASCII 3), which some FileMaker versions add. XML can't
	// contain NUL characters, so any at the end are padding.
	const xml = bytes.toString('utf8').replace(/\x03/g, '').replace(/\0+$/, '');
	if (!xml) {
		throw new Error(`The FileMaker ${type} data on the clipboard is empty.`);
	}
	return xml;
}
