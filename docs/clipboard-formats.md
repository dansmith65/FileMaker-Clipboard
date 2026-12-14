# FileMaker's clipboard formats

This file lists the clipboard formats FileMaker Pro uses for its objects on Windows and macOS, and the FileMaker versions they were seen in. The versions come from testing for this project, not from Claris' documentation. Most formats were checked in one or two versions only, so a format may be older than the earliest version listed.

In the "Introduced" columns:

- **by 21**: FileMaker 21 uses it, and no earlier version was checked.
- **after 20.3, by 21.1**: 20.3 doesn't use it, and 21.1 does.
- **not recorded**: FileMaker used it in testing, but which version wasn't written down.
- **22 (FileMaker added them)**: the objects themselves first appeared in that version, so their format can't be older.

On Windows, each FileMaker format holds a 4-byte little-endian length, then that many bytes of UTF-8 XML. On macOS, it holds only the UTF-8 XML.

## FileMaker objects

| Objects | Windows | Introduced on Windows | macOS | Introduced on macOS |
|---|---|---|---|---|
| Tables | `Mac-XMTB` | not recorded | `XMTB` | by 21 |
| Fields | `Mac-XMFD` | not recorded | `XMFD` | by 21 |
| Value lists | `Mac-XMVL` | not recorded | `XMVL` | by 21 |
| Layout objects | `Mac-XML2` | not recorded | `XML2` | by 21 |
| Script steps | `Mac-XMSS` | not recorded | `XMSS` | by 21 (also seen in 26.1.1) |
| Scripts, and script folders | `Mac-XMSC` | not recorded | `XMSC` | by 21 (also seen in 26.1.1) |
| Custom functions | `Mac-XMFN` | not recorded | `XMFN` | by 21 |
| Custom function folders | `Mac-XMFN` | 22 (FileMaker added them) | `XMFN` | 22 (FileMaker added them; seen in 26.1.1) |
| Themes | `Mac-XMTH` | after 20.3, by 21.1 (also seen in 26.1) | `XMTH` | by 21.1.1 (also seen in 26.1.1) |
| Themes, old format | `Mac-` | by 19 (also seen in 20.3; not used by 21.1 or 26.1) | `dyn.agk8u` | never seen from FileMaker |

Notes:

- A folder of scripts or custom functions is a `<Group>` element. It uses the same format as the objects in it.
- FileMaker 19.6.3 on macOS wasn't tried for themes, and FileMaker 22.0 wasn't tried for themes on either platform.
- `dyn.agk8u` is the pasteboard type FmClipTools (4.1.4, January 2024) reads and writes themes as. FileMaker 21.1.1 and 26.1.1 on macOS didn't use it. Its code is empty, like the bare `Mac-` on Windows, so older FileMaker versions on macOS may use it.
- fmclip-convert reads a theme in either format. It writes `Mac-XMTH` and `Mac-` on Windows, and `XMTH` on macOS. FileMaker 20.3 and 26.1 both paste a theme written that way on Windows.
- `XMLO`, the layout format of FileMaker 11, isn't supported and wasn't tested.

### On macOS, as pasteboard types

macOS lists each four-character code as two pasteboard types, and either one reads the same data: `CorePasteboardFlavorType 0x` followed by the code in hex, and a dynamic type.

| Code | Hex type | Dynamic type |
|---|---|---|
| `XMTB` | `CorePasteboardFlavorType 0x584D5442` | `dyn.ah62d4rv4gk8zuxnykk` |
| `XMFD` | `CorePasteboardFlavorType 0x584D4644` | `dyn.ah62d4rv4gk8zuxngku` |
| `XMVL` | `CorePasteboardFlavorType 0x584D564C` | `dyn.ah62d4rv4gk8zuxn0mu` |
| `XML2` | `CorePasteboardFlavorType 0x584D4C32` | `dyn.ah62d4rv4gk8zuxnqgk` |
| `XMSS` | `CorePasteboardFlavorType 0x584D5353` | `dyn.ah62d4rv4gk8zuxnxnq` |
| `XMSC` | `CorePasteboardFlavorType 0x584D5343` | `dyn.ah62d4rv4gk8zuxnxkq` |
| `XMFN` | `CorePasteboardFlavorType 0x584D464E` | `dyn.ah62d4rv4gk8zuxngm2` |
| `XMTH` | `CorePasteboardFlavorType 0x584D5448` | `dyn.ah62d4rv4gk8zuxnyma` |
| `FNAM` | `CorePasteboardFlavorType 0x464E414D` | `dyn.ah62d4rv4gk8yqxwbmy` |

## Pictures on a layout

When the layout objects include a picture, FileMaker adds these formats after the layout objects, in this order. Only a PNG picture was checked, so other kinds of picture file may add other formats.

| What it holds | Windows | macOS |
|---|---|---|
| The picture's file name, scrambled (XOR 0x5A) | `Mac-FNAM` | `FNAM` |
| The picture file as it was inserted | `PNG` | `public.png` |
| The picture's width and height | `Mac-SIZE` | `com.filemaker.data.size` |
| The codes of those three formats (`FNAM`, `PNGf`, `SIZE`) | `Mac-LIST` | `com.filemaker.data.list` |
| The picture | `CF_DIB` | `public.tiff` |

Introduced: not recorded on Windows (checked on 2026-12-11), and by 21 on macOS.

On Windows, each of the three `Mac-` formats starts with the same 4-byte length as the object formats. `PNG` doesn't: it holds the file's bytes exactly.

## Other formats

- `System.String` (Windows): text for .NET programs. FileMaker adds it for some objects. Introduced: not recorded.

## What converting keeps

Converting keeps only the text and the formats in this file, and removes everything else, such as HTML, which would no longer match the text. Converting to text replaces the text with the XML, and keeps the rest. Converting to FileMaker objects replaces any FileMaker objects, and keeps the rest.

- **Windows**, in this order: FileMaker's object formats, `CF_UNICODETEXT` (the text), the picture formats above in FileMaker's order, `CF_DIB`, and `System.String`, which is kept but never written. Windows makes `CF_TEXT`, `CF_OEMTEXT` and `CF_LOCALE` from the text, and `CF_BITMAP`, `CF_DIBV5` and `CF_PALETTE` from `CF_DIB`, so those aren't kept: Windows makes them again.
- **macOS**, in this order: FileMaker's object format, `public.utf8-plain-text` (the text), the picture formats above, and `public.tiff`. macOS makes the other text and picture formats from these.

`fmclip-convert --formats` shows what converting would do with each format on the clipboard.

## Sources

- Windows: the notes in [CLAUDE.md](../CLAUDE.md). The theme versions were checked on 2026-12-13.
- Custom function folders: FileMaker added them in version 22 (the project's owner, 2026-12-13).
- macOS: the Findings in [macos-testing.md](macos-testing.md). Steps 3 and 5 used FileMaker 21, step 10 used 26.1.1, and step 11 covers themes.
