// Reads and writes the macOS clipboard through NSPasteboard, using koffi to call the Objective-C
// runtime in this process, as the Windows code calls user32.
//
// Formats are named by pasteboard type, such as "com.filemaker.data.size", or by a classic Mac
// four-character code, such as "XMSS", which macOS names "CorePasteboardFlavorType 0x584D5353".
// FileMaker's formats are such codes: macOS lists each under that name and a dynamic type, such
// as "dyn.ah62d4rv4gk8zuxnxnq", and either name reads the same data. AppleScript calls them
// classes, «class XMSS».

import koffi from 'koffi';

// The Objective-C runtime's functions. They are loaded on first use, not when this file is
// imported, so that fm-clipboard.js can import this file on Windows too: it imports both
// platforms' files, since a top-level await, to import only one, would keep CommonJS from using
// the package. Every call goes through withPool, which loads them.
let objc_getClass, sel_registerName, objc_autoreleasePoolPush, objc_autoreleasePoolPop;
let sendObject, sendObjectWithObject, sendObjectWithString, sendObjectWithBytes, sendObjectWithIndex,
	sendInteger, sendString, sendBoolWithObjects, sendGetBytes;

function loadLibraries() {
	if (objc_autoreleasePoolPush) {
		return;
	}
	const objc = koffi.load('/usr/lib/libobjc.A.dylib');
	// Loading AppKit registers NSPasteboard with the runtime.
	koffi.load('/System/Library/Frameworks/AppKit.framework/AppKit');

	objc_getClass = objc.func('void *objc_getClass(const char *name)');
	sel_registerName = objc.func('void *sel_registerName(const char *name)');
	objc_autoreleasePoolPop = objc.func('void objc_autoreleasePoolPop(void *pool)');

	// objc_msgSend, declared once for each method signature used: the receiver, the selector, then
	// the method's arguments.
	const send = (result, ...args) => objc.func('objc_msgSend', result, ['void *', 'void *', ...args]);
	sendObject = send('void *');
	sendObjectWithObject = send('void *', 'void *');
	sendObjectWithString = send('void *', 'const char *');
	sendObjectWithBytes = send('void *', 'const uint8_t *', 'uint64_t');
	sendObjectWithIndex = send('void *', 'uint64_t');
	sendInteger = send('uint64_t');
	sendString = send('const char *');
	sendBoolWithObjects = send('bool', 'void *', 'void *');
	sendGetBytes = send('void', 'uint8_t *', 'uint64_t');
	// Last, since loadLibraries checks it: if a line above throws, the next call tries again.
	objc_autoreleasePoolPush = objc.func('void *objc_autoreleasePoolPush(void)');
}

const selectors = new Map();
function sel(name) {
	if (!selectors.has(name)) {
		selectors.set(name, sel_registerName(name));
	}
	return selectors.get(name);
}

const CLASS_CODE = /^[A-Za-z0-9 ]{4}$/;
// NSPasteboardTypeString.
const TEXT_TYPE = 'public.utf8-plain-text';

/**
 * What is on the clipboard, without the data: { types }, the pasteboard types, in order.
 * It is synchronous, so that getFMClipboardFormat can be, as on Windows.
 */
export function getClipboardInfo() {
	return withPool(() => {
		const types = sendObject(generalPasteboard(), sel('types'));
		return { types: types ? stringsOf(types) : [] };
	});
}

/**
 * Reads formats from the clipboard: names are pasteboard types, such as "com.filemaker.data.size",
 * four-character codes, such as "XMSS", or "text", the clipboard's text, as UTF-8. Returns a Map
 * from name to a Buffer, with the names the clipboard has.
 */
export async function readClipboard(names) {
	return withPool(() => {
		const pasteboard = generalPasteboard();
		const result = new Map();
		for (const name of names) {
			if (name === 'text') {
				const text = sendObjectWithObject(pasteboard, sel('stringForType:'), nsString(TEXT_TYPE));
				if (text) {
					result.set(name, Buffer.from(sendString(text, sel('UTF8String')), 'utf8'));
				}
				continue;
			}
			const data = sendObjectWithObject(pasteboard, sel('dataForType:'), nsString(pasteboardType(name)));
			if (data) {
				const bytes = Buffer.alloc(Number(sendInteger(data, sel('length'))));
				sendGetBytes(data, sel('getBytes:length:'), bytes, bytes.length);
				result.set(name, bytes);
			}
		}
		return result;
	});
}

