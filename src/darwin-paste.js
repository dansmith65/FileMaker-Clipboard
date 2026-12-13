// Pastes with Cmd+V on macOS, for fmclip-paste.
// NOT TESTED YET: written on Windows. docs/macos-testing.md lists what to check on a Mac.
//
// Hotkey tools on macOS run commands without a window, so the window the hotkey was pressed in is
// still in front, and this pastes at once. It first waits up to 3 seconds for Shift, Control,
// Option and Command to be let go, as win32-paste.js does, so the hotkey's own keys don't change
// Cmd+V into another shortcut. System Events sends the keys, which needs Accessibility permission
// for the program that runs this, such as the hotkey tool or Terminal: macOS asks the first time.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

// JavaScript for Automation. NSEvent.modifierFlags is the state of the modifier keys now:
// Shift 1 << 17, Control 1 << 18, Option 1 << 19, Command 1 << 20.
const PASTE_SCRIPT = `
ObjC.import('AppKit');
const modifiers = (1 << 17) | (1 << 18) | (1 << 19) | (1 << 20);
for (let waited = 0; waited < 3 && ($.NSEvent.modifierFlags & modifiers) !== 0; waited += 0.02) {
	delay(0.02);
}
Application('System Events').keystroke('v', { using: 'command down' });
`;

export async function pasteAfterExit() {
	try {
		await execFileAsync('osascript', ['-l', 'JavaScript', '-e', PASTE_SCRIPT]);
	}
	catch (error) {
		const detail = (error.stderr || '').trim() || error.message;
		// Error 1002, "osascript is not allowed to send keystrokes": the program that ran this has no
		// Accessibility permission. macOS asks for it once, and that run fails anyway.
		if (/\(1002\)|not allowed to send keystrokes/.test(detail)) {
			throw new Error('Could not paste: macOS does not allow the program that ran fmclip-paste, such as'
				+ ' your hotkey tool or Terminal, to send keystrokes. Switch it on in System Settings > Privacy'
				+ ' & Security > Accessibility, then quit it and open it again.');
		}
		throw new Error(`Could not paste: ${detail}`);
	}
}
