# Notes for Claude Code

Context that the code, README.md and git history don't hold: the user's rules, facts that took work to find, settled decisions, and open items. This file is committed, so sessions on any device read it. The user hasn't reviewed most of the code yet.

**Keep it that way.** Record rules, facts and decisions here, not history. Don't log commits, pushes, test runs or who decided what on which day: git and the commit messages hold that. **Never edit this file after a commit or push just to say it was committed or pushed**. When an open item is done, delete it, or move what's worth keeping into the sections above it, as part of the change itself.

## Background

- A Node.js port of the user's [FileMaker-PowerShell-Clipboard](https://github.com/dansmith65/FileMaker-PowerShell-Clipboard), aiming at the same tool on Windows and macOS. Its local clone is `C:\Users\Daniel\GitHub\FileMaker-PowerShell-Clipboard\repo` (its parent folder is the user's working folder, not a repo).
- That repo is the user's, not this project's. Read from it, and change it only when the user asks.
- **The tests compare against the `Convert-FMClip.ps1` in the configured folder, as it is** (whatever is checked out, uncommitted changes included). Don't pin a commit: the user wants to keep both projects compatible by choice. Last known state: v2.2.0, which matches fmclip for custom function folders and themes.
- Test config: `test/config.local.json` (gitignored; template `test/config.example.json`) has `windows.fileMakerPowerShellClipboard` (set to the clone above) and `mac.fmClipTools`.
- Published to npm as `filemaker-clipboard` by the user. The user runs `npm login` and `npm publish`; the GitHub repo is public.

## Rules

- **No commits or pushes until the user asks.** Work on `main`, the only branch.
- **Node.js floor: 20.12** (`engines`; set for `util.parseEnv`). Support every version the Node.js project supports, and don't drop older ones without a compelling reason. End of life isn't one, and nor is nicer syntax. Check when an API was added before using it.
- **Test on several Node versions with their own executables**, e.g. `& "$env:LOCALAPPDATA\nvm\v22.16.0\node.exe" test/...`. Installed with nvm-windows: 20.19.2, 22.16.0, 24.18.0, 26.15.0 (the current `node`). Never run `nvm use`: it changes the user's global Node. Ask the user to `nvm install` other versions. 20.12 itself is skipped (the user: 20.19 is close enough).
- **Output parity with the configured `Convert-FMClip.ps1` on Windows**: the same text and the same FileMaker bytes. Any intended difference needs the user's OK and goes under "Known differences" in README.md.
- **`test/clipboard-e2e.js` replaces the clipboard and doesn't restore it. Ask the user before every run**, even after an earlier OK.
- **Never call the paste functions (`fmclip-paste`, `convertFMClipboardAndPaste`, `pasteClipboard`) from a Claude Code shell**: they send Ctrl+V into VS Code.
- **In checks, turn the error dialog off with the option or `FMCLIP_ERROR_DIALOG`, never through a settings file**: an invalid file falls back to showing the dialog, and real dialogs popped up on the user's screen once.
- `npm link` and global installs change the user's global npm folder: ask first.
- **Keep the README concise**: it's for people installing the package, and says what they need to use it. Details go in `docs/`: formats in `clipboard-formats.md`, tests in `testing.md`, the Mac in `macos-testing.md`.
- No hotkey-tool instructions in the README, except the macOS Shortcuts notes and how to avoid a double error message.

## Decisions (settled)

