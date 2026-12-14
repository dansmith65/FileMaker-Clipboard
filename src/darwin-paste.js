// Pastes with Cmd+V on macOS, for fmclip-paste, by posting key events through Quartz, using koffi,
// as win32-paste.js does with SendInput.
//
// Hotkey tools on macOS run commands without a window, so the window the hotkey was pressed in is
// still in front, and this pastes at once. It first waits up to 3 seconds for Shift, Control,
// Option and Command to be let go, as win32-paste.js does, so the hotkey's own keys don't change
// Cmd+V into another shortcut. Posting key events needs Accessibility permission for the program
// that runs this, such as the hotkey tool: the first time, macOS asks for it, and this fails.
// Shortcuts runs a hotkey's shortcut as a Service of the app in front, so macOS asks for that app,
// once for each app the hotkey is used in.

import { setTimeout as delay } from 'node:timers/promises';
import koffi from 'koffi';

const WAIT_MS = 3000;
const POLL_MS = 20;

const kCGEventSourceStateHIDSystemState = 1;
const kCGHIDEventTap = 0;
const kCGEventFlagMaskCommand = 0x100000;
// Shift, Control, Option and Command. koffi returns the flags, a uint64_t, as a number while they fit.
const MODIFIER_FLAGS = 0x020000 | 0x040000 | 0x080000 | kCGEventFlagMaskCommand;
// Key codes are positions on the keyboard: kVK_Command, and kVK_ANSI_V, where V is on a US keyboard.
const COMMAND_KEY = 55;
const ANSI_V_KEY = 9;
const kUCKeyActionDisplay = 3;
const kUCKeyTranslateNoDeadKeysMask = 1;

const carbon = koffi.load('/System/Library/Frameworks/Carbon.framework/Carbon');
const appServices = koffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices');
const coreFoundation = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');

const CFRelease = coreFoundation.func('void CFRelease(void *object)');
const CFDataGetBytePtr = coreFoundation.func('void *CFDataGetBytePtr(void *data)');
const CFDictionaryCreate = coreFoundation.func('void *CFDictionaryCreate(void *allocator, void **keys, void **values,'
	+ ' long count, void *keyCallBacks, void *valueCallBacks)');
const AXIsProcessTrustedWithOptions = appServices.func('bool AXIsProcessTrustedWithOptions(void *options)');
const CGEventSourceFlagsState = appServices.func('uint64_t CGEventSourceFlagsState(int32_t state)');
const CGEventCreateKeyboardEvent = appServices.func('void *CGEventCreateKeyboardEvent(void *source, uint16_t key, bool down)');
const CGEventSetFlags = appServices.func('void CGEventSetFlags(void *event, uint64_t flags)');
const CGEventPost = appServices.func('void CGEventPost(uint32_t tap, void *event)');
const TISCopyCurrentKeyboardLayoutInputSource = carbon.func('void *TISCopyCurrentKeyboardLayoutInputSource(void)');
const TISGetInputSourceProperty = carbon.func('void *TISGetInputSourceProperty(void *source, void *key)');
const LMGetKbdType = carbon.func('uint8_t LMGetKbdType(void)');
const UCKeyTranslate = carbon.func('int32_t UCKeyTranslate(void *layout, uint16_t key, uint16_t action,'
	+ ' uint32_t modifiers, uint32_t keyboardType, uint32_t options, _Inout_ uint32_t *deadKeyState,'
	+ ' unsigned long maxLength, _Out_ unsigned long *length, _Out_ uint16_t *chars)');

// The value of a constant that a framework exports, such as a CFStringRef.
function constant(library, name) {
	return koffi.decode(library.symbol(name), 'void *');
}

/**
 * Throws if this process can't paste where it should: when it runs in a terminal, as when
 * fmclip-paste is typed in Terminal, since Cmd+V would paste there, and when macOS doesn't allow
 * it to send keystrokes. Hotkey tools run it without a terminal. The error's code is
 * FMCLIP_TERMINAL_IN_FRONT or FMCLIP_PASTE_NOT_ALLOWED.
 */
