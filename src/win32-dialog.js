// Shows an error in a Windows message box, through the Win32 API, using koffi. The commands use it
// when they run without a console window, as fmclip-paste does, so that an error is seen.

import koffi from 'koffi';

const MB_ICONERROR = 0x10;
const MB_SETFOREGROUND = 0x10000;
const MB_TOPMOST = 0x40000;

const user32 = koffi.load('user32.dll');
const MessageBoxW = user32.func('int __stdcall MessageBoxW(void *window, str16 text, str16 caption, uint32_t type)');

/**
 * Shows message in a message box with an error icon, in front of other windows, titled title, and
 * returns once it is closed.
 */
export async function showError(title, message) {
	if (MessageBoxW(null, message, title, MB_ICONERROR | MB_SETFOREGROUND | MB_TOPMOST) === 0) {
		throw new Error('Could not show the error in a message box.');
	}
}