- **Kept formats:** text, the formats FileMaker adds, `CF_DIB`, `System.String` (kept as is, never written), and FileMaker's picture formats `Mac-FNAM`, `PNG`, `Mac-SIZE`, `Mac-LIST`. Leave out what Windows synthesizes (CF_TEXT, CF_OEMTEXT, CF_LOCALE, CF_BITMAP, CF_DIBV5, CF_PALETTE). CF_DIBV5 loses nothing: FileMaker's CF_DIB already carries the alpha. Write order: FileMaker's formats, CF_UNICODETEXT, the picture formats in FileMaker's order, CF_DIB, System.String. The list is in `src/fm-clipboard.js` (KEPT FORMATS) and `docs/clipboard-formats.md` ("What converting keeps").
- **Reading FileMaker's data:** read the 4-byte length N and take N bytes; fall back to everything after the prefix when N is 0 or too big; drop trailing NULs. `Convert-FMClip.ps1` takes every byte after the prefix. This is an approved difference: if the e2e test fails only on padded data, adjust the test, not fmclip.
- **No XML declaration** in text or FileMaker data, on both platforms. Text line breaks: CRLF on Windows (parity), LF on macOS.
- **No XMLO**: layouts always go to `Mac-XML2`.
- **XML leniency stays**: no checks for repeated attributes or `<` in attribute values.
- **Groups (folders):** the first non-Group element in document order picks the format (`CustomFunction` → `Mac-XMFN`, otherwise `Mac-XMSC`; folders only → `Mac-XMSC`).
- **Themes on Windows:** read `Mac-XMTH` or `Mac-`, write both (`Mac-XMTH` first). macOS reads `XMTH` or `dyn.agk8u`, writes `XMTH`.
- **Commands:** `fmclip-convert` with `--to-text`, `--to-fm`, `--formats`, `--init-settings` (more than one is an error; none converts whichever way the clipboard needs). Success prints nothing.
- **`fmclip-paste` runs hidden only** (the hotkey tool hides it): it refuses in a terminal, converts, and pastes at once. Why: with a console window, Windows doesn't return the front to the window the hotkey was pressed in.
- **Errors:** both commands show a dialog (`--error-dialog`, `FMCLIP_ERROR_DIALOG`, default true) and append to `errors.log` next to the settings file, with the clipboard's formats. Nothing waits for a key.
- **Settings:** `%APPDATA%\filemaker-clipboard\.env` on Windows, `$XDG_CONFIG_HOME` or `~/.config` + `filemaker-clipboard/.env` elsewhere. Names `FMCLIP_PRETTY_PRINT`, `FMCLIP_INDENT_CHAR`, `FMCLIP_INDENTATION`, `FMCLIP_ERROR_DIALOG`. Precedence: option, environment variable, file, default. An unknown name in the file is an error. Every action reads the settings. The file is created only by `--init-settings` (all commented out; never changes an existing file), not at install.
- **Package:** `"files": ["bin/", "src/"]`; koffi's install script is denied (`allowScripts`), since its binary comes prebuilt. License MIT.
- **Library:** no top-level await, so CommonJS can `require` it; the native libraries load on first use.

## Facts worth keeping (Windows)

- koffi calls user32/kernel32 (`src/win32-clipboard.js`); pointers are BigInt.
- **OpenClipboard needs a window**: with `OpenClipboard(NULL)`, a second process takes over the first one's session instead of waiting. Every operation uses a hidden `STATIC` window and tries 10 times, 100 ms apart, like .NET. The user runs Ditto, which can win races.
- FileMaker's data: a 4-byte little-endian length, then UTF-8 XML. Formats `Mac-XMSS`, `Mac-XMSC`, `Mac-XML2`, `Mac-XMFD`, `Mac-XMTB`, `Mac-XMFN`, `Mac-XMVL`; themes `Mac-` (FileMaker 19, 20.3) or `Mac-XMTH` (21.1, 26.1). `docs/clipboard-formats.md` charts every format and the versions seen: update it when a test shows a format in a new version.
- `src/xml.js` copies .NET's `XmlDocument.LoadXml` and `XmlWriter` byte for byte; its comments say how. sax 1.6.1 doesn't check for a second root, a missing root or a BOM, so `parseXml` does.
- The tests pipe commands into `powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command -`, passing the script's path in `FMCLIP_CONVERT_FMCLIP`. Each piped block needs a blank line after it. `compare-with-powershell.js` dot-sources only `Format-XML` and `Unformat-XML`; `clipboard-e2e.js` runs the script file and drops any inherited `Convert-FMClip.*` variables.
- The e2e test's folder and theme checks don't compare with `Convert-FMClip.ps1` (they were written before 2.2.0).

## macOS

`docs/macos-testing.md` is the one place for the Mac: how the code works there, the test steps and their findings. Keep Mac details there. On a Mac, follow its rules; the Windows-only rules above (nvm-windows executables, parity with `Convert-FMClip.ps1`, `clipboard-e2e.js`) don't apply.

## Open items

- **Not reviewed:**
  - Library paste and XML functions: `convertFMClipboardAndPaste`, `pasteClipboard`, `getFMClipboardXML` (names were my choices), with error codes `FMCLIP_TERMINAL_IN_FRONT`, `FMCLIP_PASTE_NOT_ALLOWED` (macOS), `FMCLIP_KEY_HELD` (Windows). Checked with fake clipboard and paste modules on Node 20.19 to 26. Not tested for real: no AutoHotkey hand test (`test/fmclip-paste-test.ahk`), nothing on a Mac.
  - Library text helpers `getClipboardText` (`''` when there's no text) and `setClipboardText` (replaces the whole clipboard; only `CF_UNICODETEXT` on Windows, no `System.String`; a non-string is a `TypeError`). Not FileMaker-specific, and documented that way. Round trip checked on the real Windows clipboard, Node 20.19 to 26 (line breaks, Unicode, empty text, FileMaker objects removed). Not run on a Mac.
  - No top-level await. Checked: `require` from CommonJS on Node 20.19 to 26. Not checked: an esbuild CommonJS bundle, the e2e test, the Mac.
- Not tested from the npm package: the Mac, and `fmclip-paste`.
