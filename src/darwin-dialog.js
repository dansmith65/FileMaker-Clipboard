// Shows an error in a macOS alert, through AppleScript's display alert, run by osascript. The
// commands use it because hotkey tools on macOS run them without a window, so that an error is seen.
// Not tested on a Mac yet: docs/macos-testing.md says what to check.

import { execFile } from 'node:child_process';

// The title and message are passed as arguments, so that nothing in them needs escaping. activate
// brings the alert to the front, since osascript is not the app in front.
const SCRIPT = [
	'on run argv',
	'activate',
	'display alert (item 1 of argv) message (item 2 of argv) as critical',
	'end run',
];

/**
 * Shows message in an alert titled title, in front of other windows, and returns once it is closed.
 */
export async function showError(title, message) {
	await new Promise((resolve, reject) => {
		execFile('osascript', [...SCRIPT.flatMap((line) => ['-e', line]), title, message],
			(error) => (error ? reject(error) : resolve()));
	});
}
