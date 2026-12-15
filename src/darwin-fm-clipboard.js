// Converts FileMaker objects on the macOS clipboard to and from XML text, as FmClipTools does.
// fm-clipboard.js loads this on macOS: see it for what each function does.
//
// Written from FmClipTools' fmObjectTranslator.applescript (4.1.6). docs/macos-testing.md says
// what has been tested on a Mac.
//
// FileMaker's data on the macOS clipboard is UTF-8 XML, without the length that comes first on
// Windows. Its formats are four-character codes, XMSS and so on, which AppleScript calls classes,
// «class XMSS».
//
// Themes have no code in FM_TYPES. FileMaker Pro 21.1.1 and 26.1.1 copy them as the code XMTH,
// which is what this writes. FmClipTools reads and writes them as the pasteboard type dyn.agk8u,
// which decodes to an empty code, like the bare "Mac-" format on Windows: this reads that too.

import { FM_TYPES, indentFromOptions, objectTypeOf } from './fm-objects.js';
import { getClipboardInfo, osTypeOf, readClipboard, writeClipboard } from './darwin-pasteboard.js';
import { formatXml, parseXml } from './xml.js';

const THEME_CODE = 'XMTH';
const OLD_THEME_TYPE = 'dyn.agk8u';

// Text written on macOS has LF line breaks.
const NEW_LINE = '\n';

/**
 * FileMaker's clipboard formats, and the type of objects each one holds, in the order
 * convertFromFMClipboard looks for them: the code from FM_TYPES, such as "XMSS", or for themes,
 * the code XMTH, then the pasteboard type dyn.agk8u.
 */
export const FM_FORMATS = Object.freeze(FM_TYPES.flatMap(({ code, type }) => (code
	? [{ format: code, type }]
	: [{ format: THEME_CODE, type }, { format: OLD_THEME_TYPE, type }])).map(Object.freeze));

// KEPT FORMATS
// Besides FileMaker's own format and the text, converting keeps only these, if they are on the
// clipboard, and writes them back in this order, FileMaker's. For a PNG picture on a layout,
// FileMaker adds the picture's file as it was inserted, here public.png (code PNGf), with three
// formats that describe it: FNAM, its file name, scrambled; com.filemaker.data.size, its width and
// height; and com.filemaker.data.list, the codes of those three ("FNAMPNGfSIZE"). It also adds
// public.tiff, the picture, from which macOS makes the other picture types. These are the formats
// Mac-FNAM, PNG, Mac-SIZE, Mac-LIST and CF_DIB on Windows. Names with a dot are pasteboard types;
// the others are four-character codes.
const PICTURE_FORMATS = new Map([
	['FNAM', 'kept: FileMaker picture file name'],
	['public.png', 'kept: picture file'],
	['com.filemaker.data.size', 'kept: FileMaker picture size'],
	['com.filemaker.data.list', 'kept: FileMaker picture formats'],
	['public.tiff', 'kept: picture'],
]);
// Pasteboard types that macOS lists as old names of others.
const OLD_TYPE_NAMES = new Map([
	['Apple PNG pasteboard type', 'public.png'],
	['NeXT TIFF v4.0 pasteboard type', 'public.tiff'],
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
	const noteFor = (code) => fmNotes.get(code) || PICTURE_FORMATS.get(code);
	const typeNote = (type) => PICTURE_FORMATS.get(type) || (TEXT_TYPES.has(type) && 'kept: text');
	return info.types.map((type) => {
		const code = type === OLD_THEME_TYPE ? OLD_THEME_TYPE : osTypeOf(type);
		const oldName = OLD_TYPE_NAMES.get(type);
		const note = (code !== null && noteFor(code))
			|| typeNote(type)
			|| (oldName && typeNote(oldName) && `${typeNote(oldName)}, as ${oldName}`)
			|| (code ? `removed (code ${code})` : 'removed');
		return { id: 'type', name: type, note };
	});
}

export async function getFMClipboardXML(options = {}) {
	const indent = indentFromOptions(options);
	const entry = requireFMFormat(getClipboardInfo());
	const data = await readClipboard([entry.format]);
	return fmXml(entry, data, indent);
}

export async function convertFromFMClipboard(options = {}) {
	const indent = indentFromOptions(options);
	const info = getClipboardInfo();
	const entry = requireFMFormat(info);
	const name = entry.format;
	const pictures = [...PICTURE_FORMATS.keys()].filter((name) => hasFormat(info, name));
	const data = await readClipboard([name, ...pictures]);
	const bytes = data.get(name);
	const xml = fmXml(entry, data, indent);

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
		const codes = [...PICTURE_FORMATS.keys()].filter((name) => hasFormat(info, name));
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
	await writeClipboard(xml, [[code || THEME_CODE, bytes], ...pictures]);
	return type;
}

// Plain text, for the helpers that aren't about FileMaker.

export async function getClipboardText() {
	const data = await readClipboard(['text']);
	return data.has('text') ? data.get('text').toString('utf8') : '';
}

// Writes only public.utf8-plain-text: macOS makes the other text types from it when a program asks.
export async function setClipboardText(text) {
	await writeClipboard(text, []);
}

function findFMFormat(info) {
	return FM_FORMATS.find(({ format }) => hasFormat(info, format)) || null;
}

function requireFMFormat(info) {
	const entry = findFMFormat(info);
	if (!entry) {
		throw new Error('The clipboard does not contain any FileMaker objects.');
	}
	return entry;
}

// The XML in FileMaker's format entry, read into data, a Map from name to Buffer, as readClipboard
// returns it. It is indented with indent, unless it is null.
function fmXml(entry, data, indent) {
	const bytes = data.get(entry.format);
	if (!bytes) {
		throw new Error(`The FileMaker ${entry.type} data on the clipboard could not be read.`);
	}
	const xml = decodeFMData(bytes, entry.type);
	if (indent === null) {
		return xml;
	}
	const document = parseXml(xml, `The FileMaker ${entry.type} data on the clipboard`);
	return formatXml(document, indent, NEW_LINE);
}

// Whether the clipboard has a format: a pasteboard type, which has a dot in its name, or a
// four-character code, under either of the pasteboard types macOS lists it as.
function hasFormat(info, name) {
	if (name.includes('.')) {
		return info.types.includes(name);
	}
	return info.types.some((type) => osTypeOf(type) === name);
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
