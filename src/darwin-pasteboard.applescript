-- Reads and writes the macOS clipboard for darwin-pasteboard.js, which runs it with osascript.
-- NOT TESTED YET: written on Windows from FmClipTools' fmObjectTranslator.applescript (4.1.6).
--
--   osascript darwin-pasteboard.applescript info
--     Prints one line per pasteboard type ("type", tab, the type), then one per item of
--     AppleScript's clipboard info ("class", tab, the class as text, tab, its size).
--   osascript darwin-pasteboard.applescript read <folder> <name>...
--     Writes each format to a file of the same name in the folder, if the clipboard has it. A
--     name is a four-character class code, such as XMSS; "theme", FileMaker's theme pasteboard
--     type; or "text", the clipboard's text, as UTF-8.
--   osascript darwin-pasteboard.applescript write <folder> <name>...
--     Replaces the clipboard with the text in the file "text" in the folder, and the data in the
--     files of the names given: class codes, or "theme".
--
-- FileMaker's formats are AppleScript classes, «class XMSS» and so on, read and written as
-- FmClipTools does: "the clipboard as" a class, and "set the clipboard to" a record. Themes are
-- the pasteboard type dyn.agk8u, read and written through NSPasteboard, as FmClipTools does.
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
		if oneName is "theme" then
			set theData to pasteboard's dataForType:themeType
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
	set textPath to folderPath & "/text"
	if names contains "theme" then
		-- FmClipTools writes only the theme. This also writes the text, as converting does on Windows.
		set themeData to current application's NSData's dataWithContentsOfFile:(folderPath & "/theme")
		set theText to current application's NSString's stringWithContentsOfFile:textPath encoding:(current application's NSUTF8StringEncoding) |error|:(missing value)
		set pasteboard to current application's NSPasteboard's generalPasteboard()
		pasteboard's clearContents()
		pasteboard's setData:themeData forType:themeType
		pasteboard's setString:theText forType:(current application's NSPasteboardTypeString)
		return
	end if

	-- A record with a class code as a label can only be written in source code, so this builds a
	-- handler that returns the record, and runs it with the data, as FmClipTools' recordFromList
	-- does in its own way. The text goes in as "string", as FmClipTools does.
	set theText to read (POSIX file textPath) as (classFromCode("utf8"))
	set params to {theText}
	set handlerParams to "t"
	set recordSource to "string:t"
	repeat with i from 1 to count of names
		set oneName to (item i of names) as text
		set end of params to read (POSIX file (folderPath & "/" & oneName)) as (classFromCode(oneName))
		set handlerParams to handlerParams & ", d" & i
		set recordSource to recordSource & ", " & classSource(oneName) & ":d" & i
	end repeat
	set handlerSource to "on run {" & handlerParams & "}" & linefeed & "return {" & recordSource & "}" & linefeed & "end run"
	set the clipboard to (run script handlerSource with parameters params)
end writeClipboard

-- «class code», for a four-character class code.
on classSource(code)
	return (character id 171) & "class " & code & (character id 187)
end classSource

on classFromCode(code)
	return run script classSource(code)
end classFromCode

-- Writes AppleScript data to a file as it is, as FmClipTools' dataObjectToUTF8 does.
on writeData(theData, filePath)
	set fileRef to open for access (POSIX file filePath) with write permission
	try
		set eof fileRef to 0
		write theData to fileRef
		close access fileRef
	on error errMsg number errNum
		close access fileRef
		error errMsg number errNum
	end try
end writeData
