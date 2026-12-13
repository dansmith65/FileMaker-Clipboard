# Testing on macOS

The macOS code was written on Windows on 2026-12-11, from [FmClipTools](https://github.com/DanShockley/FmClipTools)' `Scripts/fmObjectTranslator.applescript` (version 4.1.6), and was first tested on a Mac on 2026-12-12: see "Findings". This file says how it works and what to check. Record what you find in the "Findings" section at the end, and remove this file once macOS works.

## Rules for whoever does the testing

These apply to a person or to Claude Code. To start in Claude Code, open the repo folder and say: "Read docs/macos-testing.md and follow it."

- Go through the steps below in order, together with the person at the Mac. That person does the FileMaker side. Before each command, say exactly what to copy in FileMaker, and wait until they say it's ready.
- Before running anything that replaces the clipboard, say so, so the person can save what's on it first.
- Ask one question at a time.
- When something fails, fix it. Record what you find in "Findings" as you go.
- Don't change the Windows files (`src/win32-*.js`). If a shared file needs a change (`src/fm-objects.js`, `src/xml.js` or `src/fm-clipboard.js`), say so first: the Windows tests will need to run again. `test/clipboard-e2e.js` and `test/compare-with-powershell.js` only run on Windows.
- Node.js 20.12 is the oldest supported version. Don't use a newer API, or raise that version, without asking.
- Don't change the FmClipTools clone (step 7). Only read it.
- Work on the `main` branch. Don't commit or push until asked.
- Claude Code also reads `CLAUDE.md` at the repo root: the project's history, rules and open items. Its rules apply here too, except the Windows-only ones: running each Node version's own executable under nvm-windows, matching Convert-FMClip.ps1's output, and `test/clipboard-e2e.js`. Record what you find on the Mac here, in "Findings". In `CLAUDE.md`, update only the short status under "macOS port".

## How it works

- `src/fm-clipboard.js`, which the package exports, loads `src/win32-fm-clipboard.js` or `src/darwin-fm-clipboard.js` depending on `process.platform`. Both export the same functions. `src/fm-objects.js` holds what both share: the object types and their four-character codes (`FM_TYPES`), how XML tells which type it holds (`objectTypeOf`), and the indent options.
- `src/darwin-pasteboard.js` reads and writes NSPasteboard in the same process, through koffi and the Objective-C runtime (`objc_msgSend`, declared once for each method signature it uses), as the Windows code calls user32. Until step 10 it ran an AppleScript with `osascript` instead, as FmClipTools does: see Findings.
- **FileMaker's formats** are four-character codes, such as `XMSS`. macOS lists each as two pasteboard types, `CorePasteboardFlavorType 0x584D5353` and a dynamic type, `dyn.ah62d4rv4gk8zuxnxnq`, and either name reads the same data. AppleScript calls them classes, `«class XMSS»`. They are read and written as `CorePasteboardFlavorType 0x…`.
- **Themes** use the pasteboard type `dyn.agk8u`, as in FmClipTools. One difference: when converting, the text is written next to the theme. FmClipTools writes only the theme.
- **Finding FileMaker objects** (`getClipboardInfo`, synchronous so that `getFMClipboardFormat` is synchronous, as on Windows) reads the pasteboard types, decoded by `osTypeOf`: either `CorePasteboardFlavorType 0x584D5353` or a dynamic identifier, `dyn.a…`. A dynamic identifier is text encoded 5 bits per character, most significant bit first, in the alphabet `abcdefghkmnpqrstuvwxyz0123456789`. For example, `dyn.ah62d4rv4gk8zuxnykk` decodes to `?0=6:2=XMTB`, where key 2 is the code. `dyn.agk8u` decodes to `2=`, an empty code, which matches the bare `Mac-` format FileMaker uses for themes on Windows.
- **Reading FileMaker's data**: it is UTF-8 XML with no length prefix, unlike on Windows. Every ETX character (ASCII 3) is removed, as FmClipTools does, and any NULs at the end.
- **Text**: indented text has LF line breaks; on Windows it has CRLF. Without `--pretty-print`, the text is FileMaker's XML unchanged.
- **Writing FileMaker's data**: the XML is minified and written without a length prefix and without an XML declaration, as on Windows.
- **What converting keeps**: FileMaker's format, the text (written as `public.utf8-plain-text`, after FileMaker's format), and `FNAM`, `public.png`, `com.filemaker.data.size`, `com.filemaker.data.list` and `public.tiff`, which FileMaker adds for a PNG picture on a layout (step 6). They're listed in `PICTURE_FORMATS` in `src/darwin-fm-clipboard.js`.
- **`--formats`** lists the pasteboard types (the id column says `type`).
- **`fmclip-paste`**: `bin/fmclip-paste.js` loads the paste module for the platform, calls its `checkCanPaste()`, converts with `convertFMClipboard()`, then calls its `paste()`. In `src/darwin-paste.js`, `checkCanPaste()` refuses when stdin is a terminal (since 2026-12-13: run from Terminal, it would paste into Terminal; hotkey tools run it without one), and checks Accessibility permission with `AXIsProcessTrustedWithOptions`, which shows macOS's prompt if it's missing. `paste()` uses koffi too: it waits up to 3 seconds for Shift, Control, Option and Command to be released (`CGEventSourceFlagsState`); finds the key that types "v" in the current keyboard layout (`UCKeyTranslate`); and posts Command down, V down, V up, Command up (`CGEventPost`), as the Windows code does with Ctrl. Until step 10 it ran JavaScript for Automation with `osascript`, which sent Cmd+V through System Events.
- **Errors** (since 2026-12-13, not tested on a Mac yet): both commands report errors through `src/error-report.js`. It prints the message to stderr, adds it to `errors.log` next to the settings file with the formats on the clipboard, and, unless `--error-dialog false` or `FMCLIP_ERROR_DIALOG=false`, shows it in an alert. The alert comes from `src/darwin-dialog.js`, which runs `osascript` with `activate` and `display alert ... as critical`, and passes the title and message as arguments. `fmclip-convert` no longer waits for a key after an error.
- **Installing**: `package.json` lists `darwin` in `os`. koffi installs on macOS from its prebuilt package.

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
7. **Compare with FmClipTools:** put a clone in `mac.fmClipTools` in `test/config.local.json`. On the same clips, compare its "fmClip - Clipboard FM Objects to XML" and "fmClip - Clipboard XML to FM Objects" scripts with `fmclip-convert`: the text, and FileMaker's data (read it with `readClipboard(['XMSS'])` from `src/darwin-pasteboard.js`). Then add a reader for the clone to `test/reference.js`, as `findConvertFMClip()` does for Windows. Consider saving expected output from the Windows tests as files that both platforms test against.
8. **Paste:** run `node bin/fmclip-paste.js` from a hotkey tool. macOS should ask once for Accessibility permission, and the paste should land in FileMaker. Holding the hotkey's modifier keys shouldn't change the shortcut. Run it once from Terminal too: since 2026-12-13 it should refuse there (step 11).
9. Repeat on the oldest supported Node.js version (20.12 or a later 20.x) and the newest, as on Windows.
10. **Consider replacing `osascript` with koffi**, once step 3 has shown the real pasteboard type names. `osascript` was picked for the first version because it does what FmClipTools does, so it works without knowing those names. But it has costs:
    - Each conversion starts `osascript` three times, and each start loads AppKit.
    - AppleScript chooses which text types it writes.
    - Data has to pass through temporary files.

    koffi is already a dependency, with prebuilt macOS binaries. It could call NSPasteboard in the same process through the Objective-C runtime (`objc_msgSend`, declared once for each method signature it needs), as the Windows code calls user32. That would be faster, and would write exactly the types chosen, as on Windows. The change stays in `src/darwin-pasteboard.js`: the rest of the macOS code only calls its `getClipboardInfo`, `readClipboard` and `writeClipboard`. Time a conversion with `osascript` first, to see whether it's worth it.
