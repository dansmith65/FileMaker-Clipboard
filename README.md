# fmclip for Node.js (proof of concept)

A Node.js version of `Convert-FMClip.ps1` from [FileMaker-PowerShell-Clipboard](https://github.com/dansmith65/FileMaker-PowerShell-Clipboard): it converts FileMaker objects on the Windows clipboard to XML text, and XML text back to FileMaker objects. It produces the same text and the same FileMaker data as that project's `Convert-FMClip.ps1`, and has no execution policy to deal with. macOS support is planned.

## Requirements

- Windows
- [Node.js](https://nodejs.org/) **16.17 or later**. Tested on 20, 22, 24 and 26; not yet on 16.17 or 18.

It supports every version the Node.js project supports (22, 24 and 26, as of December 2026), and keeps working on older versions until there is a compelling reason to drop them. 16.17 is the oldest that works: it's the first with `util.parseArgs`, which the command line uses, and koffi, which calls the Windows clipboard functions, needs Node.js 16 or later.

## Install

In this folder:

```
npm install
```

koffi has an install script that builds it from source if no prebuilt binary fits. Windows always gets a prebuilt binary, so `package.json` denies the script in `allowScripts`.

## Use

```
node "C:\Path\To\FileMaker-Clipboard-Node\bin\fmclip.js"
```

Without a command, it converts whichever way the clipboard needs, like Convert-FMClip.ps1. After an error, it waits for a key, so a window opened by a hotkey stays open. Run it with `--help` for the commands and options:

| Command | What it does |
| --- | --- |
| *(none)* | FileMaker objects to XML text if the clipboard has any, otherwise XML text to FileMaker objects |
| `to-text` | FileMaker objects to XML text |
| `to-fm` | XML text to FileMaker objects |
| `formats` | Lists the formats on the clipboard, and what converting does with each |

`--pretty-print true|false`, `--indent-char tab|space|cr|lf` and `--indentation <n>` change how XML text is indented. These environment variables change the defaults: `Convert-FMClip.prettyPrint` (true or false), `Convert-FMClip.prettyPrintChar` (tab, space, cr or lf) and `Convert-FMClip.prettyPrintIndentation`. They are the ones Convert-FMClip.ps1 uses, which its `Set-Configuration.ps1` sets. Unlike Convert-FMClip.ps1, options override them.

On success, it prints the type of objects converted, such as `Step`. On an error, it prints the message to stderr and exits with code 1.

## What stays on the clipboard

Converting keeps only these formats, and removes everything else, such as HTML, which would no longer match the text:

- FileMaker's formats: `Mac-XMTB`, `Mac-XMFN`, `Mac-XMFD`, `Mac-XML2`, `Mac-XMSS`, `Mac-XMSC`, `Mac-` and `Mac-XMVL`
- `CF_UNICODETEXT`: the text
- `CF_DIB`: a picture, which FileMaker adds for some objects
- `System.String`: text for .NET programs, which FileMaker adds for some objects. Programs that use .NET's clipboard, Convert-FMClip.ps1 among them, also add it to the text they write.

Windows makes the other text and picture formats from these, so they aren't kept: Windows makes them again. `CF_TEXT` and `CF_OEMTEXT` come from `CF_UNICODETEXT`, and Windows adds `CF_LOCALE` with it. `CF_BITMAP`, `CF_DIBV5` and `CF_PALETTE` come from `CF_DIB`.

Converting to text replaces `CF_UNICODETEXT` with the XML, and keeps the rest. Converting to FileMaker objects keeps the text, picture and .NET text, and replaces any FileMaker objects. `fmclip formats` shows what converting would do with each format on the clipboard.

## Use from other Node.js programs

[src/fm-clipboard.js](src/fm-clipboard.js) has the same functions as FMClipboard.ps1: `convertFromFMClipboard({ prettyPrint, indentChar, indentation })`, `convertToFMClipboard({ xml })` and `getFMClipboardFormat()`. Like FMClipboard.ps1, they don't pretty-print unless asked, and ignore the environment variables. The two conversions are async, return the type of objects converted, and throw an `Error` with a message to show a user.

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

This runs the `fmclip` command through the real clipboard: the data each conversion puts on the clipboard must match Convert-FMClip.ps1's, and only the formats listed above may stay. It also tests the commands, their errors, and waiting while another program has the clipboard open. **It replaces the clipboard many times**, and at the end puts back only the text that was on it. It runs `fmclip` with the Node.js that runs the test, so run it with each version to test.

## Known differences from Convert-FMClip.ps1

- FileMaker's data starts with its length in bytes. fmclip reads that many bytes, and drops any zero bytes at the end, which can only be padding. Convert-FMClip.ps1 version 2.1.2 reads every byte after the length. The text is the same unless the data is padded.
- A `<!DOCTYPE>` is refused. FileMaker never writes one.
- A few kinds of malformed XML that .NET refuses are accepted: a repeated attribute (the first one is kept), and `<` inside an attribute value.
- Line and position numbers in error messages can differ.
