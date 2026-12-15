// Converts FileMaker objects on the Windows clipboard to and from XML text, as Convert-FMClip.ps1 does.
// fm-clipboard.js loads this on Windows: see it for what each function does.
//
// Every conversion is async, because opening the clipboard can need retries. Each one throws an
// Error with a short message a user can read when it can't convert.
//
// Converting keeps only text and the formats FileMaker adds: see KEPT FORMATS below. Any other
// format, such as HTML, is removed, since it would no longer match the text.

import { FM_TYPES, indentFromOptions, objectTypeOf } from './fm-objects.js';
import { formatXml, parseXml } from './xml.js';
import {
	CF_BITMAP, CF_DIB, CF_DIBV5, CF_LOCALE, CF_OEMTEXT, CF_PALETTE, CF_TEXT, CF_UNICODETEXT,
	hasFormat, listFormats, readClipboard, registerFormat, writeClipboard,
} from './win32-clipboard.js';

// Themes have no code in FM_TYPES. FileMaker Pro 19 and 20.3 copy them as the bare format "Mac-",
// and 21.1 and 26.1 as "Mac-XMTH". This reads either, and writes both, "Mac-XMTH" first, so every
// version finds one. Convert-FMClip.ps1 does the same since version 2.2.0.
const THEME_FORMATS = ['Mac-XMTH', 'Mac-'];

/**
 * FileMaker's clipboard formats, and the type of objects each one holds, in the order
 * convertFromFMClipboard looks for them: "Mac-" and the code from FM_TYPES, or for themes,
 * "Mac-XMTH", then "Mac-".
 */
export const FM_FORMATS = Object.freeze(FM_TYPES.flatMap(({ code, type }) => (code
	? [{ format: `Mac-${code}`, type }]
	: THEME_FORMATS.map((format) => ({ format, type })))).map(Object.freeze));

// KEPT FORMATS
// Besides FileMaker's own formats, converting keeps only these, if they are on the clipboard, and
// writes them back in this order, after FileMaker's:
// - CF_UNICODETEXT, the text. Converting to text replaces it with the XML.
// - For a picture on a layout, FileMaker adds the picture's file as it was inserted, here PNG, with
//   three formats that describe it: Mac-FNAM, its file name, scrambled; Mac-SIZE, its width and
//   height; and Mac-LIST, the Mac names of those three formats. They are written back in
//   FileMaker's order.
// - CF_DIB, a picture, and System.String, text for .NET programs. FileMaker adds them for some
//   objects. Programs that use .NET's clipboard, Convert-FMClip.ps1 among them, also add
//   System.String to the text they write.
// Windows makes the other text and picture formats from these, so they aren't kept: Windows makes
// them again.
const PICTURE_FORMATS = new Map([
	['Mac-FNAM', 'kept: FileMaker picture file name'],
	['PNG', 'kept: picture file'],
	['Mac-SIZE', 'kept: FileMaker picture size'],
	['Mac-LIST', 'kept: FileMaker picture formats'],
]);
const DOTNET_TEXT = 'System.String';
const MADE_BY_WINDOWS = new Map([
	[CF_TEXT, 'made by Windows from CF_UNICODETEXT'],
	[CF_OEMTEXT, 'made by Windows from CF_UNICODETEXT'],
	[CF_LOCALE, 'added by Windows with CF_UNICODETEXT'],
	[CF_BITMAP, 'made by Windows from CF_DIB'],
	[CF_DIBV5, 'made by Windows from CF_DIB'],
	[CF_PALETTE, 'made by Windows from CF_DIB'],
]);

// The formats FileMaker adds besides its own, in the order they are written back.
function extraFormatIds() {
	return [...[...PICTURE_FORMATS.keys()].map(registerFormat), CF_DIB, registerFormat(DOTNET_TEXT)];
}

export function getFMClipboardFormat() {
	return FM_FORMATS.find((entry) => hasFormat(registerFormat(entry.format))) || null;
}

export async function listClipboardFormats() {
	const notes = new Map(MADE_BY_WINDOWS);
	notes.set(CF_UNICODETEXT, 'kept: text');
	for (const [format, note] of PICTURE_FORMATS) {
		notes.set(registerFormat(format), note);
	}
	notes.set(CF_DIB, 'kept: picture');
	notes.set(registerFormat(DOTNET_TEXT), 'kept: text for .NET programs');
	for (const { format, type } of FM_FORMATS) {
		const id = registerFormat(format);
		notes.set(id, notes.has(id) ? `${notes.get(id)} or ${type}` : `kept: FileMaker ${type}`);
	}
	return (await listFormats()).map(({ id, name }) => ({ id, name, note: notes.get(id) || 'removed' }));
}

