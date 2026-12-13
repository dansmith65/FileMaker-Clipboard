# filemaker-clipboard (proof of concept)

A Node.js version of `Convert-FMClip.ps1` from [FileMaker-PowerShell-Clipboard](https://github.com/dansmith65/FileMaker-PowerShell-Clipboard): it converts FileMaker objects on the Windows clipboard to XML text, and XML text back to FileMaker objects. It produces the same text and the same FileMaker data as that project's `Convert-FMClip.ps1`, and has no execution policy to deal with.

On macOS, it reads and writes the clipboard the way [FmClipTools](https://github.com/DanShockley/FmClipTools) does. **The macOS code is written but hasn't been run on a Mac yet**, so expect problems there. [docs/macos-testing.md](docs/macos-testing.md) says how it works and what to check.

## Requirements

- Windows, or macOS (not tested yet)
- [Node.js](https://nodejs.org/) **20.12 or later**. Tested on 20.19, 22, 24 and 26; not yet on 20.12.

It supports every version the Node.js project supports (22, 24 and 26, as of December 2026), and keeps working on older versions until there is a compelling reason to drop them. 20.12 is the oldest that works: it's the first with `util.parseEnv`, which reads the settings file.

## Install

Clone or download this repository, then in its folder:

```
npm install
npm link
```

`npm install` installs the packages it uses, koffi and sax. koffi calls the system's own functions: Windows' clipboard and keyboard functions, and macOS's NSPasteboard. It has an install script that builds it from source if no prebuilt binary fits. Windows and macOS always get a prebuilt binary, so `package.json` denies the script in `allowScripts`.

`npm link` adds the commands `fmclip-convert` and `fmclip-paste` to npm's global folder, which is on the `PATH`, so they run from any folder. They run the code in this folder, so changes here take effect without installing again. `npm uninstall -g filemaker-clipboard` removes them. Each Node.js version has its own global folder: with a version manager such as nvm, run `npm link` again after switching versions.

Without `npm link`, run the commands with Node.js and their full path, such as `node "C:\Path\To\FileMaker-Clipboard-Node\bin\fmclip-convert.js"`.

## Use

```
fmclip-convert
```

By itself, it converts whichever way the clipboard needs, like Convert-FMClip.ps1. After an error, it waits for a key, so a window opened by a hotkey stays open. Run it with `--help` for the options:

| Option | What it does |
| --- | --- |
| *(none of these)* | FileMaker objects to XML text if the clipboard has any, otherwise XML text to FileMaker objects |
| `--to-text` | FileMaker objects to XML text |
| `--to-fm` | XML text to FileMaker objects |
| `--formats` | Lists the formats on the clipboard, and what converting does with each |

Give one of these at most. With one, it doesn't wait for a key after an error, so scripts don't hang.

`--pretty-print true|false`, `--indent-char tab|space|cr|lf` and `--indentation <n>` change how XML text is indented.

On success, converting prints nothing. On an error, it prints the message to stderr and exits with code 1.

On macOS, indented XML text has LF line breaks; on Windows, CRLF, as Convert-FMClip.ps1 writes. On both, the text has no XML declaration.

### Settings

To change the defaults, create a settings file, `.env` in a folder named `filemaker-clipboard`, after the package, in your settings folder:

| Platform | Settings file |
| --- | --- |
| Windows | `%APPDATA%\filemaker-clipboard\.env` |
| macOS | `~/.config/filemaker-clipboard/.env`, or `$XDG_CONFIG_HOME/filemaker-clipboard/.env` if that is set |

It's in your own folder, not the package's, so installing a new version keeps it. Put one setting on each line:

```
FMCLIP_PRETTY_PRINT=true
FMCLIP_INDENT_CHAR=space
FMCLIP_INDENTATION=2
```

| Setting | Values | Default | Option |
| --- | --- | --- | --- |
| `FMCLIP_PRETTY_PRINT` | `true` or `false` | `true` | `--pretty-print` |
| `FMCLIP_INDENT_CHAR` | `tab`, `space`, `cr` or `lf` | `tab` | `--indent-char` |
| `FMCLIP_INDENTATION` | a whole number, 0 or more | `1` | `--indentation` |

Environment variables of the same names override the file, and options override both. `fmclip-convert --help` shows where the file is. A name in the file that isn't a setting is an error, so a typing mistake doesn't go unnoticed. It doesn't read the `Convert-FMClip.*` variables that Convert-FMClip.ps1's `Set-Configuration.ps1` sets.

## Paste after converting

**This doesn't work yet.** It converts, but the terminal window ends up in front, so the result isn't pasted where the hotkey was pressed. Until it's fixed, run `fmclip-convert` and paste yourself.

```
fmclip-paste
```

When it works, this runs `fmclip-convert`, which converts whichever way the clipboard needs, then pastes with Ctrl+V, like `ConvertAndPaste.vbs` in FileMaker-PowerShell-Clipboard. Run it with a hotkey in FileMaker or a text editor: it converts the clipboard, and pastes the result where the hotkey was pressed. It takes the same options as `fmclip-convert` for converting to text.

A hotkey that runs it opens a console window, which would get the Ctrl+V. So while that window is in front, fmclip-paste leaves the pasting to a process with no window, which waits for the console window to close and the window the hotkey was pressed in to come back to the front, then pastes there. If the console window is still in front after 3 seconds, as when you type `fmclip-paste` in a terminal, nothing is pasted. Before pasting, it waits for Shift, Ctrl, Alt and the Windows keys to be let go, so that a hotkey's keys still held down don't change the shortcut.

If converting fails, nothing is pasted, and the window stays open with the error until you press a key.

On macOS, it pastes with Cmd+V at once, after Shift, Control, Option and Command are let go: hotkey tools there run commands without a window. Sending keys needs Accessibility permission for the program that runs it, such as the hotkey tool or Terminal. The first time, macOS asks for it and the paste fails: switch the program on in System Settings > Privacy & Security > Accessibility, then quit it and open it again. Run from Terminal, it pastes into Terminal. With the built-in Shortcuts app as the hotkey tool, use a Run Shell Script action with the full path of `node`, as Shortcuts doesn't use your shell's `PATH`, and turn on Allow Running Scripts in Shortcuts > Settings > Advanced.

## What stays on the clipboard

On Windows, converting keeps only these formats, and removes everything else, such as HTML, which would no longer match the text:

- FileMaker's formats: `Mac-XMTB`, `Mac-XMFN`, `Mac-XMFD`, `Mac-XML2`, `Mac-XMSS`, `Mac-XMSC`, `Mac-` and `Mac-XMVL`
- `CF_UNICODETEXT`: the text
- `Mac-FNAM`, `PNG`, `Mac-SIZE` and `Mac-LIST`: for a PNG picture on a layout, FileMaker adds the picture file as it was inserted, its file name, its size, and a list of those formats. Only PNG has been checked: other kinds of picture file may add formats that aren't kept yet.
- `CF_DIB`: a picture, which FileMaker adds for some objects
- `System.String`: text for .NET programs, which FileMaker adds for some objects. Programs that use .NET's clipboard, Convert-FMClip.ps1 among them, also add it to the text they write.

Windows makes the other text and picture formats from these, so they aren't kept: Windows makes them again. `CF_TEXT` and `CF_OEMTEXT` come from `CF_UNICODETEXT`, and Windows adds `CF_LOCALE` with it. `CF_BITMAP`, `CF_DIBV5` and `CF_PALETTE` come from `CF_DIB`.

Converting to text replaces `CF_UNICODETEXT` with the XML, and keeps the rest. Converting to FileMaker objects keeps the text, pictures and .NET text, and replaces any FileMaker objects. `fmclip-convert --formats` shows what converting would do with each format on the clipboard.

### On macOS (partly tested)

FileMaker's formats on macOS are four-character codes, `XMTB`, `XMFN`, `XMFD`, `XML2`, `XMSS`, `XMSC` and `XMVL`, which macOS lists as two pasteboard types each, such as `CorePasteboardFlavorType 0x584D5353` and `dyn.ah62d4rv4gk8zuxnxnq` for `XMSS`. AppleScript calls them classes, `«class XMSS»`. Themes are the pasteboard type `dyn.agk8u`. Converting keeps only these, in this order, and removes everything else:

- FileMaker's format
- `public.utf8-plain-text`: the text. macOS makes the other text formats from it.
- `FNAM`, `public.png`, `com.filemaker.data.size` and `com.filemaker.data.list`: for a PNG picture on a layout, FileMaker adds these, as on Windows: the picture's file name, the picture file as it was inserted, its size, and a list of those formats. Only PNG has been checked.
- `public.tiff`: the picture, which FileMaker adds with them. macOS makes the other picture formats from it.

`fmclip-convert --formats` lists the pasteboard types, with what converting does with each. See [docs/macos-testing.md](docs/macos-testing.md) for what has been tested.

FileMaker 11's layout format, `XMLO`, isn't supported: layouts are always written as `XML2`.

## Use from other Node.js programs

The commands are built on four JavaScript functions in [src/fm-clipboard.js](src/fm-clipboard.js), which the package exports, so other Node.js programs can convert the clipboard without running a command:

```js
import { convertFMClipboard } from 'filemaker-clipboard';

const { direction, type } = await convertFMClipboard({ prettyPrint: true });
console.log(`Converted ${type} ${direction}`); // such as: Converted Step to-text
```

| Function | What it does | Used by |
| --- | --- | --- |
| `convertFMClipboard({ prettyPrint, indentChar, indentation })` | Converts whichever way the clipboard needs: FileMaker objects to XML text if it has any, otherwise the clipboard text to FileMaker objects. The options are `convertFromFMClipboard`'s, used only when converting to text. Returns `{ direction, type }`: `direction` is `'to-text'` or `'to-fm'`. | no option |
| `convertFromFMClipboard({ prettyPrint, indentChar, indentation })` | Converts FileMaker objects on the clipboard to XML text. Indents only if `prettyPrint` is `true`; `indentChar` is `tab`, `space`, `cr` or `lf`, and `indentation` is how many per level. | `--to-text` |
| `convertToFMClipboard({ xml })` | Converts XML text to FileMaker objects. Without `xml`, it converts the clipboard text; with it, it replaces the clipboard with the FileMaker objects and that XML as text. | `--to-fm` |
| `getFMClipboardFormat()` | Tells whether the clipboard has FileMaker objects: `{ format, type }`, such as `{ format: 'Mac-XMSS', type: 'Step' }` (`'XMSS'` on macOS), or `null`. | `convertFMClipboard`, to choose the direction |

The three conversions are async, and throw an `Error` with a message to show a user. `convertFromFMClipboard` and `convertToFMClipboard` return the type of objects converted, such as `'Step'`. They all ignore the settings file and environment variables: pass what you want.

## Compare with Convert-FMClip.ps1

The tests compare the Node code with `Convert-FMClip.ps1` in your clone of FileMaker-PowerShell-Clipboard, as it is: whatever is checked out there, with any changes not committed. They need Windows PowerShell, and they run it with the execution policy `Bypass`.

To tell the tests where the clone is, copy [test/config.example.json](test/config.example.json) to `test/config.local.json`, which git ignores, and set the folder for your platform:

| Setting | Folder of a clone of |
| --- | --- |
| `windows.fileMakerPowerShellClipboard` | [FileMaker-PowerShell-Clipboard](https://github.com/dansmith65/FileMaker-PowerShell-Clipboard) |
| `mac.fmClipTools` | [FmClipTools](https://github.com/DanShockley/FmClipTools): not used yet |

In JSON, write each `\` in a Windows path as `\\`, or use `/`.

```
node test/compare-with-powershell.js
node test/compare-with-powershell.js sample-clips
```

This runs XML through both Convert-FMClip.ps1's XML functions, `Format-XML` and `Unformat-XML`, and the Node code, and checks that the minified text and the text indented each way are identical. Invalid XML must fail in both. Without paths, it uses the cases in [test/xml-edge-cases.js](test/xml-edge-cases.js); with them, the files given and the `.xml` files in the folders given. It doesn't touch the clipboard.

```
node test/clipboard-e2e.js
```

This runs the `fmclip-convert` command through the real clipboard: the data each conversion puts on the clipboard must match Convert-FMClip.ps1's, and only the formats listed above may stay. It also tests the options, their errors, and waiting while another program has the clipboard open. **It replaces the clipboard many times, and doesn't put back what was on it**: copy anything you want to keep somewhere first. It runs `fmclip-convert` with the Node.js that runs the test, so run it with each version to test.

## Known differences from Convert-FMClip.ps1

- A folder (`<Group>`) of custom functions is written in the custom function format, `Mac-XMFN`, as FmClipTools does. Convert-FMClip.ps1 version 2.1.2 writes every folder in the script format, `Mac-XMSC`. The first object in the XML that isn't a folder decides; a folder with only folders in it uses the script format.
- FileMaker's data starts with its length in bytes. fmclip-convert reads that many bytes, and drops any zero bytes at the end, which can only be padding. Convert-FMClip.ps1 version 2.1.2 reads every byte after the length. The text is the same unless the data is padded.
- A `<!DOCTYPE>` is refused. FileMaker never writes one.
- A few kinds of malformed XML that .NET refuses are accepted: a repeated attribute (the first one is kept), and `<` inside an attribute value.
- Line and position numbers in error messages can differ.

## License

MIT: see [LICENSE](LICENSE).
