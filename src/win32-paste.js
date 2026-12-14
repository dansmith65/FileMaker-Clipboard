// Pastes into the window in front by sending Ctrl+V through the Win32 API, using koffi, as
// ConvertAndPaste.vbs in FileMaker-PowerShell-Clipboard does with SendKeys.
//
// fmclip-paste is meant to be run by a hotkey with its window hidden, so that the window the hotkey
// was pressed in stays in front. A console window that comes to the front, as Windows Terminal's
// does, would get the Ctrl+V, and when it closes, Windows doesn't always put the hotkey's window
// back in front.

import { setTimeout as delay } from 'node:timers/promises';
import koffi from 'koffi';

// How long to wait for keys held down to be let go.
const WAIT_MS = 3000;
const POLL_MS = 20;

const GA_ROOTOWNER = 3;
const INPUT_KEYBOARD = 1;
const KEYEVENTF_KEYUP = 0x0002;
const VK_CONTROL = 0x11;
const VK_V = 0x56;
// Shift, Ctrl, Alt and both Windows keys: a hotkey's keys may still be down when converting ends.
const MODIFIER_KEYS = [0x10, 0x11, 0x12, 0x5b, 0x5c];

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');

// The layout from koffi's own SendInput example. The union needs every member, for its size.
const MOUSEINPUT = koffi.struct('MOUSEINPUT', {
	dx: 'int32_t', dy: 'int32_t', mouseData: 'uint32_t', dwFlags: 'uint32_t', time: 'uint32_t', dwExtraInfo: 'uintptr_t',
});
const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
	wVk: 'uint16_t', wScan: 'uint16_t', dwFlags: 'uint32_t', time: 'uint32_t', dwExtraInfo: 'uintptr_t',
});
const HARDWAREINPUT = koffi.struct('HARDWAREINPUT', { uMsg: 'uint32_t', wParamL: 'uint16_t', wParamH: 'uint16_t' });
const INPUT = koffi.struct('INPUT', {
	type: 'uint32_t',
	u: koffi.union({ mi: MOUSEINPUT, ki: KEYBDINPUT, hi: HARDWAREINPUT }),
});

const GetForegroundWindow = user32.func('void * __stdcall GetForegroundWindow()');
const GetAncestor = user32.func('void * __stdcall GetAncestor(void *window, uint32_t flags)');
const GetAsyncKeyState = user32.func('int16_t __stdcall GetAsyncKeyState(int key)');
const SendInput = user32.func('uint32_t __stdcall SendInput(uint32_t count, INPUT *inputs, int size)');
const GetConsoleWindow = kernel32.func('void * __stdcall GetConsoleWindow()');

/**
 * Throws if this process's console window is in front, as when fmclip-paste is typed in a
 * terminal: Ctrl+V would paste into the terminal, where each line of the XML could run as a
 * command. The error's code is FMCLIP_TERMINAL_IN_FRONT.
 */
export function checkCanPaste() {
	const front = GetForegroundWindow();
	const consoleWindow = GetConsoleWindow();
	// In Windows Terminal, the console window is a hidden one, owned by the terminal's window.
	if (front && consoleWindow && front === GetAncestor(consoleWindow, GA_ROOTOWNER)) {
		throw codedError('Did not paste: the window in front is the terminal this program runs in,'
			+ ' and Ctrl+V would paste there. Start the program with its window hidden.', 'FMCLIP_TERMINAL_IN_FRONT');
	}
}

/**
 * Sends Ctrl+V to the window in front, once Shift, Ctrl, Alt and the Windows keys are all up, so
 * that they don't change the shortcut. Throws if one is still down after a few seconds, with the
 * code FMCLIP_KEY_HELD.
 */
export async function paste() {
	for (const deadline = Date.now() + WAIT_MS; MODIFIER_KEYS.some(isKeyDown);) {
		if (Date.now() > deadline) {
			throw codedError('Did not paste: a Shift, Ctrl, Alt or Windows key was'
				+ ' still held down.', 'FMCLIP_KEY_HELD');
		}
		await delay(POLL_MS);
	}
	const events = [key(VK_CONTROL, true), key(VK_V, true), key(VK_V, false), key(VK_CONTROL, false)];
	SendInput(events.length, events, koffi.sizeof(INPUT));
}

function codedError(message, code) {
	return Object.assign(new Error(message), { code });
}

function isKeyDown(key) {
	return GetAsyncKeyState(key) < 0;
}

function key(code, down) {
	return {
		type: INPUT_KEYBOARD,
		u: { ki: { wVk: code, wScan: 0, dwFlags: down ? 0 : KEYEVENTF_KEYUP, time: 0, dwExtraInfo: 0 } },
	};
}