/**
 * Replaces the clipboard with text, a string, and the formats in entries: an array of
 * [name, Buffer], where name is a pasteboard type or a four-character code. They are written in
 * that order, with the text after the first, as UTF-8 text: macOS makes the other text types from
 * it when a program asks.
 */
export async function writeClipboard(text, entries) {
	const types = entries.map(([name]) => pasteboardType(name));
	withPool(() => {
		const pasteboard = generalPasteboard();
		sendInteger(pasteboard, sel('clearContents'));
		const writeText = () => {
			if (!sendBoolWithObjects(pasteboard, sel('setString:forType:'), nsString(text), nsString(TEXT_TYPE))) {
				throw new Error('Could not use the clipboard: macOS did not take the text.');
			}
		};
		if (entries.length === 0) {
			writeText();
		}
		entries.forEach(([name, bytes], index) => {
			const data = sendObjectWithBytes(objc_getClass('NSData'), sel('dataWithBytes:length:'), bytes, bytes.length);
			if (!sendBoolWithObjects(pasteboard, sel('setData:forType:'), data, nsString(types[index]))) {
				throw new Error(`Could not use the clipboard: macOS did not take ${name}.`);
			}
			if (index === 0) {
				writeText();
			}
		});
	});
}

/**
 * The four-character code in a pasteboard type that stands for a classic Mac OSType, or null.
 * macOS names such types "CorePasteboardFlavorType 0x584D5353", or with a dynamic type identifier
 * such as "dyn.ah62d4rv4gk8zuxnykk". That one encodes "?0=6:2=XMTB": key 2 is the OSType.
 */
export function osTypeOf(type) {
	const flavor = /^CorePasteboardFlavorType 0x([0-9A-Fa-f]{8})$/.exec(type);
	if (flavor) {
		return Buffer.from(flavor[1], 'hex').toString('latin1');
	}
	if (!type.startsWith('dyn.a')) {
		return null;
	}
	const match = /(?:^|:)2=([^:]*)/.exec(decodeDynamicType(type));
	return match ? match[1] : null;
}

// Dynamic type identifiers: "dyn.a", then the text, 5 bits per character, most significant first,
// in this alphabet. Leftover bits at the end are dropped.
function decodeDynamicType(type) {
	const alphabet = 'abcdefghkmnpqrstuvwxyz0123456789';
	let bits = 0;
	let value = 0;
	const bytes = [];
	for (const char of type.slice('dyn.a'.length)) {
		const digit = alphabet.indexOf(char);
		if (digit === -1) {
			return '';
		}
		value = ((value << 5) | digit) & 0xfff;
		bits += 5;
		if (bits >= 8) {
			bits -= 8;
			bytes.push((value >> bits) & 0xff);
		}
	}
	return Buffer.from(bytes).toString('latin1');
}

// The pasteboard type for a name: a four-character code as macOS names it, or the type itself.
function pasteboardType(name) {
	if (CLASS_CODE.test(name)) {
		return `CorePasteboardFlavorType 0x${Buffer.from(name, 'latin1').toString('hex').toUpperCase()}`;
	}
	if (!name.includes('.')) {
		throw new Error(`Not a pasteboard type or four-character code: ${name}`);
	}
	return name;
}

function generalPasteboard() {
	return sendObject(objc_getClass('NSPasteboard'), sel('generalPasteboard'));
}

function nsString(value) {
	return sendObjectWithString(objc_getClass('NSString'), sel('stringWithUTF8String:'), value);
}

// The strings in an NSArray of NSString.
function stringsOf(array) {
	const strings = [];
	const count = Number(sendInteger(array, sel('count')));
	for (let i = 0; i < count; i++) {
		strings.push(sendString(sendObjectWithIndex(array, sel('objectAtIndex:'), i), sel('UTF8String')));
	}
	return strings;
}

// Runs action in an autorelease pool, which frees the objects that the methods called return.
function withPool(action) {
	loadLibraries();
	const pool = objc_autoreleasePoolPush();
	try {
		return action();
	}
	finally {
		objc_autoreleasePoolPop(pool);
	}
}