export function checkCanPaste() {
	if (process.stdin.isTTY) {
		throw codedError('Did not paste: this program runs in a terminal, and Cmd+V would paste'
			+ ' there. Start it without a terminal.', 'FMCLIP_TERMINAL_IN_FRONT');
	}
	if (!isTrusted()) {
		throw codedError('Did not paste: macOS does not allow the program that started this one to send'
			+ ' keystrokes. Switch it on in System Settings > Privacy & Security > Accessibility, then try again.',
		'FMCLIP_PASTE_NOT_ALLOWED');
	}
}

function codedError(message, code) {
	return Object.assign(new Error(message), { code });
}

/**
 * Sends Cmd+V to the window in front, once Shift, Control, Option and Command are up, or after a
 * few seconds if they aren't: the events carry their own modifier flags, so a key still held
 * doesn't change the shortcut.
 */
export async function paste() {
	for (const deadline = Date.now() + WAIT_MS; (Number(CGEventSourceFlagsState(kCGEventSourceStateHIDSystemState)) & MODIFIER_FLAGS) !== 0;) {
		if (Date.now() > deadline) {
			break;
		}
		await delay(POLL_MS);
	}
	// The events say which modifier is down, so a key still held after waiting doesn't change them.
	const v = keyThatTypes('v', ANSI_V_KEY);
	postKey(COMMAND_KEY, true, kCGEventFlagMaskCommand);
	postKey(v, true, kCGEventFlagMaskCommand);
	postKey(v, false, kCGEventFlagMaskCommand);
	postKey(COMMAND_KEY, false, 0);
}

// Whether this process may post key events. If not, macOS asks the person to allow it, without
// waiting for an answer.
function isTrusted() {
	const options = CFDictionaryCreate(null, [constant(appServices, 'kAXTrustedCheckOptionPrompt')],
		[constant(coreFoundation, 'kCFBooleanTrue')], 1, coreFoundation.symbol('kCFTypeDictionaryKeyCallBacks'),
		coreFoundation.symbol('kCFTypeDictionaryValueCallBacks'));
	try {
		return AXIsProcessTrustedWithOptions(options);
	}
	finally {
		CFRelease(options);
	}
}

function postKey(key, down, flags) {
	const event = CGEventCreateKeyboardEvent(null, key, down);
	try {
		CGEventSetFlags(event, flags);
		CGEventPost(kCGHIDEventTap, event);
	}
	finally {
		CFRelease(event);
	}
}

// The key that types a character in the current keyboard layout, as System Events' keystroke
// finds it: in Dvorak, for example, V isn't where it is on a US keyboard. If the layout can't be
// read, or has no such key, usKey, where it is on a US keyboard.
function keyThatTypes(character, usKey) {
	const source = TISCopyCurrentKeyboardLayoutInputSource();
	if (!source) {
		return usKey;
	}
	try {
		const data = TISGetInputSourceProperty(source, constant(carbon, 'kTISPropertyUnicodeKeyLayoutData'));
		if (!data) {
			return usKey;
		}
		const layout = CFDataGetBytePtr(data);
		const keyboardType = LMGetKbdType();
		const types = (key) => {
			const length = [0];
			const chars = new Uint16Array(4);
			const status = UCKeyTranslate(layout, key, kUCKeyActionDisplay, 0, keyboardType,
				kUCKeyTranslateNoDeadKeysMask, [0], chars.length, length, chars);
			return status === 0 && length[0] === 1 && String.fromCharCode(chars[0]) === character;
		};
		if (types(usKey)) {
			return usKey;
		}
		for (let key = 0; key < 128; key++) {
			if (types(key)) {
				return key;
			}
		}
		return usKey;
	}
	finally {
		CFRelease(source);
	}
}
