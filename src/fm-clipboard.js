// Converts FileMaker objects on the clipboard to and from XML text. The package exports this.
//
// It loads the code for the platform it runs on: win32-fm-clipboard.js on Windows, and
// darwin-fm-clipboard.js on macOS. Both export the functions below, which work the same way on
// each; the comments here say what they do. The conversions are async, and throw an Error with a
// short message a user can read when they can't convert.
//
// Converting keeps only text and the formats FileMaker adds. Any other format, such as HTML, is
// removed, since it would no longer match the text. Each platform's file lists what it keeps.

const platform = await loadPlatform();

async function loadPlatform() {
	switch (process.platform) {
		case 'win32':
			return import('./win32-fm-clipboard.js');
		case 'darwin':
			return import('./darwin-fm-clipboard.js');
		default:
			throw new Error(`filemaker-clipboard works on Windows and macOS, not on ${process.platform}.`);
	}
}

/**
 * FileMaker's clipboard formats on this platform, and the type of objects each one holds, in the
 * order convertFromFMClipboard looks for them: an array of { format, type }.
 */
export const FM_FORMATS = platform.FM_FORMATS;

/**
 * Returns the first FileMaker format on the clipboard, as an entry of FM_FORMATS, or null.
 */
export function getFMClipboardFormat() {
	return platform.getFMClipboardFormat();
}

/**
 * Lists the formats on the clipboard, in the order the system gives them, with a note on what
 * converting does with each: an array of { id, name, note }. On macOS, id is "type" for a
 * pasteboard type, which name is, and "class" for an AppleScript class, which name is as
 * AppleScript writes it, such as "«class XMSS»". The classes come after the types.
 */
export function listClipboardFormats() {
	return platform.listClipboardFormats();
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
 * objects, and any picture or other format FileMaker added, stay, so the clipboard still pastes
 * into FileMaker.
 *
 * Without prettyPrint, the text is exactly the XML that FileMaker put on the clipboard. With it,
 * the XML is indented with indentation copies of indentChar: tab, space, cr or lf. Line breaks
 * are CRLF on Windows, and LF on macOS.
 *
 * Returns the type of objects, such as "Step". Throws if there are no FileMaker objects.
 */
export function convertFromFMClipboard({ prettyPrint = false, indentChar = 'tab', indentation = 1 } = {}) {
	return platform.convertFromFMClipboard({ prettyPrint, indentChar, indentation });
}

/**
 * Converts FileMaker XML (an fmxmlsnippet) to FileMaker objects on the clipboard, ready to paste
 * into FileMaker. The type of objects comes from the first element inside fmxmlsnippet. The XML
 * is minified first, so indented XML works too.
 *
 * Without xml, it converts the clipboard text: the text, and any picture or other format
 * FileMaker added, stay, and any FileMaker objects already on the clipboard are replaced. With
 * xml, the clipboard is replaced with the FileMaker objects and the XML as text.
 *
 * Returns the type of objects, such as "Step". Throws if there is no XML, or if it isn't FileMaker
 * XML of a supported type.
 */
export function convertToFMClipboard({ xml } = {}) {
	return platform.convertToFMClipboard({ xml });
}
