// Run by pasteAfterExit in win32-paste.js, in a process with no window: pastes once the window
// given, by its handle, is no longer in front.

import { pasteOnceWindowLeaves } from './win32-paste.js';

pasteOnceWindowLeaves(BigInt(process.argv[2]));
