# filemaker-clipboard

Convert FileMaker objects on the clipboard to XML text and back, on Windows and macOS.

A Node.js port of `Convert-FMClip.ps1` from [FileMaker-PowerShell-Clipboard](https://github.com/dansmith65/FileMaker-PowerShell-Clipboard). On Windows it writes the same text and the same FileMaker data, with no execution policy to deal with. On macOS it uses the same pasteboard types as [FmClipTools](https://github.com/DanShockley/FmClipTools).

## Install

Needs [Node.js](https://nodejs.org/) 20.12 or later.

```
npm install -g filemaker-clipboard
```

npm may warn that koffi's install script is "not yet covered by allowScripts". You can leave it denied: koffi's prebuilt binary is installed anyway. With a version manager such as nvm, install again after switching Node.js versions.

## Convert

```
fmclip-convert            # converts whichever way the clipboard needs
fmclip-convert --to-text  # FileMaker objects to XML text
fmclip-convert --to-fm    # XML text to FileMaker objects
fmclip-convert --formats  # lists the clipboard's formats, and what converting does with each
fmclip-convert --help
```

`--pretty-print true|false`, `--indent-char tab|space|cr|lf` and `--indentation <n>` set how XML text is indented.

On success it prints nothing. On an error it prints the message, adds it to `errors.log` next to the settings file, shows it in a dialog and exits with code 1. In scripts, add `--error-dialog false` so nothing waits for the dialog to close.

Converting keeps only the text and the formats FileMaker adds, pictures included, and removes the rest, such as HTML that would no longer match the text. [docs/clipboard-formats.md](docs/clipboard-formats.md) lists the formats.

## Convert and paste

```
fmclip-paste
```

Converts as `fmclip-convert` does, then pastes into the window in front. Run it from a hotkey in FileMaker or a text editor; it refuses to run in a terminal.

- **Windows:** the hotkey tool must start it with its window hidden, or the paste can land in another window. In AutoHotkey: `Run('node "C:\Path\To\bin\fmclip-paste.js"', , "Hide")`.
- **macOS:** the program that runs it needs Accessibility permission. The first time, macOS asks and the paste fails: switch the program on in System Settings > Privacy & Security > Accessibility, then try again. With Shortcuts, use a Run Shell Script action with the full path of `node`, and turn on Allow Running Scripts in Shortcuts > Settings > Advanced. macOS then asks once for each app you press the hotkey in, and an app's own menu shortcut wins over the hotkey, so pick keys your apps don't use.
- **Two error messages?** Some hotkey tools report the exit code too. Keep one: add `|| true` after the command, or turn the dialog off with `--error-dialog false`.

## Settings

`fmclip-convert --init-settings` creates a settings file with every setting commented out, and prints where it is:

- Windows: `%APPDATA%\filemaker-clipboard\.env`
- macOS: `~/.config/filemaker-clipboard/.env` (or under `$XDG_CONFIG_HOME`)

| Setting | Values | Default |
| --- | --- | --- |
| `FMCLIP_PRETTY_PRINT` | `true`, `false` | `true` |
| `FMCLIP_INDENT_CHAR` | `tab`, `space`, `cr`, `lf` | `tab` |
| `FMCLIP_INDENTATION` | 0 or more | `1` |
| `FMCLIP_ERROR_DIALOG` | `true`, `false` | `true` |

An option overrides an environment variable of the same name, which overrides the file. A name in the file that isn't a setting is an error.

## From Node.js

```js
import { convertFMClipboard } from 'filemaker-clipboard';

const { direction, type } = await convertFMClipboard({ prettyPrint: true });
// direction: 'to-text' or 'to-fm'; type: such as 'Step'
```

| Function | What it does |
| --- | --- |
| `convertFMClipboard(options)` | Converts whichever way the clipboard needs |
| `convertFromFMClipboard(options)` | FileMaker objects to XML text |
| `convertToFMClipboard({ xml })` | XML text (the clipboard's, or `xml`) to FileMaker objects |
| `getFMClipboardXML(options)` | Returns the XML, and leaves the clipboard as it is |
| `getFMClipboardFormat()` | `{ format, type }` if the clipboard has FileMaker objects, otherwise `null` |
| `convertFMClipboardAndPaste(options)` | Converts, then pastes, as `fmclip-paste` does |
| `pasteClipboard()` | Pastes into the window in front |

`options` are `prettyPrint`, `indentChar` and `indentation`. All but `getFMClipboardFormat` are async and throw an `Error` with a message for the user. The functions ignore the settings, and show no dialog. `require()` from CommonJS works on Node.js 20.19 and 22.12 or later.

Two helpers read and write plain text on the clipboard, the same way on Windows and macOS. They have nothing to do with FileMaker:

| Function | What it does |
| --- | --- |
| `getClipboardText()` | Returns the clipboard's text, or `''` if there is none |
| `setClipboardText(text)` | Replaces the whole clipboard with `text`, as it is |

Both are async.

## Known differences from Convert-FMClip.ps1

Compared with version 2.2.0:

- Converting removes formats other than the text and FileMaker's; Convert-FMClip.ps1 keeps them.
- FileMaker's data is read up to the length it starts with, and zero bytes at the end are dropped. The text differs only if the data is padded.
- A `<!DOCTYPE>` is refused.
- A repeated attribute, and `<` in an attribute value, are accepted.
- Line and position numbers in error messages can differ.

## Development

Clone this repository, then run `npm install` and `npm link`. The tests compare the output with `Convert-FMClip.ps1`: see [docs/testing.md](docs/testing.md).

## License

MIT
