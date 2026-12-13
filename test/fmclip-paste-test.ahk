; Tests fmclip-paste by hand on Windows, started the way it's meant to be: by a hotkey, with its
; window hidden. Needs AutoHotkey v2. Run this file, then use the hotkeys below.
;
; It replaces what is on the clipboard, and doesn't put it back: copy anything you want to keep
; somewhere first.
;
;   Alt+F2   Run fmclip-paste hidden, as a hotkey would: it converts the clipboard and pastes into
;            the window in front.
;   Alt+F1   Put a sample script step (a comment), as XML text, on the clipboard.
;
; For each run, it notes which window is in front, from the start until 4 s after fmclip-paste
; exits, shows that in a tooltip, and adds it to fmclip-paste-test.log in %TEMP%. If fmclip-paste
; is still running after 15 s, it stops it. It runs the node on the PATH.

#Requires AutoHotkey v2.0
#SingleInstance Force

Repo := A_ScriptDir "\.."
PasteScript := Repo "\bin\fmclip-paste.js"
SampleStep := Repo "\sample-clips\Step.xml"
LogFile := A_Temp "\fmclip-paste-test.log"

!F2::TestPaste()

!F1:: {
    A_Clipboard := FileRead(SampleStep, "UTF-8")
    ShowTip("Step.xml is on the clipboard as text.")
}

TestPaste() {
    started := A_TickCount
    log := "=== " A_Now "`n0 ms: " WindowName() "`n"
    Run('node "' PasteScript '"', , "Hide", &pid)
    last := ""
    exited := 0
    Loop {
        elapsed := A_TickCount - started
        name := WindowName()
        if (name != last) {
            log .= elapsed " ms: " name "`n"
            last := name
        }
        if (!exited && !ProcessExist(pid)) {
            exited := A_TickCount
            log .= elapsed " ms: fmclip-paste exited`n"
        }
        if (exited && A_TickCount - exited > 4000)
            break
        if (!exited && elapsed > 15000) {
            RunWait("taskkill /PID " pid " /T /F", , "Hide")
            log .= elapsed " ms: still running after 15 s, stopped it`n"
            break
        }
        Sleep(50)
    }
    FileAppend(log "`n", LogFile, "UTF-8")
    ShowTip(log)
}

WindowName() {
    try return WinGetProcessName("A") " [" WinGetClass("A") "] " WinGetTitle("A")
    return "(no window in front)"
}

ShowTip(text) {
    ToolTip(text)
    SetTimer(() => ToolTip(), -10000)
}
