# Testing

## Set up

Clone this repository, then in its folder:

```
npm install
npm link
```

`npm link` adds `fmclip-convert` and `fmclip-paste` to npm's global folder, running the code in this folder, so changes take effect without installing again. Run it again after switching Node.js versions; `npm uninstall -g filemaker-clipboard` removes the commands. Without it, run a command with its full path, such as `node bin/fmclip-convert.js`.

`package.json` denies koffi's install script in `allowScripts`: its prebuilt binary comes in a package of its own, such as `@koromix/koffi-win32-x64`.

## Compare with Convert-FMClip.ps1

The tests compare the Node code with `Convert-FMClip.ps1` in your clone of FileMaker-PowerShell-Clipboard, as it is: whatever is checked out there, with any changes not committed. They need Windows PowerShell, and run it with the execution policy `Bypass`.

To tell the tests where the clone is, copy [test/config.example.json](../test/config.example.json) to `test/config.local.json`, which git ignores, and set the folder for your platform:

| Setting | Folder of a clone of |
| --- | --- |
| `windows.fileMakerPowerShellClipboard` | [FileMaker-PowerShell-Clipboard](https://github.com/dansmith65/FileMaker-PowerShell-Clipboard) |
| `mac.fmClipTools` | [FmClipTools](https://github.com/DanShockley/FmClipTools): not used yet |

In JSON, write each `\` in a Windows path as `\\`, or use `/`.

### XML

```
node test/compare-with-powershell.js
node test/compare-with-powershell.js sample-clips
```

Runs XML through both Convert-FMClip.ps1's `Format-XML` and `Unformat-XML` and the Node code, and checks that the minified text and the text indented each way are identical. Invalid XML must fail in both. Without paths, it uses the cases in [test/xml-edge-cases.js](../test/xml-edge-cases.js); with them, the files given and the `.xml` files in the folders given. It doesn't touch the clipboard.

### Clipboard

```
node test/clipboard-e2e.js
```

Runs `fmclip-convert` through the real clipboard: the data each conversion puts on the clipboard must match Convert-FMClip.ps1's, and only the formats in [clipboard-formats.md](clipboard-formats.md) may stay. It also tests the options, their errors, the error log, and waiting while another program has the clipboard open. It turns the error dialog off.

**It replaces the clipboard many times, and doesn't put back what was on it**: copy anything you want to keep somewhere first. It runs `fmclip-convert` with the Node.js that runs the test, so run it with each version to test.

## Paste

[test/fmclip-paste-test.ahk](../test/fmclip-paste-test.ahk) tests `fmclip-paste` by hand, with AutoHotkey v2: Alt+F2 runs it hidden, as a hotkey would, and logs which window is in front until it's done. Its comments say how to use it. It replaces the clipboard too.

## macOS

See [macos-testing.md](macos-testing.md).
