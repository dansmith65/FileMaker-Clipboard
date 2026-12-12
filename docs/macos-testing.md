# Testing on macOS

The macOS code was written on Windows on 2026-12-11, from [FmClipTools](https://github.com/DanShockley/FmClipTools)' `Scripts/fmObjectTranslator.applescript` (version 4.1.6), and **has never run on a Mac**. Its JavaScript logic was checked on Windows against a fake pasteboard; `osascript` has never run it. This file says how it works and what to check. Record what you find in the "Findings" section at the end, and remove this file once macOS works.

## Rules for whoever does the testing

These apply to a person or to Claude Code. To start in Claude Code, check out the `dev` branch, open the repo folder, and say: "Read docs/macos-testing.md and follow it."

- Go through the steps below in order, together with the person at the Mac. That person does the FileMaker side. Before each command, say exactly what to copy in FileMaker, and wait until they say it's ready.
- Before running anything that replaces the clipboard, say so, so the person can save what's on it first.
- Ask one question at a time.
- When something fails, fix it. Record what you find in "Findings" as you go.
- Don't change the Windows files (`src/win32-*.js`). If a shared file needs a change (`src/fm-objects.js`, `src/xml.js` or `src/fm-clipboard.js`), say so first: the Windows tests will need to run again. `test/clipboard-e2e.js` and `test/compare-with-powershell.js` only run on Windows.
- Node.js 20.12 is the oldest supported version. Don't use a newer API, or raise that version, without asking.
- Don't change the FmClipTools clone (step 7). Only read it.
- Work on the `dev` branch. Don't commit or push until asked.

## How it works

- `src/fm-clipboard.js`, which the package exports, loads `src/win32-fm-clipboard.js` or `src/darwin-fm-clipboard.js` depending on `process.platform`. Both export the same functions. `src/fm-objects.js` holds what both share: the object types and their four-character codes (`FM_TYPES`), how XML tells which type it holds (`objectTypeOf`), and the indent options.
- `src/darwin-pasteboard.js` runs `src/darwin-pasteboard.applescript` with `osascript`, using the commands `info`, `read` and `write`. Data goes between them through files in a temporary folder, so bytes arrive unchanged. The script is ASCII only: it builds the `«` and `»` around class codes with `character id 171` and `187`, so the encoding `osascript` reads it in doesn't matter.
- **FileMaker's formats**, as FmClipTools handles them:
  - They are read with `the clipboard as «class XMSS»` (and the other codes), and the data is written to a file unchanged.
  - They are written with `set the clipboard to {string:text, «class XMSS»:data}`. A record whose label is a class code can only be written in source code, so the script builds a small handler and runs it with `run script … with parameters`.
  - So the pasteboard type names behind the classes never need to be known.
- **Themes** use the pasteboard type `dyn.agk8u` through NSPasteboard, as in FmClipTools. One difference: when converting, the text is written next to the theme. FmClipTools writes only the theme.
- **Finding FileMaker objects** (`getClipboardInfo`, synchronous so that `getFMClipboardFormat` is synchronous, as on Windows) uses two sources:
  - AppleScript's `clipboard info`, the classes.
  - The pasteboard types, decoded by `osTypeOf`: either `CorePasteboardFlavorType 0x584D5353` or a dynamic identifier, `dyn.a…`. A dynamic identifier is text encoded 5 bits per character, most significant bit first, in the alphabet `abcdefghkmnpqrstuvwxyz0123456789`. For example, `dyn.ah62d4rv4gk8zuxnykk` decodes to `?0=6:2=XMTB`, where key 2 is the code. That example came from memory, not from a Mac, so check it. `dyn.agk8u` decodes to `2=`, an empty code, which matches the bare `Mac-` format FileMaker uses for themes on Windows.
- **Reading FileMaker's data**: it is UTF-8 XML with no length prefix, unlike on Windows. Every ETX character (ASCII 3) is removed, as FmClipTools does, and any NULs at the end.
- **Text**: indented text has LF line breaks; on Windows it has CRLF. Without `--pretty-print`, the text is FileMaker's XML unchanged.
- **Writing FileMaker's data**: the XML is minified and written without a length prefix and without an XML declaration, as on Windows.
- **What converting keeps**: FileMaker's class, the text, and the classes `FNAM`, `PNGf` (PNG; also found as `public.png`) and `SIZE`. Those are the Mac names of the formats FileMaker adds on Windows for a PNG picture on a layout. Whether it adds them on macOS too is a guess. They're listed in `PICTURE_CLASSES` in `src/darwin-fm-clipboard.js`.
- **`--formats`** lists the pasteboard types first (the id column says `type`), then AppleScript's classes (`class`).
- **`fmclip-paste`**: `bin/fmclip-paste.js` loads the paste module for the platform after converting. `src/darwin-paste.js` runs JavaScript for Automation with `osascript`. It waits up to 3 seconds for Shift, Control, Option and Command to be released (`NSEvent.modifierFlags`), then sends Cmd+V through System Events.
- **Installing**: `package.json` lists `darwin` in `os`. koffi, used only on Windows, installs on macOS from its prebuilt package, but is never loaded there.

## Steps

On a Mac with FileMaker, do these in order. Fix what fails, and write down what you find.

1. Run `npm install`. koffi's prebuilt macOS package should install without running its install script. Then run `node bin/fmclip-convert.js --help`: it should show the settings file `~/.config/filemaker-clipboard/.env`.
2. Copy some plain text and run `node bin/fmclip-convert.js --formats`. This checks that `osascript` can run the script at all: the `use framework` lines, `clipboard info`, and turning a class into text. If `osascript` reports an encoding or syntax error, fix that first.
3. Copy script steps in FileMaker and run `--formats`. Write down:
   - which pasteboard types FileMaker uses,
   - whether `osTypeOf` decodes them (the note then says `kept: FileMaker Step`),
   - and AppleScript's class names.

   Then do the same for:
   - a layout object with a picture: use Insert > Picture with `test/transparency-test.png`, which is 120×120 pixels with a transparent background, an opaque red disc and a half-transparent blue square,
   - a custom function folder,
   - a theme,
   - a table.
4. Copy script steps and run `--to-text`. The text should be indented with tabs, with LF line breaks and no XML declaration. Pasting into FileMaker should still paste the steps, and `--formats` should still show FileMaker's class. Then run `--to-text --pretty-print false`: the text should be FileMaker's XML unchanged. Check whether FileMaker's Mac XML has an XML declaration, CR line breaks, ETX characters or a byte order mark: `parseXml` rejects a byte order mark.
5. Run `--to-fm` with indented text, then paste into FileMaker, for each of these:
   - script steps,
   - a script,
   - a layout object,
   - a custom function,
   - a custom function folder (should be written as `XMFN`),
   - a script folder (`XMSC`),
   - a field,
   - a table,
   - a value list,
   - a theme.

   This also checks that FileMaker accepts data with no XML declaration.
6. **Pictures:** copy the picture from step 3, run `--to-text`, then paste into FileMaker, and into Preview with File > New from Clipboard. The picture and its transparency should survive. Then use what step 3 found to set the formats macOS keeps: update `PICTURE_CLASSES` and the README.
7. **Compare with FmClipTools:** put a clone in `mac.fmClipTools` in `test/config.local.json`. On the same clips, compare its "fmClip - Clipboard FM Objects to XML" and "fmClip - Clipboard XML to FM Objects" scripts with `fmclip-convert`: the text, and FileMaker's data (read it with `osascript src/darwin-pasteboard.applescript read <folder> XMSS`). Then add a reader for the clone to `test/reference.js`, as `findConvertFMClip()` does for Windows. Consider saving expected output from the Windows tests as files that both platforms test against.
8. **Paste:** run `node bin/fmclip-paste.js` from a hotkey tool. macOS should ask once for Accessibility permission, and the paste should land in FileMaker. Holding the hotkey's modifier keys shouldn't change the shortcut. Run it once from Terminal too: it should paste into Terminal.
9. Repeat on the oldest supported Node.js version (20.12 or a later 20.x) and the newest, as on Windows.
10. **Consider replacing `osascript` with koffi**, once step 3 has shown the real pasteboard type names. `osascript` was picked for the first version because it does what FmClipTools does, so it works without knowing those names. But it has costs:
    - Each conversion starts `osascript` three times, and each start loads AppKit.
    - AppleScript chooses which text types it writes.
    - Data has to pass through temporary files.

    koffi is already a dependency, with prebuilt macOS binaries. It could call NSPasteboard in the same process through the Objective-C runtime (`objc_msgSend`, declared once for each method signature it needs), as the Windows code calls user32. That would be faster, and would write exactly the types chosen, as on Windows. The change stays in `src/darwin-pasteboard.js`: the rest of the macOS code only calls its `getClipboardInfo`, `readClipboard` and `writeClipboard`. Time a conversion with `osascript` first, to see whether it's worth it.

## Findings

Nothing yet.
