// Reads and writes the Windows clipboard through the Win32 API, using koffi.
//
// Only formats whose data is a block of memory (an HGLOBAL) can be read or written here. That
// covers every format fm-clipboard.js keeps. Formats such as CF_BITMAP hold other kinds of
// handles: never pass them to readClipboard.

import koffi from 'koffi';
import { setTimeout as delay } from 'node:timers/promises';

export const CF_TEXT = 1;
export const CF_BITMAP = 2;
export const CF_OEMTEXT = 7;
export const CF_DIB = 8;
export const CF_PALETTE = 9;
export const CF_UNICODETEXT = 13;
export const CF_LOCALE = 16;
export const CF_DIBV5 = 17;

// Names of the formats Windows defines, for listing. Formats from 0xC000 up have registered names.
const STANDARD_FORMAT_NAMES = new Map([
	[1, 'CF_TEXT'], [2, 'CF_BITMAP'], [3, 'CF_METAFILEPICT'], [4, 'CF_SYLK'], [5, 'CF_DIF'],
	[6, 'CF_TIFF'], [7, 'CF_OEMTEXT'], [8, 'CF_DIB'], [9, 'CF_PALETTE'], [10, 'CF_PENDATA'],
	[11, 'CF_RIFF'], [12, 'CF_WAVE'], [13, 'CF_UNICODETEXT'], [14, 'CF_ENHMETAFILE'],
	[15, 'CF_HDROP'], [16, 'CF_LOCALE'], [17, 'CF_DIBV5'], [0x80, 'CF_OWNERDISPLAY'],
	[0x81, 'CF_DSPTEXT'], [0x82, 'CF_DSPBITMAP'], [0x83, 'CF_DSPMETAFILEPICT'],
	[0x8e, 'CF_DSPENHMETAFILE'],
]);

const GMEM_MOVEABLE = 0x0002;

// Another program, such as a clipboard manager, can have the clipboard open for a moment.
// Try this many times, this far apart, as .NET's Clipboard class does.
const OPEN_ATTEMPTS = 10;
const OPEN_RETRY_MS = 100;

const READ_ERROR = 'Could not open the clipboard. Another program may be using it: try again.';
const WRITE_ERROR = 'Could not write to the clipboard. Another program may be using it: try again.';

// The Win32 functions. They are loaded on first use, not when this file is imported, so that
// fm-clipboard.js can import this file on macOS too: it imports both platforms' files, since a
// top-level await, to import only one, would keep CommonJS from using the package.
let OpenClipboard, CloseClipboard, EmptyClipboard, EnumClipboardFormats, IsClipboardFormatAvailable,
	GetClipboardFormatNameW, RegisterClipboardFormatW, GetClipboardData, SetClipboardData,
	CreateWindowExW, DestroyWindow, GlobalAlloc, GlobalFree, GlobalLock, GlobalUnlock, GlobalSize,
	RtlMoveMemory;

function loadLibraries() {
	if (OpenClipboard) {
		return;
	}
	const user32 = koffi.load('user32.dll');
	const kernel32 = koffi.load('kernel32.dll');

	// BOOL is a 32-bit int. On 64-bit Windows, __stdcall is ignored.
	CloseClipboard = user32.func('int __stdcall CloseClipboard()');
	EmptyClipboard = user32.func('int __stdcall EmptyClipboard()');
	EnumClipboardFormats = user32.func('uint32_t __stdcall EnumClipboardFormats(uint32_t format)');
	IsClipboardFormatAvailable = user32.func('int __stdcall IsClipboardFormatAvailable(uint32_t format)');
	GetClipboardFormatNameW = user32.func('int __stdcall GetClipboardFormatNameW(uint32_t format, void *name, int maxCount)');
	RegisterClipboardFormatW = user32.func('uint32_t __stdcall RegisterClipboardFormatW(str16 name)');
	GetClipboardData = user32.func('void * __stdcall GetClipboardData(uint32_t format)');
	SetClipboardData = user32.func('void * __stdcall SetClipboardData(uint32_t format, void *memory)');
	CreateWindowExW = user32.func('void * __stdcall CreateWindowExW(uint32_t exStyle, str16 className, str16 windowName, uint32_t style, int x, int y, int width, int height, void *parent, void *menu, void *instance, void *param)');
	DestroyWindow = user32.func('int __stdcall DestroyWindow(void *window)');

	GlobalAlloc = kernel32.func('void * __stdcall GlobalAlloc(uint32_t flags, size_t bytes)');
	GlobalFree = kernel32.func('void * __stdcall GlobalFree(void *memory)');
	GlobalLock = kernel32.func('void * __stdcall GlobalLock(void *memory)');
	GlobalUnlock = kernel32.func('int __stdcall GlobalUnlock(void *memory)');
	GlobalSize = kernel32.func('size_t __stdcall GlobalSize(void *memory)');
	RtlMoveMemory = kernel32.func('void __stdcall RtlMoveMemory(void *destination, void *source, size_t length)');
	// Last, since loadLibraries checks it: if a line above throws, the next call tries again.
	OpenClipboard = user32.func('int __stdcall OpenClipboard(void *owner)');
}