11. **Errors and Terminal** (added 2026-12-13, after the steps above were done; not tested yet). Each of these replaces nothing on the clipboard:
    - From Terminal, `node bin/fmclip-paste.js` should neither convert nor paste. It prints that it pastes into its own terminal, and shows an alert titled `fmclip-paste`. Check that the alert comes to the front.
    - With plain text that isn't XML on the clipboard, run `fmclip-paste` from the hotkey tool in FileMaker. An alert should come up in front of FileMaker, and nothing should be pasted.
    - `~/.config/filemaker-clipboard/errors.log` should then have an entry for each. The first line has the date and time, the command and the message, separated by tabs. Each line after it starts with a tab, and lists the pasteboard types as `--formats` does.
    - `node bin/fmclip-convert.js --to-text` with no FileMaker objects shows an alert too. With `--error-dialog false`, it doesn't.

    If the alert doesn't show, or isn't in front, look at `src/darwin-dialog.js`.

## Findings

Tested on macOS 14.7.1 (23H222) with FileMaker Pro 19 and FileMaker Pro 21 (2024) installed, using Node.js 20.20.2 and 26.15.0 installed with nvm 0.42.0.

1. **Install:** works. On Node.js 20.20.2, `npm install` added 3 packages with no errors or warnings, and `--help` shows the settings file in `~/.config/filemaker-clipboard/.env`.
2. **`osascript` runs the script:** works, with no encoding or syntax errors. With text copied from another app, `--formats` lists the types `public.rtf`, `NeXT Rich Text Format v1.0 pasteboard type`, `public.utf8-plain-text`, `NSStringPboardType`, `public.utf16-external-plain-text` and `CorePasteboardFlavorType 0x75743136`, then the classes `«class RTF »`, `«class utf8»`, `«class ut16»`, `string` and `Unicode text`. Two small things, not changed:
   - Type names longer than 32 characters, such as `NeXT Rich Text Format v1.0 pasteboard type`, push their note out of line (`padEnd(32)` in `bin/fmclip-convert.js`, which Windows shares).
   - `CorePasteboardFlavorType 0x75743136` (class `ut16`) says `removed (class ut16)`, though it's text. The text is still kept through the other text types.
