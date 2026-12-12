// Converts FileMaker objects on the Windows clipboard to and from XML text, as Convert-FMClip.ps1 does.
//
// Every function is async, because opening the clipboard can need retries. Each one throws an
// Error with a short message a user can read when it can't convert.
//
// Converting keeps only text and the formats FileMaker adds: see KEPT FORMATS below. Any other
// format, such as HTML, is removed, since it would no longer match the text.

import { formatXml, parseXml } from './xml.js';
import {
	CF_BITMAP, CF_DIB, CF_DIBV5, CF_LOCALE, CF_OEMTEXT, CF_PALETTE, CF_TEXT, CF_UNICODETEXT,
	hasFormat, listFormats, readClipboard, registerFormat, writeClipboard,
} from './win32-clipboard.js';

/**
 * FileMaker's clipboard formats, and the type of objects each one holds, in the order
 * convertFromFMClipboard looks for them. Themes use the bare format name "Mac-". A folder (Group)
 * is pasted in the script format, or in the custom function format if it holds custom functions:
 * see groupFormat. Group comes last, so those formats are reported as Script and CustomFunction.
 */
export const FM_FORMATS = Object.freeze([
	{ format: 'Mac-XMTB', type: 'BaseTable' },
	{ format: 'Mac-XMFN', type: 'CustomFunction' },
	{ format: 'Mac-XMFD', type: 'Field' },
	{ format: 'Mac-XML2', type: 'Layout' },
	{ format: 'Mac-XMSS', type: 'Step' },
	{ format: 'Mac-XMSC', type: 'Script' },
	{ format: 'Mac-', type: 'Theme' },
	{ format: 'Mac-XMVL', type: 'ValueList' },
	{ format: 'Mac-XMSC', type: 'Group' },
	{ format: 'Mac-XMFN', type: 'Group' },
].map(Object.freeze));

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

const INDENT_CHARS = { tab: '\t', space: ' ', cr: '\r', lf: '\n' };

/**
 * Returns the first FileMaker format on the clipboard, as an entry of FM_FORMATS, or null.
 */
export function getFMClipboardFormat() {
	return FM_FORMATS.find((entry) => hasFormat(registerFormat(entry.format))) || null;
}

/**
 * Lists the formats on the clipboard, in the order Windows gives them, with a note on what
 * converting does with each: an array of { id, name, note }.
 */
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

/**
 * Converts whichever way the clipboard needs, as fmclip-convert does without an option: FileMaker
 * objects to XML text if the clipboard has any, with convertFromFMClipboard, and otherwise the
 * clipboard text to FileMaker objects, with convertToFMClipboard. The options are
 * convertFromFMClipboard's, and only apply when converting to text.
 *
 * Returns { direction, type }: direction is "to-text" or "to-fm", and type is the type of
 * objects, such as "Step". Throws as the conversion it chose does.
 */
export async function convertFMClipboard(options = {}) {
	if (getFMClipboardFormat()) {
		return { direction: 'to-text', type: await convertFromFMClipboard(options) };
	}
	return { direction: 'to-fm', type: await convertToFMClipboard() };
}

/**
 * Adds the XML of the FileMaker objects on the clipboard to the clipboard as text. The FileMaker
 * objects, and any picture or .NET text FileMaker added, stay, so the clipboard still pastes
 * into FileMaker.
 *
 * Without prettyPrint, the text is exactly the XML that FileMaker put on the clipboard. With it,
 * the XML is indented with indentation copies of indentChar: tab, space, cr or lf.
 *
 * Returns the type of objects, such as "Step". Throws if there are no FileMaker objects.
 */
