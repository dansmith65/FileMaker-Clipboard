-- Reads and writes the macOS clipboard for darwin-pasteboard.js, which runs it with osascript.
-- NOT TESTED YET: written on Windows from FmClipTools' fmObjectTranslator.applescript (4.1.6).
--
--   osascript darwin-pasteboard.applescript info
--     Prints one line per pasteboard type ("type", tab, the type), then one per item of
--     AppleScript's clipboard info ("class", tab, the class as text, tab, its size).
--   osascript darwin-pasteboard.applescript read <folder> <name>...
--     Writes each format to a file of the same name in the folder, if the clipboard has it. A
--     name is a four-character class code, such as XMSS; a pasteboard type, which has a dot in
--     it, such as com.filemaker.data.size; "theme", FileMaker's theme pasteboard type; or "text",
--     the clipboard's text, as UTF-8.
--   osascript darwin-pasteboard.applescript write <folder> <name>...
--     Replaces the clipboard with the text in the file "text" in the folder, and the data in the
--     files of the names given: class codes, pasteboard types, or "theme".
--
-- FileMaker's formats are AppleScript classes, <<class XMSS>> and so on, read as FmClipTools does:
-- "the clipboard as" a class. Themes are the pasteboard type dyn.agk8u, read through NSPasteboard,
-- as FmClipTools does, and so are pasteboard types with no class, such as com.filemaker.data.size.
-- Everything is written through NSPasteboard: see writeClipboard.
--
-- Files are named with "path as POSIX file": with "use framework", "POSIX file path" fails with
-- "Can't make current application into type class fsrf".
--
-- The file is ASCII only: the chevrons around class codes are made with "character id", so it
-- doesn't matter which encoding osascript reads it in.

use AppleScript version "2.4"
use framework "Foundation"
use framework "AppKit"
use scripting additions

property themeType : "dyn.agk8u"

on run argv
	set command to item 1 of argv
	if command is "info" then
		return clipboardInfo()
	end if
	set folderPath to item 2 of argv
	set names to {}
	if (count of argv) > 2 then set names to items 3 thru -1 of argv
	if command is "read" then
		readClipboard(folderPath, names)
	else if command is "write" then
		writeClipboard(folderPath, names)
	else
		error "Unknown command: " & command
	end if
	return ""
end run

on clipboardInfo()
	set output to {}
	set pasteboardTypes to current application's NSPasteboard's generalPasteboard()'s types()
	if pasteboardTypes is not missing value then
		repeat with oneType in (pasteboardTypes as list)
			set end of output to "type" & tab & (oneType as text)
		end repeat
	end if
	try
		set infoList to clipboard info
	on error
		set infoList to {}
	end try
	repeat with oneItem in infoList
		set end of output to "class" & tab & ((item 1 of oneItem) as text) & tab & ((item 2 of oneItem) as text)
	end repeat
	set savedDelimiters to AppleScript's text item delimiters
	set AppleScript's text item delimiters to linefeed
	set outputText to output as text
	set AppleScript's text item delimiters to savedDelimiters
	return outputText
end clipboardInfo

on readClipboard(folderPath, names)
	set pasteboard to current application's NSPasteboard's generalPasteboard()
	repeat with oneName in names
		set oneName to oneName as text
		set filePath to folderPath & "/" & oneName
		if oneName is "theme" or oneName contains "." then
			if oneName is "theme" then
				set theType to themeType
			else
				set theType to oneName
			end if
			set theData to pasteboard's dataForType:theType
			if theData is not missing value then theData's writeToFile:filePath atomically:true
		else if oneName is "text" then
			set theText to pasteboard's stringForType:(current application's NSPasteboardTypeString)
			if theText is not missing value then
				theText's writeToFile:filePath atomically:true encoding:(current application's NSUTF8StringEncoding) |error|:(missing value)
			end if
		else
			try
				set theData to the clipboard as (classFromCode(oneName))
			on error
				set theData to missing value
			end try
			if theData is not missing value then writeData(theData, filePath)
		end if
	end repeat
end readClipboard

on writeClipboard(folderPath, names)
	-- Everything is written through NSPasteboard, in the order given, with the text after the first.
	-- "set the clipboard to" a record, as FmClipTools does, can't be used: NSPasteboard can't add
	-- types to what it wrote (addTypes:owner: returns -1), and it writes text types of its own.
	set theText to current application's NSString's stringWithContentsOfFile:(folderPath & "/text") encoding:(current application's NSUTF8StringEncoding) |error|:(missing value)
	set pasteboard to current application's NSPasteboard's generalPasteboard()
	pasteboard's clearContents()
	if names is {} then pasteboard's setString:theText forType:(current application's NSPasteboardTypeString)
	repeat with i from 1 to count of names
		set oneName to (item i of names) as text
		set theData to current application's NSData's dataWithContentsOfFile:(folderPath & "/" & oneName)
		if not (pasteboard's setData:theData forType:(pasteboardType(oneName))) then error "Could not write " & oneName & " to the clipboard."
		if i is 1 then pasteboard's setString:theText forType:(current application's NSPasteboardTypeString)
	end repeat
end writeClipboard

-- The pasteboard type for a name: "theme", a pasteboard type, or a four-character class code,
-- written as macOS names classic Mac OSTypes, such as "CorePasteboardFlavorType 0x584D5353" for
-- XMSS. macOS adds a dynamic type for it, such as dyn.ah62d4rv4gk8zuxnxnq, as FileMaker's are.
on pasteboardType(oneName)
	if oneName is "theme" then return themeType
	if oneName contains "." then return oneName
	set hexDigits to "0123456789ABCDEF"
	set flavor to "CorePasteboardFlavorType 0x"
	repeat with oneCharacter in characters of oneName
		set n to id of oneCharacter
		set flavor to flavor & character (n div 16 + 1) of hexDigits & character (n mod 16 + 1) of hexDigits
	end repeat
	return flavor
end pasteboardType

-- <<class code>>, for a four-character class code.
on classSource(code)
	return (character id 171) & "class " & code & (character id 187)
end classSource

on classFromCode(code)
	return run script classSource(code)
end classFromCode

-- Writes AppleScript data to a file as it is, as FmClipTools' dataObjectToUTF8 does.
on writeData(theData, filePath)
	set fileRef to open for access (filePath as POSIX file) with write permission
	try
		set eof fileRef to 0
		write theData to fileRef
		close access fileRef
	on error errMsg number errNum
		close access fileRef
		error errMsg number errNum
	end try
end writeData