3. **What FileMaker puts on the clipboard** (FileMaker Pro 21):
   - A script (`XMSC`): the types `dyn.ah62d4rv4gk8zuxnxkq`, which decodes to `?0=6:2=XMSC` as `osTypeOf` expects, and `CorePasteboardFlavorType 0x584D5343`. Both are found (`kept: FileMaker Script or Group`). AppleScript's clipboard info names `«class XMSC»` twice, once for each type (`«class XMSC», 770, «class XMSC», 770`), so `--formats` listed it twice. Fixed: `listClipboardFormats` now lists each class once.
   - Script steps (`XMSS`): the types `dyn.ah62d4rv4gk8zuxnxnq` and `CorePasteboardFlavorType 0x584D5353`, and the class `«class XMSS»`. Found (`kept: FileMaker Step`). No other types or classes, so no text.
   - A picture on a layout (`XML2`, inserted from `test/transparency-test.png`). The pasteboard types, in order:
     - `dyn.ah62d4rv4gk8zuxnqgk` and `CorePasteboardFlavorType 0x584D4C32`: the layout objects, found (`kept: FileMaker Layout`). The XML starts with `<?xml version="1.0" encoding="UTF-8"?>` and has LF line breaks.
     - `dyn.ah62d4rv4gk8yqxwbmy` and `CorePasteboardFlavorType 0x464E414D`: `FNAM`, 33 bytes, the scrambled file name. Found.
     - `public.png` and its old name `Apple PNG pasteboard type`: the PNG, identical to the file inserted. Found through `public.png` and `«class PNGf»`.
     - `com.filemaker.data.size`: `00 78 00 78`, the width and height (120 × 120), as Windows' `Mac-SIZE`. Not found: it has no class.
     - `com.filemaker.data.list`: `FNAMPNGfSIZE`, the codes of the three formats, as Windows' `Mac-LIST`. Not found: it has no class.
     - `public.tiff` and its old name `NeXT TIFF v4.0 pasteboard type`: a picture, as Windows' `CF_DIB`, which Windows keeps. Not kept.

     So `com.filemaker.data.size` has no class `SIZE`, and `SIZE` in `PICTURE_CLASSES` finds nothing. AppleScript's clipboard info lists `«class XML2»`, `«class FNAM»`, `«class PNGf»`, then classes macOS makes from the TIFF (`«class 8BPS»`, `GIF picture`, `«class jp2 »`, `JPEG picture`, `TIFF picture`, `«class BMP »`, `«class TPIC»`), then `«class XML2»` and `«class FNAM»` again. To keep the size, the list and the TIFF, converting must write `com.filemaker.data.size` and `com.filemaker.data.list` through NSPasteboard, as for themes (step 6).
   - A custom function folder (FileMaker Pro 26.1.1; FileMaker Pro 21 can't make one): the same types as a custom function, `dyn.ah62d4rv4gk8zuxngm2` and `CorePasteboardFlavorType 0x584D464E`, and the class `«class XMFN»`. Found (`kept: FileMaker CustomFunction or Group`).
   - A theme: not tested yet. Neither selecting a theme in File > Manage > Themes and pressing Cmd+C nor anything else tried put a theme on the clipboard, and how to copy one on a Mac isn't known yet.
   - A table (`XMTB`): the types `dyn.ah62d4rv4gk8zuxnykk`, which confirms the example in "How it works", and `CorePasteboardFlavorType 0x584D5442`, and the class `«class XMTB»` (listed twice by clipboard info). Found (`kept: FileMaker BaseTable`).
   - Every FileMaker format seen has a dynamic type, which `osTypeOf` decodes, and a `CorePasteboardFlavorType` with the same code.
4. **`--to-text`:**
   - The first try failed with `Can't make current application into type «class fsrf». (-1700)`: in a script with `use framework`, `POSIX file filePath` doesn't work. Fixed: `darwin-pasteboard.applescript` now writes `filePath as POSIX file`, in all three places. Two comments also had `«` and `»` in them; they're ASCII now, so the whole file is.
   - FileMaker's script steps (445 bytes) are minified XML: no XML declaration, no line breaks, no ETX or NUL characters, and no byte order mark. The layout objects in step 3 did have an XML declaration and LF line breaks.
   - After converting, `«class XMSS»` is unchanged, byte for byte. The text is indented with tabs, has LF line breaks and no XML declaration, and a non-ASCII character (`¶`) survives. A conversion took about 1.2 seconds.
   - AppleScript wrote the text as the types `public.utf16-plain-text`, `CorePasteboardFlavorType 0x75747874` (`utxt`), `public.utf8-plain-text`, `NSStringPboardType`, `com.apple.traditional-mac-plain-text` and `CorePasteboardFlavorType 0x54455854` (`TEXT`), and added style information (`styl`, as `dyn.ah62d4rv4gk81g7d3ru` and `CorePasteboardFlavorType 0x7374796C`). `--formats` calls the `utxt`, `TEXT` and `styl` ones `removed`, though converting wrote them.
   - Pasting into the Script Workspace after converting pastes the steps as they were.
   - `--to-text --pretty-print false`: the text is FileMaker's XML, byte for byte (1633 bytes of steps), and `«class XMSS»` is unchanged.
   - `pbpaste` shows `¶` wrongly when `LANG` isn't set, as in a shell started by Claude Code. With `LANG=en_US.UTF-8` it matches.
5. **`--to-fm`:** each object was copied in FileMaker, converted with `--to-text`, then only the indented text was put on the clipboard (`pbcopy`), converted with `--to-fm`, and pasted into FileMaker.
   - Script steps (`XMSS`, 1633 bytes): FileMaker's data written by `--to-fm` is identical, byte for byte, to what FileMaker put on the clipboard. They paste as they were.
   - A script (`XMSC`, 2654 bytes): identical, byte for byte. It pastes into the script list with its steps.
   - A layout object (`XML2`, 7237 bytes, a field): FileMaker's data starts with an XML declaration and has LF line breaks, spaces before `=` (`enclosingRectTop ="393.0000000"`), and line breaks and tabs in `<FullCSS>` written as `&#10;` and `&#09;`. `--to-fm` writes 5982 bytes: no declaration, minified, `name="value"`, and literal line breaks and tabs in the CSS. Apart from those, the two are identical, so they mean the same. It pastes as it was. FileMaker accepts the data with no XML declaration.
   - Custom functions (`XMFN`, `dyn.ah62d4rv4gk8zuxngm2`): one without parameters (191 bytes) and one with two (201 bytes). Both identical, byte for byte, and both paste with their parameters and calculation.
   - A custom function folder (`XMFN`, 681 bytes, FileMaker Pro 26.1.1): a `<Group>` with two custom functions, one of them with a calculation full of non-ASCII letters. Identical, byte for byte, and written as `XMFN`. It pastes into FileMaker Pro 26 with both functions, and the letters are right. FmClipTools (step 7) gives the same text, and writes it back with CR for LF as for the other clips; Node.js 26.15.0 (step 9) gives the same bytes.
   - A script folder (`XMSC`, 5748 bytes, a `<Group>` with three scripts): identical, byte for byte, and written as `XMSC`. It pastes with its three scripts.
   - A field (`XMFD`, `dyn.ah62d4rv4gk8zuxngku`, 546 bytes, a calculation field): identical, byte for byte. It pastes with its calculation.
   - A table (`XMTB`, 9993 bytes, 14 fields): identical, byte for byte. It pastes with its 14 fields.
   - Value lists (`XMVL`, `dyn.ah62d4rv4gk8zuxn0mu`, 410 bytes, two lists): the same apart from the CR between custom values, which FileMaker writes as `&#13;` and `xml.js` as `&#xD;`. Both paste, with Home and Work on separate lines.
   - A value list with non-ASCII values (`XMVL`, 462 bytes): Greek, Coptic and Cyrillic letters, with three CRs (`&#13;`) between values, two of them together. The same apart from `&#13;` written as `&#xD;`. It pastes with its three values, and the letters are right.
   - A theme: not tested, as in step 3.
6. **Pictures:**
   - To keep `com.filemaker.data.size` and `com.filemaker.data.list`, which have no class, they have to be written through NSPasteboard. They can't be added after `set the clipboard to` a record: `addTypes:owner:` returns -1, as NSPasteboard didn't write what's there. Changed: `darwin-pasteboard.applescript` now writes everything through NSPasteboard (`clearContents`, then `setData:forType:`), in the order given, with the text (`setString:forType:`, UTF-8) after the first format. A class code is written as `CorePasteboardFlavorType 0x…`, such as `CorePasteboardFlavorType 0x584D5353` for `XMSS`, and macOS adds the dynamic type FileMaker uses (`dyn.ah62d4rv4gk8zuxnxnq`) for it. Themes are written the same way. Reading is unchanged. `read` and `write` also take a pasteboard type, a name with a dot in it.
   - So converting now writes only `public.utf8-plain-text` for the text (macOS lists `NSStringPboardType` with it, and makes the other text classes when asked), not the text and style types AppleScript chose (step 4).
   - Script steps converted with `--to-fm` this way are identical, byte for byte, to FileMaker's, and paste as they were.
   - `PICTURE_CLASSES` is now `PICTURE_FORMATS`: `FNAM`, `PNGf`, `com.filemaker.data.size`, `com.filemaker.data.list` and `public.tiff`, in FileMaker's order. The class `SIZE` is gone: it doesn't exist on macOS. `--formats` notes `Apple PNG pasteboard type` and `NeXT TIFF v4.0 pasteboard type` as old names of `public.png` and `public.tiff`.
   - The picture from step 3, converted with `--to-text`: the layout data and all six picture formats are identical, byte for byte, in FileMaker's order, with the text after the layout data. It pastes into FileMaker with its transparency, and into Preview (File > New from Clipboard) with its transparency.
   - Then `--to-fm` on that clipboard: the picture formats and the text are kept, byte for byte, and the layout data is written from the text (4077 bytes). It pastes into FileMaker with its transparency.
   - The README now lists the formats kept on macOS.
7. **Compared with FmClipTools** (commit 235c48a of 2026-05-01: `fmObjectTranslator` 4.1.8, "FM Objects to XML" 4.0.5), on the clips saved in steps 5 and 6: script steps, a script, a layout object, two custom functions, a script folder, a field, a table, value lists, and the picture. Each time only FileMaker's data, or only the text, was put on the clipboard first.
   - To XML: "fmClip - Clipboard FM Objects to XML" doesn't indent by default, so it was compared with `--to-text --pretty-print false`. The text is identical for every clip, and both keep FileMaker's data unchanged.
   - To FileMaker objects, from the indented text: "fmClip - Clipboard XML to FM Objects" writes the text as it is, with every LF changed to CR, to FileMaker's format, and changes the clipboard text the same way. It doesn't add an XML declaration, though 4.1.8's notes say `addHeaderFooter` does for all types. `fmclip-convert` writes minified XML, and keeps the text as it was. FileMaker pastes both (step 5).
   - Pictures: from the whole picture clip, FmClipTools keeps every format AppleScript has a class for, as it writes back the whole clipboard, including the picture formats macOS makes from the TIFF, which it writes as real types (`com.adobe.photoshop-image`, `com.compuserve.gif`, `public.jpeg` and others). It removes `com.filemaker.data.size` and `com.filemaker.data.list`. `fmclip-convert` keeps those, and not the made ones.
   - Since 4.1.4, which added `use framework "Foundation"` for themes, FmClipTools names files with `somePath as «class furl»`: the same fix as step 4's, which the port from 4.1.6 missed.
   - `test/reference.js` has `findFmClipTools()`, which returns the paths of the two scripts in the clone. No test uses it yet. The comparison above was run by hand; a Mac version of `compare-with-powershell.js` could use it. Saving expected output as files that both platforms test against hasn't been done.
8. **Paste:**
   - From the Shortcuts app (no other hotkey tool was installed): a shortcut with one Run Shell Script action, `/Users/<you>/.nvm/versions/node/v20.20.2/bin/node <repo>/bin/fmclip-paste.js`. Shortcuts runs it with a minimal `PATH`, so `node` needs its full path, and Shortcuts > Settings > Advanced > Allow Running Scripts must be on. A hotkey with Command in it couldn't be used, and Control+Option+V and Control+Shift+V didn't work either (why wasn't recorded); Control+Option+Shift+V worked.
   - With the indented XML of script steps on the clipboard, the hotkey pressed in the Script Workspace: macOS asked once for Accessibility permission for Shortcuts, then the steps were converted and pasted, after a delay. Holding the hotkey's Control, Option and Shift didn't change Cmd+V.
   - The delay from the hotkey to the paste was about 3 seconds. Timed on their own: `fmclip-convert --to-fm` 1.1–1.3 s (each `osascript` run of `darwin-pasteboard.applescript` about 0.4 s, most of it loading AppKit; `osascript -e 0` takes 0.05 s), Node.js starting 0.07 s, the JXA that checks the modifier keys about 0.2 s. So Shortcuts' Run Shell Script takes about 1.5 s of it.
   - From Terminal, with script steps on the clipboard: the first run failed with `Could not paste: execution error: Error: Error: osascript is not allowed to send keystrokes. (1002)`. Terminal hadn't been switched on in Accessibility. Once it was, and Terminal had been quit and opened again, the steps were converted to text and pasted at the prompt. Changed: `darwin-paste.js` now says, for error 1002, to switch the program on in System Settings > Privacy & Security > Accessibility, then quit it and open it again.
9. **Node.js versions:** steps 1–8 ran on Node.js 20.20.2. On 26.15.0, and again on 20.20.2 after the changes of step 6, every clip from steps 5 and 6 was put back on the clipboard as FileMaker wrote it and run through `--to-text`, `--to-fm` and `--to-text --pretty-print false`. The text and FileMaker's data are identical, byte for byte, to what step 5 produced on Node.js 20 and FileMaker pasted, and so are the picture formats. So the step 6 change to writing through NSPasteboard writes the same data that FileMaker pasted in step 5. Exactly 20.12 wasn't tried.
10. **koffi instead of `osascript`:**
    - A conversion with `osascript` takes 1.1–1.3 s, about 1 s of it starting `osascript` three times (step 8). Of the other costs listed in step 10, one is gone: since step 6, the clipboard is written through NSPasteboard, so the text types are chosen exactly.
    - A prototype (not in the repo) loaded koffi 3.5 and AppKit in Node.js 20 and read the pasteboard's types and the data of one type through `objc_getClass`, `sel_registerName` and `objc_msgSend`: 56 ms to load, 10 ms to read, 0.17 s for the whole process, against 0.38 s for one `osascript` run of `info`. koffi's prebuilt macOS package works.
    - Step 3 showed that every FileMaker format has a `CorePasteboardFlavorType 0x…` type, so classes aren't needed to find or read them: `getClipboardInfo` could use the types only.
    - Done: `src/darwin-pasteboard.js` now calls NSPasteboard through koffi, and `src/darwin-pasteboard.applescript` is gone. `getClipboardInfo` returns the pasteboard types only, so `--formats` no longer lists AppleScript's classes. Formats are named by pasteboard type or four-character code; the PNG is now `public.png` rather than the code `PNGf`, and themes `dyn.agk8u` rather than `theme`. Each call runs in an autorelease pool. The comments in the shared `src/fm-clipboard.js` (what `listClipboardFormats` returns on macOS) and `src/fm-objects.js` (what a code is on macOS) changed; their code didn't.
    - Every clip from steps 5 and 6, the custom function folder and the second value list included, put back on the clipboard and run through `--to-text`, `--to-fm` and `--to-text --pretty-print false` on Node.js 20.20.2 and 26.15.0: the text, FileMaker's data and the picture formats are identical, byte for byte, to what the `osascript` version wrote.
    - A conversion now takes 0.11–0.2 s (a table, `--to-fm` or `--to-text`), against 1.1–1.3 s with `osascript`.
    - With FileMaker (Pro 26.1.1): script steps copied in FileMaker convert with `--to-text` in 0.1 s, FileMaker's data unchanged, and paste as they were. Three scripts (`XMSC`, 5949 bytes) and a script folder with three scripts (`XMSC`, 6032 bytes), each converted to indented text, then from the text alone with `--to-fm`: identical, byte for byte, and both paste with their scripts. The picture from step 3: `--to-text` in 0.1 s, the layout data and the five picture formats identical, byte for byte, in FileMaker's order, and it pastes with its transparency into FileMaker and into Preview.
    - The Shortcuts hotkey of step 8, with the XML text of script steps on the clipboard: the steps paste after about 1 second, against about 3 seconds with `osascript`. Most of what's left is Shortcuts starting the shell (step 8).
    - The paste uses koffi too, so nothing runs `osascript` any more. `src/darwin-paste.js` posts Command down, V down, V up and Command up through Quartz (`CGEventPost`), each with the Command flag set as it should be, once the modifier keys are released (`CGEventSourceFlagsState`, as `NSEvent.modifierFlags` was). V is the key that types "v" in the current keyboard layout (`UCKeyTranslate`), as System Events' `keystroke` finds it; on this Mac's layout that's key 9, and the lookup takes about 90 ms the first time. Quartz drops key events without an error when the program has no Accessibility permission, so it first checks with `AXIsProcessTrustedWithOptions`, which shows macOS's prompt, and throws the same message as for error 1002.
    - The first try failed in Shortcuts with `Cannot mix BigInt and other types, use explicit conversions`: koffi returns a `uint64_t` as a number while it fits, and the code masked it with BigInt constants. Fixed: the flags are numbers.
    - Then, from the Shortcuts hotkey in the Script Workspace: the steps paste after about 1 second, with no new permission prompt. From Terminal: the text pastes at the prompt in under a second. With Terminal switched off in Accessibility and restarted: macOS showed its prompt, and `fmclip-paste` printed its message and didn't paste; once Terminal was switched on and restarted, it pasted again.
