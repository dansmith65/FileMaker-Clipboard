// Pastes into the window in front by sending Ctrl+V through the Win32 API, using koffi, as
// ConvertAndPaste.vbs in FileMaker-PowerShell-Clipboard does with SendKeys.

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import koffi from 'koffi';

// How long to wait for this process's window to close, and for keys held down to be let go.
const WAIT_MS = 3000;
const POLL_MS = 20;
// After the window in front changes, give it a moment to take the keyboard.
const SETTLE_MS = 50;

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

const PASTE_LATER_SCRIPT = fileURLToPath(new URL('./paste-later.js', import.meta.url));

/**
 * Pastes into the window in front, once this process has exited. Call it just before exiting.
 *
 * When a hotkey runs this process, its console window is in front, and Ctrl+V would go to that.
 * So if this process's window is in front, a process of its own, with no window, waits for that
 * window to close, which puts the window the hotkey was pressed in back in front, and then
 * pastes there. If the window doesn't close, as when this runs in a terminal someone typed it
 * into, nothing is pasted. Otherwise, it pastes now.
 */
export async function pasteAfterExit() {
	const front = GetForegroundWindow();
	const consoleWindow = GetConsoleWindow();
	// In Windows Terminal, the console window is a hidden one, owned by the terminal's window.
	if (front && consoleWindow && front === GetAncestor(consoleWindow, GA_ROOTOWNER)) {
		spawn(process.execPath, [PASTE_LATER_SCRIPT, String(front)], {
			detached: true, stdio: 'ignore', windowsHide: true,
		}).unref();
		return;
	}
	await paste();
}

/**
 * Waits until a window other than the one given is in front, then pastes. Gives up, without
 * pasting, if that doesn't happen within a few seconds.
 */
export async function pasteOnceWindowLeaves(window) {
	for (const deadline = Date.now() + WAIT_MS; ;) {
		const front = GetForegroundWindow();
		if (front && front !== window) {
			break;
		}
		if (Date.now() > deadline) {
			return;
		}
		await delay(POLL_MS);
	}
	await delay(SETTLE_MS);
	await paste();
}

// Sends Ctrl+V, once Shift, Ctrl, Alt and the Windows keys are all up, so that they don't change
// the shortcut. Gives up, without pasting, if one is still down after a few seconds.
async function paste() {
	for (const deadline = Date.now() + WAIT_MS; MODIFIER_KEYS.some(isKeyDown);) {
		if (Date.now() > deadline) {
			return;
		}
		await delay(POLL_MS);
	}
	const events = [key(VK_CONTROL, true), key(VK_V, true), key(VK_V, false), key(VK_CONTROL, false)];
	SendInput(events.length, events, koffi.sizeof(INPUT));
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