/**
 * Returns the id of a registered clipboard format, such as "Mac-XMSS", registering it if needed.
 */
export function registerFormat(name) {
	loadLibraries();
	const id = RegisterClipboardFormatW(name);
	if (!id) {
		throw new Error(`Could not register the clipboard format ${name}.`);
	}
	return id;
}

/**
 * Returns true if the clipboard has the format, or Windows can convert another format to it.
 */
export function hasFormat(id) {
	loadLibraries();
	return IsClipboardFormatAvailable(id) !== 0;
}

/**
 * Reads the formats that are on the clipboard, out of the ids given.
 * Returns a Map from format id to a Buffer with a copy of its data.
 */
export function readClipboard(ids) {
	return useClipboard(READ_ERROR, () => {
		const data = new Map();
		for (const id of ids) {
			const bytes = readFormat(id);
			if (bytes) {
				data.set(id, bytes);
			}
		}
		return data;
	});
}

/**
 * Replaces the clipboard with the formats given, in order: an array of [format id, Buffer].
 * The data stays on the clipboard after this process exits.
 */
export function writeClipboard(entries) {
	return useClipboard(WRITE_ERROR, () => {
		if (!EmptyClipboard()) {
			throw new Error(WRITE_ERROR);
		}
		for (const [id, bytes] of entries) {
			writeFormat(id, bytes);
		}
	});
}

/**
 * Lists the formats on the clipboard, in the order Windows gives them: an array of { id, name }.
 * Windows also lists the formats it can convert to, such as CF_TEXT when there is CF_UNICODETEXT.
 */
export function listFormats() {
	return useClipboard(READ_ERROR, () => {
		const formats = [];
		for (let id = EnumClipboardFormats(0); id !== 0; id = EnumClipboardFormats(id)) {
			formats.push({ id, name: formatName(id) });
		}
		return formats;
	});
}

// Opens the clipboard, retrying while another program has it open, then runs action, which must
// not wait for anything, and closes it.
// The clipboard is opened with a hidden window of this process's own: Windows doesn't stop two
// programs that open it without a window from opening it at the same time, and SetClipboardData
// needs a window to own the clipboard. Data written stays on the clipboard after the window goes.
async function useClipboard(errorMessage, action) {
	loadLibraries();
	const window = CreateWindowExW(0, 'STATIC', null, 0, 0, 0, 0, 0, null, null, null, null);
	if (!window) {
		throw new Error(errorMessage);
	}
	try {
		for (let attempt = 1; !OpenClipboard(window); attempt++) {
			if (attempt === OPEN_ATTEMPTS) {
				throw new Error(errorMessage);
			}
			await delay(OPEN_RETRY_MS);
		}
		try {
			return action();
		}
		finally {
			CloseClipboard();
		}
	}
	finally {
		DestroyWindow(window);
	}
}

// Call only while the clipboard is open.
function readFormat(id) {
	const memory = GetClipboardData(id);
	if (!memory) {
		return null;
	}
	const pointer = GlobalLock(memory);
	if (!pointer) {
		return null;
	}
	try {
		// The size can be larger than the data that was put there: Windows can round it up.
		const bytes = Buffer.alloc(Number(GlobalSize(memory)));
		RtlMoveMemory(bytes, pointer, bytes.length);
		return bytes;
	}
	finally {
		GlobalUnlock(memory);
	}
}

// Call only while the clipboard is open, after EmptyClipboard.
function writeFormat(id, bytes) {
	const memory = GlobalAlloc(GMEM_MOVEABLE, bytes.length);
	if (!memory) {
		throw new Error(WRITE_ERROR);
	}
	const pointer = GlobalLock(memory);
	if (!pointer) {
		GlobalFree(memory);
		throw new Error(WRITE_ERROR);
	}
	RtlMoveMemory(pointer, bytes, bytes.length);
	GlobalUnlock(memory);
	// Once SetClipboardData succeeds, Windows owns the memory.
	if (!SetClipboardData(id, memory)) {
		GlobalFree(memory);
		throw new Error(WRITE_ERROR);
	}
}

function formatName(id) {
	if (STANDARD_FORMAT_NAMES.has(id)) {
		return STANDARD_FORMAT_NAMES.get(id);
	}
	const buffer = Buffer.alloc(512);
	const length = GetClipboardFormatNameW(id, buffer, buffer.length / 2);
	return length > 0 ? buffer.toString('utf16le', 0, length * 2) : `(format ${id})`;
}