export async function getFMClipboardXML(options = {}) {
	const indent = indentFromOptions(options);
	const fmIds = fmFormatIds();
	const clipboard = await readClipboard([...new Set(fmIds.values())]);
	return fmXml(clipboard, fmIds, indent).xml;
}

export async function convertFromFMClipboard(options = {}) {
	const indent = indentFromOptions(options);

	const fmIds = fmFormatIds();
	const extraIds = extraFormatIds();
	const clipboard = await readClipboard([...new Set(fmIds.values()), ...extraIds]);
	const { type, xml } = fmXml(clipboard, fmIds, indent);

	// Keep FileMaker's formats, the picture and the .NET text as they are, and write the XML as the text.
	const kept = [...clipboard];
	const fmFormats = kept.filter(([id]) => !extraIds.includes(id));
	const extraFormats = kept.filter(([id]) => extraIds.includes(id));
	await writeClipboard([...fmFormats, [CF_UNICODETEXT, encodeText(xml)], ...extraFormats]);
	return type;
}

// Each of FileMaker's formats, by name, with its format id.
function fmFormatIds() {
	return new Map(FM_FORMATS.map((entry) => [entry.format, registerFormat(entry.format)]));
}

// { type, xml } for the first of FileMaker's formats in clipboard, a Map from format id to data, as
// readClipboard returns it. The XML is indented with indent, unless it is null. Throws if
// clipboard has none of FileMaker's formats.
function fmXml(clipboard, fmIds, indent) {
	const entry = FM_FORMATS.find((candidate) => clipboard.has(fmIds.get(candidate.format)));
	if (!entry) {
		throw new Error('The clipboard does not contain any FileMaker objects.');
	}
	let xml = decodeFMData(clipboard.get(fmIds.get(entry.format)), entry.type);
	if (indent !== null) {
		const document = parseXml(xml, `The FileMaker ${entry.type} data on the clipboard`);
		xml = formatXml(document, indent);
	}
	return { type: entry.type, xml };
}

export async function convertToFMClipboard({ xml } = {}) {
	let source;
	let kept;
	if (xml === undefined) {
		source = 'The clipboard text';
		kept = await readClipboard([CF_UNICODETEXT, ...extraFormatIds()]);
		xml = decodeText(kept.get(CF_UNICODETEXT));
		if (!xml) {
			throw new Error('The clipboard does not contain any text.');
		}
	}
	else {
		source = 'The xml value';
		if (!xml) {
			throw new Error('The xml value is empty.');
		}
		kept = new Map([[CF_UNICODETEXT, encodeText(xml)]]);
	}

	const document = parseXml(xml, source);
	const { code, type } = objectTypeOf(document, source);

	// FileMaker's data is a 4-byte little-endian length, then that many bytes of UTF-8 XML.
	const bytes = Buffer.from(formatXml(document), 'utf8');
	const data = Buffer.alloc(4 + bytes.length);
	data.writeUInt32LE(bytes.length, 0);
	bytes.copy(data, 4);

	const formats = code ? [`Mac-${code}`] : THEME_FORMATS;
	await writeClipboard([...formats.map((format) => [registerFormat(format), data]), ...kept]);
	return type;
}

// Plain text, for the helpers that aren't about FileMaker.

export async function getClipboardText() {
	const clipboard = await readClipboard([CF_UNICODETEXT]);
	return decodeText(clipboard.get(CF_UNICODETEXT));
}

// Writes only CF_UNICODETEXT: Windows makes CF_TEXT, CF_OEMTEXT and CF_LOCALE from it.
export async function setClipboardText(text) {
	await writeClipboard([[CF_UNICODETEXT, encodeText(text)]]);
}

function decodeFMData(bytes, type) {
	if (bytes.length < 4) {
		throw new Error(`The FileMaker ${type} data on the clipboard is empty.`);
	}
	// Read only the length given, as FileMaker does. Convert-FMClip.ps1 2.2.0 reads every byte after
	// it instead: README.md lists that as a known difference.
	let length = bytes.readUInt32LE(0);
	if (length === 0 || length > bytes.length - 4) {
		// The length doesn't fit the data, so use everything after it, as version 2.0.0 did.
		length = bytes.length - 4;
	}
	// Windows can round the data's size up. XML can't contain NUL characters, so any at the end are padding.
	return bytes.toString('utf8', 4, 4 + length).replace(/\0+$/, '');
}

// CF_UNICODETEXT is UTF-16LE, ending at the first NUL character.
function decodeText(bytes) {
	if (!bytes) {
		return '';
	}
	const text = bytes.toString('utf16le', 0, bytes.length - (bytes.length % 2));
	const end = text.indexOf('\0');
	return end === -1 ? text : text.slice(0, end);
}

function encodeText(text) {
	return Buffer.from(text + '\0', 'utf16le');
}