export async function convertFromFMClipboard({ prettyPrint = false, indentChar = 'tab', indentation = 1 } = {}) {
	if (!Object.hasOwn(INDENT_CHARS, indentChar)) {
		throw new Error('indentChar must be tab, space, cr or lf.');
	}
	if (!Number.isInteger(indentation) || indentation < 0) {
		throw new Error('indentation must be a whole number, 0 or more.');
	}

	const fmIds = new Map(FM_FORMATS.map((entry) => [entry.format, registerFormat(entry.format)]));
	const extraIds = extraFormatIds();
	const clipboard = await readClipboard([...new Set(fmIds.values()), ...extraIds]);
	const entry = FM_FORMATS.find((candidate) => clipboard.has(fmIds.get(candidate.format)));
	if (!entry) {
		throw new Error('The clipboard does not contain any FileMaker objects.');
	}

	let xml = decodeFMData(clipboard.get(fmIds.get(entry.format)), entry.type);
	if (prettyPrint) {
		const document = parseXml(xml, `The FileMaker ${entry.type} data on the clipboard`);
		xml = formatXml(document, INDENT_CHARS[indentChar].repeat(indentation));
	}

	// Keep FileMaker's formats, the picture and the .NET text as they are, and write the XML as the text.
	const kept = [...clipboard];
	const fmFormats = kept.filter(([id]) => !extraIds.includes(id));
	const extraFormats = kept.filter(([id]) => extraIds.includes(id));
	await writeClipboard([...fmFormats, [CF_UNICODETEXT, encodeText(xml)], ...extraFormats]);
	return entry.type;
}

/**
 * Converts FileMaker XML (an fmxmlsnippet) to FileMaker objects on the clipboard, ready to paste
 * into FileMaker. The type of objects comes from the first element inside fmxmlsnippet. The XML
 * is minified first, so indented XML works too.
 *
 * Without xml, it converts the clipboard text: the text, and any picture or .NET text, stay, and
 * any FileMaker objects already on the clipboard are replaced. With xml, the clipboard is
 * replaced with the FileMaker objects and the XML as text.
 *
 * Returns the type of objects, such as "Step". Throws if there is no XML, or if it isn't FileMaker
 * XML of a supported type.
 */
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
	const type = firstObjectType(document);
	if (!type) {
		throw new Error(`${source} is not FileMaker XML: there are no objects inside an fmxmlsnippet element.`);
	}
	const format = type === 'Group' ? groupFormat(document) : undefined;
	const entry = FM_FORMATS.find((candidate) => candidate.type === type && (!format || candidate.format === format));
	if (!entry) {
		throw new Error(`FileMaker objects of type ${type} are not supported.`);
	}

	// FileMaker's data is a 4-byte little-endian length, then that many bytes of UTF-8 XML.
	const bytes = Buffer.from(formatXml(document), 'utf8');
	const data = Buffer.alloc(4 + bytes.length);
	data.writeUInt32LE(bytes.length, 0);
	bytes.copy(data, 4);

	await writeClipboard([[registerFormat(entry.format), data], ...kept]);
	return entry.type;
}

function decodeFMData(bytes, type) {
	if (bytes.length < 4) {
		throw new Error(`The FileMaker ${type} data on the clipboard is empty.`);
	}
	// Read only the length given, as FileMaker does. Convert-FMClip.ps1 2.1.2 reads every byte after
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

// The local name of the first element inside the root element, if the root is FileMaker's
// <fmxmlsnippet type="FMObjectList"> or <fmxmlsnippet type="LayoutObjectList">, without a namespace.
function firstObjectType(document) {
	const root = document.children.find((node) => node.kind === 'element');
	const attribute = (name) => (root.attributes.find(([key]) => key === name) || [])[1];
	if (root.name !== 'fmxmlsnippet' || attribute('xmlns')
		|| !['FMObjectList', 'LayoutObjectList'].includes(attribute('type'))) {
		return null;
	}
	const first = root.children.find((node) => node.kind === 'element');
	return first ? localName(first) : null;
}

// The format for XML whose first object is a folder (Group). Folders hold scripts or custom
// functions, which FileMaker pastes in different formats. As in FmClipTools 4.1.6, the first object
// that isn't a folder decides: custom functions go in the custom function format, and anything
// else in the script format. FmClipTools looks only at the first element at each level, and refuses
// a folder with nothing but folders in it. This looks at every object, in order, going into each
// folder, and uses the script format if there are only folders, as Convert-FMClip.ps1 does.
function groupFormat(document) {
	const root = document.children.find((node) => node.kind === 'element');
	const firstNonGroup = (nodes) => {
		for (const node of nodes) {
			if (node.kind !== 'element') {
				continue;
			}
			if (localName(node) !== 'Group') {
				return node;
			}
			const found = firstNonGroup(node.children);
			if (found) {
				return found;
			}
		}
		return null;
	};
	const first = firstNonGroup(root.children);
	return first && localName(first) === 'CustomFunction' ? 'Mac-XMFN' : 'Mac-XMSC';
}

function localName(element) {
	return element.name.slice(element.name.indexOf(':') + 1);
}
