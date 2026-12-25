Unicode true
!include "MUI2.nsh"
Name "Agentur-App"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\AgenturApp"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "1.6.2.0"
VIAddVersionKey /LANG=1031 "ProductName" "Agentur-App"
VIAddVersionKey /LANG=1031 "FileDescription" "Installation der Agentur-App"
VIAddVersionKey /LANG=1031 "FileVersion" "1.6.2"
VIAddVersionKey /LANG=1031 "LegalCopyright" ""
!define MUI_ICON "${SRC}\app.ico"
!define MUI_UNICON "${SRC}\app.ico"
!define MUI_WELCOMEPAGE_TEXT "Die Agentur-App wird auf diesem Computer installiert.$\r$\n$\r$\nFalls sie gerade läuft, schließ bitte zuerst ihr schwarzes Fenster.$\r$\n$\r$\nKlick auf Installieren."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Agentur-App jetzt öffnen"
!define MUI_FINISHPAGE_RUN_FUNCTION Starten
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\AgenturApp"
Function Starten
  ExecShell "" "$DESKTOP\Agentur-App.lnk"
FunctionEnd
Section
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\versionen"
  File /r "${SRC}/*"
  CreateShortcut "$DESKTOP\Agentur-App.lnk" "$INSTDIR\node.exe" '--no-warnings "$INSTDIR\windows\start.mjs"' "$INSTDIR\app.ico" 0 SW_SHOWMINIMIZED
  CreateShortcut "$SMPROGRAMS\Agentur-App.lnk" "$INSTDIR\node.exe" '--no-warnings "$INSTDIR\windows\start.mjs"' "$INSTDIR\app.ico" 0 SW_SHOWMINIMIZED
  WriteUninstaller "$INSTDIR\Deinstallieren.exe"
  WriteRegStr HKCU "${UN}" "DisplayName" "Agentur-App"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\app.ico"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "1.6.2"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Deinstallieren.exe"'
SectionEnd
Section "Uninstall"
  Delete "$DESKTOP\Agentur-App.lnk"
  Delete "$SMPROGRAMS\Agentur-App.lnk"
  RMDir /r "$INSTDIR\versionen"
  RMDir /r "$INSTDIR\server"
  RMDir /r "$INSTDIR\website"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\windows"
  RMDir /r "$INSTDIR\node_modules"
  Delete "$INSTDIR\node.exe"
  Delete "$INSTDIR\app.ico"
  Delete "$INSTDIR\package.json"
  Delete "$INSTDIR\package-lock.json"
  Delete "$INSTDIR\Deinstallieren.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UN}"
  MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Sollen auch alle gespeicherten Daten (Kunden, Anfragen, Einstellungen) gelöscht werden?$\r$\n$\r$\nDas lässt sich nicht rückgängig machen." /SD IDNO IDNO fertig
  RMDir /r "$LOCALAPPDATA\AgenturApp\data"
  RMDir "$LOCALAPPDATA\AgenturApp"
  fertig:
SectionEnd
