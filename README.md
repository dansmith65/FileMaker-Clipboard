# filemaker-clipboard

A Node.js version of `Convert-FMClip.ps1` from [FileMaker-PowerShell-Clipboard](https://github.com/dansmith65/FileMaker-PowerShell-Clipboard): it converts FileMaker objects on the Windows clipboard to XML text, and XML text back to FileMaker objects. It produces the same text and the same FileMaker data as that project's `Convert-FMClip.ps1`, and has no execution policy to deal with.

On macOS, it reads and writes the clipboard the way [FmClipTools](https://github.com/DanShockley/FmClipTools) does. It has been tested on a Mac: every object type converts both ways and pastes into FileMaker. [docs/macos-testing.md](docs/macos-testing.md) says how it works there and what was tested.

## Requirements

- Windows or macOS
- [Node.js](https://nodejs.org/) **20.12 or later**. Tested on 20.19, 22, 24 and 26; not yet on 20.12.

It supports every version the Node.js project supports (22, 24 and 26, as of December 2026), and keeps working on older versions until there is a compelling reason to drop them. 20.12 is the oldest that works: it's the first with `util.parseEnv`, which reads the settings file.

## Install

```
npm install -g filemaker-clipboard
```

This adds the commands `fmclip-convert` and `fmclip-paste` to npm's global folder, which is on the `PATH`, so they run from any folder. `npm uninstall -g filemaker-clipboard` removes them. Each Node.js version has its own global folder: with a version manager such as nvm, install again after switching versions.

It also installs the packages it uses, koffi and sax. koffi calls the system's own functions: Windows' clipboard and keyboard functions, and macOS's NSPasteboard. It has an install script that builds it from source if no prebuilt binary fits, and npm warns that this script is "not yet covered by allowScripts". You don't need to allow it: on Windows and macOS, the binary comes ready-made in a package of its own, such as `@koromix/koffi-win32-x64`, which npm installs anyway.

### From a clone

To work on the code, clone this repository, then in its folder:

```
npm install
npm link
```

Here, `package.json` denies koffi's install script in `allowScripts`, which applies only to the project being installed, not to a global install.

`npm link` adds the same two commands to npm's global folder, but they run the code in this folder, so changes here take effect without installing again. `npm uninstall -g filemaker-clipboard` removes them. Run `npm link` again after switching Node.js versions.

Without `npm link`, run the commands with Node.js and their full path, such as `node "C:\Path\To\FileMaker-Clipboard-Node\bin\fmclip-convert.js"`.

## Use

```
fmclip-convert
```

By itself, it converts whichever way the clipboard needs, like Convert-FMClip.ps1. Run it with `--help` for the options:

| Option | What it does |
| --- | --- |
| *(none of these)* | FileMaker objects to XML text if the clipboard has any, otherwise XML text to FileMaker objects |
| `--to-text` | FileMaker objects to XML text |
| `--to-fm` | XML text to FileMaker objects |
| `--formats` | Lists the formats on the clipboard, and what converting does with each |
| `--init-settings` | Creates the settings file below, with each setting explained and commented out, and prints where it is. It never changes a file that already exists: it only prints where it is. |

Give one of these at most.

`--pretty-print true|false`, `--indent-char tab|space|cr|lf` and `--indentation <n>` change how XML text is indented.

On success, converting prints nothing. On an error, it:

- prints the message to stderr
- adds it to the error log, with the formats on the clipboard at that moment
- shows it in a dialog, which stays until you close it
- exits with code 1

The dialog means a hotkey can run it without a window and still show its errors. Scripts that run `fmclip-convert` should turn the dialog off with `--error-dialog false` or the `FMCLIP_ERROR_DIALOG` setting, or they wait until someone closes it.

The error log is `errors.log`, in the same folder as the settings file below. Each entry starts with a line with the date and time, the command and the message. The lines after it start with a tab, and list the formats on the clipboard as `--formats` does: their names and what converting does with each, never what they hold. The log keeps the last 100 errors. `--help` shows where it is.

On macOS, indented XML text has LF line breaks; on Windows, CRLF, as Convert-FMClip.ps1 writes. On both, the text has no XML declaration.

### Settings

To change the defaults, create a settings file, `.env` in a folder named `filemaker-clipboard`, after the package, in your settings folder. `fmclip-convert --init-settings` creates it for you, with each setting explained and commented out, and prints where it is. Installing doesn't create it.

| Platform | Settings file |
| --- | --- |
| Windows | `%APPDATA%\filemaker-clipboard\.env` |
| macOS | `~/.config/filemaker-clipboard/.env`, or `$XDG_CONFIG_HOME/filemaker-clipboard/.env` if that is set |

It's in your own folder, not the package's, so installing a new version keeps it. Put one setting on each line (a line that starts with `#` is a comment):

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
| `FMCLIP_ERROR_DIALOG` | `true` or `false`: show errors in a dialog | `true` | `--error-dialog` |

Environment variables of the same names override the file, and options override both. Both commands read them. `fmclip-convert --help` shows where the file is. If the file can't be read, or has a name that isn't a setting, every command fails, except `--init-settings`, which doesn't read it. It then shows the error in a dialog, even if the file turns the dialog off. Only the option or the environment variable can turn it off then. A name in the file that isn't a setting is an error, so a typing mistake doesn't go unnoticed. It doesn't read the `Convert-FMClip.*` variables that Convert-FMClip.ps1's `Set-Configuration.ps1` sets.

## Paste after converting

```
fmclip-paste
```

This converts whichever way the clipboard needs, as `fmclip-convert` does, then pastes with Ctrl+V, like `ConvertAndPaste.vbs` in FileMaker-PowerShell-Clipboard. Run it with a hotkey in FileMaker or a text editor: it converts the clipboard, and pastes the result where the hotkey was pressed. It takes the same options as `fmclip-convert` for converting to text, and `--error-dialog`.

**On Windows, the hotkey tool has to start it with its window hidden.** Otherwise a console window comes to the front, and when it closes, Windows doesn't always put the window the hotkey was pressed in back in front, so the paste can land in another window. In AutoHotkey, for example: `Run('node "C:\Path\To\FileMaker-Clipboard-Node\bin\fmclip-paste.js"', , "Hide")`. Before pasting, it waits up to 3 seconds for Shift, Ctrl, Alt and the Windows keys to be let go, so that a hotkey's keys still held down don't change the shortcut.

On an error, nothing is pasted, and the error is shown in a dialog and added to the error log, as for `fmclip-convert`. On Windows, if converting worked but a key was still held down after 3 seconds, the clipboard is converted and the dialog says it didn't paste.

Some hotkey tools show an error of their own when a command exits with a code other than 0, as `fmclip-paste` does after an error, so you see two: Shortcuts' Run Shell Script action on macOS does this. Choose one:

- **`fmclip-paste`'s dialog only:** make the hotkey tool ignore the exit code. In a shell command, add `|| true` after it.
- **The hotkey tool's error only:** turn the dialog off with `--error-dialog false` or the `FMCLIP_ERROR_DIALOG` setting. The message still goes to stderr and the error log.

Run in a terminal, it doesn't convert or paste, since it would paste into the terminal: use `fmclip-convert` there.

On macOS, it pastes with Cmd+V at once, after Shift, Control, Option and Command are let go: hotkey tools there run commands without a window. If one is still held down after 3 seconds, it pastes anyway: the keys it sends say which modifier keys are down, so a key still held doesn't change the shortcut. Sending keys needs Accessibility permission for the program that runs it, such as the hotkey tool. The first time, macOS asks for it and the paste fails: switch the program on in System Settings > Privacy & Security > Accessibility, then try again. Errors are shown in an alert. With the built-in Shortcuts app as the hotkey tool, use a Run Shell Script action with the full path of `node`, as Shortcuts doesn't use your shell's `PATH`, and turn on Allow Running Scripts in Shortcuts > Settings > Advanced. Shortcuts runs a hotkey's shortcut as a Service of the app you press it in, which has two effects:

- macOS asks for Accessibility permission for that app, not for Shortcuts: once for each app you use the hotkey in, such as FileMaker Pro and your text editor.
- An app's own menu shortcut wins over the hotkey. For example, Cmd+Option+Shift+V is Paste and Match Style in TextEdit, Mail and Notes, so there the shortcut doesn't run. Choose keys that the apps you use don't have.

## What stays on the clipboard

On Windows, converting keeps only these formats, and removes everything else, such as HTML, which would no longer match the text:

- FileMaker's formats: `Mac-XMTB`, `Mac-XMFN`, `Mac-XMFD`, `Mac-XML2`, `Mac-XMSS`, `Mac-XMSC`, `Mac-XMTH`, `Mac-` and `Mac-XMVL`. Themes are `Mac-XMTH` in FileMaker Pro 21.1 and 26.1, and the bare `Mac-` in 19 and 20.3. Converting reads either, and writes a theme as both.
- `CF_UNICODETEXT`: the text
- `Mac-FNAM`, `PNG`, `Mac-SIZE` and `Mac-LIST`: for a PNG picture on a layout, FileMaker adds the picture file as it was inserted, its file name, its size, and a list of those formats. Only PNG has been checked: other kinds of picture file may add formats that aren't kept yet.
- `CF_DIB`: a picture, which FileMaker adds for some objects
- `System.String`: text for .NET programs, which FileMaker adds for some objects. Programs that use .NET's clipboard, Convert-FMClip.ps1 among them, also add it to the text they write.

Windows makes the other text and picture formats from these, so they aren't kept: Windows makes them again. `CF_TEXT` and `CF_OEMTEXT` come from `CF_UNICODETEXT`, and Windows adds `CF_LOCALE` with it. `CF_BITMAP`, `CF_DIBV5` and `CF_PALETTE` come from `CF_DIB`.

Converting to text replaces `CF_UNICODETEXT` with the XML, and keeps the rest. Converting to FileMaker objects keeps the text, pictures and .NET text, and replaces any FileMaker objects. `fmclip-convert --formats` shows what converting would do with each format on the clipboard.

### On macOS

FileMaker's formats on macOS are four-character codes, `XMTB`, `XMFN`, `XMFD`, `XML2`, `XMSS`, `XMSC` and `XMVL`, which macOS lists as two pasteboard types each, such as `CorePasteboardFlavorType 0x584D5353` and `dyn.ah62d4rv4gk8zuxnxnq` for `XMSS`. AppleScript calls them classes, `«class XMSS»`. Themes are `XMTH`, as FileMaker Pro 21.1.1 and 26.1.1 copy them from File > Manage > Themes (Edit > Copy). Converting also reads a theme from the pasteboard type `dyn.agk8u`, which FmClipTools uses, but writes only `XMTH`. Converting keeps only these, in this order, and removes everything else:

- FileMaker's format
- `public.utf8-plain-text`: the text. macOS makes the other text formats from it.
- `FNAM`, `public.png`, `com.filemaker.data.size` and `com.filemaker.data.list`: for a PNG picture on a layout, FileMaker adds these, as on Windows: the picture's file name, the picture file as it was inserted, its size, and a list of those formats. Only PNG has been checked.
- `public.tiff`: the picture, which FileMaker adds with them. macOS makes the other picture formats from it.

`fmclip-convert --formats` lists the pasteboard types, with what converting does with each. See [docs/macos-testing.md](docs/macos-testing.md) for what has been tested.

FileMaker 11's layout format, `XMLO`, isn't supported: layouts are always written as `XML2`.

## Use from other Node.js programs

The commands are built on JavaScript functions in [src/fm-clipboard.js](src/fm-clipboard.js), which the package exports, so other Node.js programs can convert the clipboard, read its XML, or paste, without running a command:

```js
import { convertFMClipboard } from 'filemaker-clipboard';

const { direction, type } = await convertFMClipboard({ prettyPrint: true });
console.log(`Converted ${type} ${direction}`); // such as: Converted Step to-text
```

The package is an ES module without a top-level `await`, so CommonJS code can use it too: `require('filemaker-clipboard')` works on Node.js 20.19 and 22.12 or later, and `await import('filemaker-clipboard')` on any version. A bundler can bundle it into CommonJS output; leave `koffi` out of the bundle (external), since it loads a native binary.

| Function | What it does | Used by |
| --- | --- | --- |
| `convertFMClipboard({ prettyPrint, indentChar, indentation })` | Converts whichever way the clipboard needs: FileMaker objects to XML text if it has any, otherwise the clipboard text to FileMaker objects. The options are `convertFromFMClipboard`'s, used only when converting to text. Returns `{ direction, type }`: `direction` is `'to-text'` or `'to-fm'`. | no option |
| `convertFMClipboardAndPaste({ prettyPrint, indentChar, indentation })` | Converts as `convertFMClipboard` does, then pastes into the window in front with Ctrl+V (Cmd+V on macOS), as `fmclip-paste` does: see [Paste after converting](#paste-after-converting). Returns what `convertFMClipboard` returns. | `fmclip-paste` |
| `convertFromFMClipboard({ prettyPrint, indentChar, indentation })` | Converts FileMaker objects on the clipboard to XML text. Indents only if `prettyPrint` is `true`; `indentChar` is `tab`, `space`, `cr` or `lf`, and `indentation` is how many per level. | `--to-text` |
| `convertToFMClipboard({ xml })` | Converts XML text to FileMaker objects. Without `xml`, it converts the clipboard text; with it, it replaces the clipboard with the FileMaker objects and that XML as text. | `--to-fm` |
| `getFMClipboardXML({ prettyPrint, indentChar, indentation })` | Returns the XML of the FileMaker objects on the clipboard as a string, the text `convertFromFMClipboard` would write, and leaves the clipboard as it is. Same options. | |
| `pasteClipboard()` | Pastes whatever is on the clipboard into the window in front with Ctrl+V (Cmd+V on macOS), as `fmclip-paste` does after converting. | `convertFMClipboardAndPaste` |
| `getFMClipboardFormat()` | Tells whether the clipboard has FileMaker objects: `{ format, type }`, such as `{ format: 'Mac-XMSS', type: 'Step' }` (`'XMSS'` on macOS), or `null`. | `convertFMClipboard`, to choose the direction |

All but `getFMClipboardFormat` are async, and throw an `Error` with a message to show a user. `convertFromFMClipboard` and `convertToFMClipboard` return the type of objects converted, such as `'Step'`. They all ignore the settings file and environment variables: pass what you want. They don't show a dialog or write the error log either: only the commands do.

`pasteClipboard` and `convertFMClipboardAndPaste` send the keys to whichever window is in front, so call them when the window to paste into is. Before pasting, they wait up to 3 seconds for Shift, Ctrl, Alt and the Windows keys (Shift, Control, Option and Command on macOS) to be let go. They refuse, with an `Error` whose `code` is `FMCLIP_TERMINAL_IN_FRONT`, if the paste would go into the terminal your program runs in: on Windows, when your program's console window is in front, and on macOS, when its standard input is a terminal. On macOS they also refuse, with the code `FMCLIP_PASTE_NOT_ALLOWED`, if the program that started yours has no Accessibility permission. `convertFMClipboardAndPaste` checks both before converting, so the clipboard is unchanged then. On Windows, if one of those keys is still held down after 3 seconds, they throw with the code `FMCLIP_KEY_HELD` without pasting: `convertFMClipboardAndPaste` has converted the clipboard by then.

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

This runs the `fmclip-convert` command through the real clipboard: the data each conversion puts on the clipboard must match Convert-FMClip.ps1's, and only the formats listed above may stay. It also tests the options, their errors, the error log, and waiting while another program has the clipboard open. It turns the error dialog off. **It replaces the clipboard many times, and doesn't put back what was on it**: copy anything you want to keep somewhere first. It runs `fmclip-convert` with the Node.js that runs the test, so run it with each version to test.

[test/fmclip-paste-test.ahk](test/fmclip-paste-test.ahk) tests `fmclip-paste` by hand, with AutoHotkey v2: Alt+F2 runs it hidden, as a hotkey would, and logs which window is in front until it's done. Its comments say how to use it. It replaces the clipboard too.

## Known differences from Convert-FMClip.ps1

These are differences from Convert-FMClip.ps1 version 2.2.0. Earlier versions also write every folder (`<Group>`) in the script format, `Mac-XMSC`, so a folder of custom functions doesn't paste, and know themes only as the bare `Mac-`, which FileMaker 21.1 and later don't use.

- FileMaker's data starts with its length in bytes. fmclip-convert reads that many bytes, and drops any zero bytes at the end, which can only be padding. Convert-FMClip.ps1 reads every byte after the length. The text is the same unless the data is padded.
- Converting keeps only the text and the formats FileMaker adds, and removes the rest, such as HTML: see [What stays on the clipboard](#what-stays-on-the-clipboard). Convert-FMClip.ps1 keeps every format except "Clipboard Viewer Ignore".
- A `<!DOCTYPE>` is refused. FileMaker never writes one.
- A few kinds of malformed XML that .NET refuses are accepted: a repeated attribute (the first one is kept), and `<` inside an attribute value.
- Line and position numbers in error messages can differ.

## License

MIT: see [LICENSE](LICENSE).
