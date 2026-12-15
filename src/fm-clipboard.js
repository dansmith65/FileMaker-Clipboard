// Converts FileMaker objects on the clipboard to and from XML text. The package exports this.
//
// It uses the code for the platform it runs on: win32-fm-clipboard.js on Windows, and
// darwin-fm-clipboard.js on macOS. Both export the functions below, which work the same way on
// each; the comments here say what they do. The conversions are async, and throw an Error with a
// short message a user can read when they can't convert.
//
// Both platforms' files are imported, on every platform: they load their system libraries only
// when first used. Importing only one would need a top-level await, and a module with one can't
// be loaded with require() or bundled as CommonJS.
//
// Converting keeps only text and the formats FileMaker adds. Any other format, such as HTML, is
// removed, since it would no longer match the text. Each platform's file lists what it keeps.

import * as win32 from './win32-fm-clipboard.js';
import * as darwin from './darwin-fm-clipboard.js';

const platform = choosePlatform();

function choosePlatform() {
	switch (process.platform) {
		case 'win32':
			return win32;
		case 'darwin':
			return darwin;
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
 * converting does with each: an array of { id, name, note }. On macOS, id is always "type", and
 * name is the pasteboard type.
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
 * Pastes into the window in front with Ctrl+V (Cmd+V on macOS), whatever is on the clipboard. It
 * first waits up to 3 seconds for Shift, Ctrl, Alt and the Windows key (Shift, Control, Option and
 * Command on macOS) to be let go, so that keys still held down, such as a hotkey's, don't change
 * the shortcut.
 *
 * Throws an Error, without pasting, with one of these as its code:
 * - "FMCLIP_TERMINAL_IN_FRONT": the paste would go into the terminal this process runs in. On
 *   Windows, that is when this process's console window is in front; on macOS, when stdin is a
 *   terminal.
 * - "FMCLIP_PASTE_NOT_ALLOWED", macOS only: the program running this has no Accessibility
 *   permission. macOS asks the user for it.
 * - "FMCLIP_KEY_HELD", Windows only: a key was still held down after 3 seconds. On macOS, it pastes
 *   anyway: the keys it sends say which modifier keys are down.
 */
export async function pasteClipboard() {
	const { checkCanPaste, paste } = await loadPaste();
	checkCanPaste();
	await paste();
}

/**
 * Converts as convertFMClipboard does, then pastes as pasteClipboard does, as fmclip-paste does.
 * Returns what convertFMClipboard returns.
 *
 * It checks that it can paste before converting, so on FMCLIP_TERMINAL_IN_FRONT and
 * FMCLIP_PASTE_NOT_ALLOWED, the clipboard is unchanged. On FMCLIP_KEY_HELD, it is converted, but
 * nothing is pasted. It throws as convertFMClipboard does too.
 */
export async function convertFMClipboardAndPaste(options = {}) {
	const { checkCanPaste, paste } = await loadPaste();
	try {
		checkCanPaste();
	}
	catch (error) {
		throw rephrase(error, 'Did not convert or paste');
	}
	const result = await convertFMClipboard(options);
	try {
		await paste();
	}
	catch (error) {
		throw rephrase(error, 'Converted the clipboard, but didn\'t paste');
	}
	return result;
}

// The paste code for this platform, loaded only when needed: win32-paste.js loads kernel32.dll,
// and darwin-paste.js the Carbon framework.
function loadPaste() {
	return import(process.platform === 'darwin' ? './darwin-paste.js' : './win32-paste.js');
}

// Starts the message of an error from the paste code, "Did not paste: ...", with start instead.
function rephrase(error, start) {
	if (error.code && error.message.startsWith('Did not paste:')) {
		error.message = start + error.message.slice('Did not paste'.length);
	}
	return error;
}

/**
 * Returns the XML of the FileMaker objects on the clipboard, as a string, and leaves the clipboard
 * as it is. The options and the XML are convertFromFMClipboard's: without prettyPrint, the text
 * is exactly the XML that FileMaker put on the clipboard. getFMClipboardFormat says what type of
 * objects it holds. Throws if there are no FileMaker objects.
 */
export function getFMClipboardXML({ prettyPrint = false, indentChar = 'tab', indentation = 1 } = {}) {
	return platform.getFMClipboardXML({ prettyPrint, indentChar, indentation });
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

// Clipboard text helpers. These have nothing to do with FileMaker: they read and write plain text
// on the clipboard, the same way on Windows and macOS.

/**
 * Returns the text on the clipboard, as a string, or an empty string if there is none. The text
 * is returned as it is, line breaks included. On Windows, it ends at the first NUL character.
 */
export function getClipboardText() {
	return platform.getClipboardText();
}

/**
 * Replaces the clipboard with text, a string, and nothing else: anything else on the clipboard,
 * FileMaker objects included, is removed. The text is written as it is: line breaks aren't
 * changed. Throws a TypeError if text isn't a string.
 */
export function setClipboardText(text) {
	if (typeof text !== 'string') {
		return Promise.reject(new TypeError('setClipboardText needs a string.'));
	}
	return platform.setClipboardText(text);
}
