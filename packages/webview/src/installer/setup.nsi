; The installer for Windows. setup.ts writes in front of it what differs from app to app:
;   NAME, ID, VERSION, NUMBERS, MAKER, PROGRAM and HELPER (its files), LINK (a file name), OUT
;   ICON, LICENSE, PICTURE, WELCOME, CHOICES: only where the app has them
;   PUT_FILES, REMOVE_FILES, ADD_KINDS, ADD_FILE_MENU, REMOVE_KINDS, ADD_LINKS and FORGET, which are macros
Unicode true
ManifestDPIAware true
!include MUI2.nsh
!include LogicLib.nsh
!include nsDialogs.nsh
!include FileFunc.nsh

Name "${NAME}" "${NAME_IN_WINDOW}"
OutFile "${OUT}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${NUMBERS}"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey FileDescription "${NAME}"
VIAddVersionKey CompanyName "${MAKER}"
VIAddVersionKey LegalCopyright "${MAKER}"
!define LISTED "Software\Microsoft\Windows\CurrentVersion\Uninstall\${ID}"
!define OWN "Software\Classes\${ID}"
; What is written there comes into the menu of all such files, whichever app opens them
!define FILE_MENU "Software\Classes\SystemFileAssociations"

; "me" or "all": for whom it is installed
Var scope
; From the command line, and not to be asked
Var isScopeGiven
Var given
; Where the app is already, and what its program is called there
Var before
Var program
; Where it goes when nobody chooses
Var usual
Var wrong
; Begun by the app itself, which ends (/UPDATE), and is to open again (/REOPEN)
Var isUpdate
Var reopens
!ifdef CHOICES
  Var forMe
  Var forAll
!endif

; --- The pages ---
!ifdef ICON
  !define MUI_ICON "${ICON}"
  !define MUI_UNICON "${ICON}"
!endif
!ifdef PICTURE
  !define MUI_WELCOMEFINISHPAGE_BITMAP "${PICTURE}"
  !define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH AspectFitHeight
!endif
!ifdef PICTURE | WELCOME
  !ifdef WELCOME
    !define MUI_WELCOMEPAGE_TEXT "${WELCOME}"
  !endif
  !define MUI_PAGE_CUSTOMFUNCTION_PRE skipWhenGiven
  !insertmacro MUI_PAGE_WELCOME
!endif
!ifdef CHOICES
  Page custom askForWhom leaveForWhom
!endif
!ifdef LICENSE
  !insertmacro MUI_PAGE_LICENSE "${LICENSE}"
!endif
!ifdef CHOICES
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE leaveFolder
  !insertmacro MUI_PAGE_DIRECTORY
!endif
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION openApp
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_FINISHPAGE_SHOWREADME_TEXT "$(desktop)"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION putOnDesktop
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English
!insertmacro MUI_LANGUAGE Japanese
!insertmacro MUI_LANGUAGE SimpChinese

!macro SAY id english japanese chinese
  LangString ${id} ${LANG_ENGLISH} "${english}"
  LangString ${id} ${LANG_JAPANESE} "${japanese}"
  LangString ${id} ${LANG_SIMPCHINESE} "${chinese}"
!macroend
!insertmacro SAY isOpen "The app is open. Close it, and try again." "アプリが開いています。閉じてから、もう一度お試しください。" "应用正在运行。请先关闭，然后重试。"
!insertmacro SAY desktop "Put a shortcut on the desktop" "デスクトップにショートカットを作る" "创建桌面快捷方式"
!insertmacro SAY isWrong "The app cannot be put into this folder. Choose another one." "このフォルダーには入れられません。別のフォルダーを選んでください。" "无法安装到此文件夹。请选择其他文件夹。"
!ifdef CHOICES
  !insertmacro SAY forWhom "Who is it for?" "だれが使いますか" "谁将使用此应用？"
  !insertmacro SAY forWhomMore "Choose who can use the app on this computer." "このパソコンでアプリを使う人を選んでください。" "请选择此电脑上可以使用该应用的用户。"
  !insertmacro SAY onlyMe "Only for me" "自分だけ" "仅限我自己"
  !insertmacro SAY everyone "For everyone who uses this computer (an administrator has to allow it)" "このパソコンを使う全員（管理者の許可が要ります）" "此电脑的所有用户（需要管理员许可）"
!endif

; --- For whom, and where ---
!macro USE_SCOPE
  ${If} $scope == "all"
    SetShellVarContext all
  ${Else}
    SetShellVarContext current
  ${EndIf}
!macroend

Function place
  !insertmacro USE_SCOPE
  ReadRegStr $before SHCTX "${LISTED}" InstallLocation
  ReadRegStr $program SHCTX "${LISTED}" DisplayIcon
  ${IfNot} ${FileExists} "$before\uninstall.exe"
    StrCpy $before ""
    StrCpy $program ""
  ${EndIf}
  ${If} $scope == "all"
    StrCpy $usual "$PROGRAMFILES64\${ID}"
  ${Else}
    StrCpy $usual "$LOCALAPPDATA\Programs\${ID}"
  ${EndIf}
  ${If} $given != ""
    StrCpy $INSTDIR $given
  ${ElseIf} $before != ""
    ; A new version takes the place of the old one
    StrCpy $INSTDIR $before
  ${Else}
    StrCpy $INSTDIR $usual
  ${EndIf}
FunctionEnd

; Opens the app again after an update, the old one too when the new one could not be put in
Function reopen
  ${If} $reopens == "yes"
  ${AndIf} ${FileExists} "$program"
    ${If} $scope == "all"
      ; By the desktop, for the app is not to be an administrator when this is
      Exec '"$WINDIR\explorer.exe" "$program"'
    ${Else}
      Exec '"$program"'
    ${EndIf}
  ${EndIf}
FunctionEnd

; Begins anew as an administrator. It comes back only when nobody allowed that
!macro ELEVATE file arguments
  UserInfo::GetAccountType
  Pop $0
  ${If} $0 != "Admin"
    StrCpy $1 "${arguments}"
    ${If} ${Silent}
      StrCpy $1 "/S $1"
    ${EndIf}
    ${If} $isUpdate == "yes"
      StrCpy $1 "/UPDATE $1"
    ${EndIf}
    ${If} $reopens == "yes"
      StrCpy $1 "/REOPEN $1"
    ${EndIf}
    ClearErrors
    ExecShell "runas" "${file}" $1
    ${IfNot} ${Errors}
      SetErrorLevel 0
      Quit
    ${EndIf}
  ${EndIf}
!macroend
Function elevate
  ${If} $given == ""
    !insertmacro ELEVATE "$EXEPATH" "/ALLUSERS"
  ${Else}
    !insertmacro ELEVATE "$EXEPATH" "/ALLUSERS /D=$given"
  ${EndIf}
FunctionEnd

Function .onInit
  SetRegView 64
  !ifdef CHOICES
    ; From /D=, which is for whoever installs without the windows
    StrCpy $given $INSTDIR
  !endif
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/UPDATE" $1
  ${IfNot} ${Errors}
    StrCpy $isUpdate "yes"
  ${EndIf}
  ClearErrors
  ${GetOptions} $0 "/REOPEN" $1
  ${IfNot} ${Errors}
    StrCpy $reopens "yes"
  ${EndIf}
  StrCpy $scope "me"
  ReadRegStr $1 HKCU "${LISTED}" InstallLocation
  ReadRegStr $2 HKLM "${LISTED}" InstallLocation
  ${If} $1 == ""
  ${AndIf} $2 != ""
    StrCpy $scope "all"
  ${EndIf}
  !ifdef CHOICES
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/CURRENTUSER" $1
    ${IfNot} ${Errors}
      StrCpy $scope "me"
      StrCpy $isScopeGiven "yes"
    ${EndIf}
    ClearErrors
    ${GetOptions} $0 "/ALLUSERS" $1
    ${IfNot} ${Errors}
      StrCpy $scope "all"
      StrCpy $isScopeGiven "yes"
    ${EndIf}
    ${If} ${Silent}
      StrCpy $isScopeGiven "yes"
    ${EndIf}
  !else
    StrCpy $given ""
    StrCpy $isScopeGiven "yes"
  !endif
  Call place
  ${If} $isScopeGiven == "yes"
  ${AndIf} $scope == "all"
    Call elevate
    UserInfo::GetAccountType
    Pop $0
    ${If} $0 != "Admin"
      Call reopen
      SetErrorLevel 4
      Quit
    ${EndIf}
  ${EndIf}
FunctionEnd

!ifdef PICTURE | WELCOME
  Function skipWhenGiven
    !ifdef CHOICES
      ${If} $isScopeGiven == "yes"
        Abort
      ${EndIf}
    !endif
  FunctionEnd
!endif

!ifdef CHOICES
  Function askForWhom
    ${If} $isScopeGiven == "yes"
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$(forWhom)" "$(forWhomMore)"
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateRadioButton} 0 10u 100% 12u "$(onlyMe)"
    Pop $forMe
    ${NSD_CreateRadioButton} 0 30u 100% 12u "$(everyone)"
    Pop $forAll
    ${If} $scope == "all"
      ${NSD_Check} $forAll
    ${Else}
      ${NSD_Check} $forMe
    ${EndIf}
    nsDialogs::Show
  FunctionEnd
  Function leaveForWhom
    ${NSD_GetState} $forAll $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $scope "all"
      Call elevate
      UserInfo::GetAccountType
      Pop $0
      ${If} $0 != "Admin"
        ; Nobody allowed it, so one can choose again
        Abort
      ${EndIf}
    ${Else}
      StrCpy $scope "me"
    ${EndIf}
    Call place
  FunctionEnd
  Function leaveFolder
    Call settle
    ${If} $wrong != ""
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(isWrong)"
      Abort
    ${EndIf}
  FunctionEnd
!endif

; $R0 is "yes" when nothing is in the folder, or when there is none
Function isEmpty
  StrCpy $R0 "yes"
  FindFirst $0 $1 "$INSTDIR\*.*"
  ${DoWhile} $1 != ""
    ${If} $1 != "."
    ${AndIf} $1 != ".."
      StrCpy $R0 "no"
      ${ExitDo}
    ${EndIf}
    FindNext $0 $1
  ${Loop}
  FindClose $0
FunctionEnd

; The app gets a folder with nothing else in it, for what lies there is removed with a new version. $wrong says that this cannot be
Function settle
  StrCpy $wrong ""
  ${If} $INSTDIR != $before
  ${AndIf} $INSTDIR != $usual
    Call isEmpty
    ${If} $R0 == "no"
      StrCpy $INSTDIR "$INSTDIR\${ID}"
      Call isEmpty
      ${If} $R0 == "no"
      ${AndIf} $INSTDIR != $before
        StrCpy $wrong "yes"
        Return
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $R1 "there"
  ${IfNot} ${FileExists} "$INSTDIR\*.*"
    StrCpy $R1 "new"
  ${EndIf}
  ClearErrors
  CreateDirectory $INSTDIR
  GetTempFileName $0 $INSTDIR
  ${If} ${Errors}
    StrCpy $wrong "yes"
    Return
  ${EndIf}
  Delete $0
  ${If} $R1 == "new"
    ; It may still be that nothing is installed
    RMDir $INSTDIR
  ${EndIf}
FunctionEnd

; --- Installing ---
; Removes the program, or says that it is open
!macro FREE file
  ${If} "${file}" != ""
  ${AndIf} ${FileExists} "${file}"
    ClearErrors
    Delete "${file}"
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONSTOP "$(isOpen)" /SD IDOK
      !ifndef __UNINSTALL__
        Call reopen
      !endif
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
!macroend
; Only what was put there, so that all else in the folder stays
!macro REMOVE
  RMDir /r "$INSTDIR\page"
  !insertmacro REMOVE_FILES
  Delete "$INSTDIR\uninstall.exe"
  RMDir $INSTDIR
!macroend
; Takes the app out of the menu of all files. An older version may have had other entries, so this looks at every kind
!macro REMOVE_FILE_MENU
  StrCpy $0 0
  ${Do}
    EnumRegKey $1 SHCTX "${FILE_MENU}" $0
    ${If} $1 == ""
      ${ExitDo}
    ${EndIf}
    ${For} $2 0 15
      DeleteRegKey SHCTX "${FILE_MENU}\$1\shell\${ID}.$2"
    ${Next}
    DeleteRegKey /ifempty SHCTX "${FILE_MENU}\$1\shell"
    DeleteRegKey /ifempty SHCTX "${FILE_MENU}\$1"
    ; Another one is in its place when it is gone
    EnumRegKey $2 SHCTX "${FILE_MENU}" $0
    ${If} $1 == $2
      IntOp $0 $0 + 1
    ${EndIf}
  ${Loop}
!macroend
; Windows is told that the kinds of files have changed
!macro TELL
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

; Its links are opened with the app, and it is written down which they are
!macro ADD_LINK scheme
  WriteRegStr SHCTX "Software\Classes\${scheme}" "" "URL:${NAME}"
  WriteRegStr SHCTX "Software\Classes\${scheme}" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\${scheme}\shell\open\command" "" '"$INSTDIR\${PROGRAM}" --link "%1"'
  WriteRegStr SHCTX "${OWN}\Links" "${scheme}" ""
!macroend
; Also those that only the version before had. What another app has taken since stays with that one
!macro REMOVE_LINKS opener
  ${Do}
    ClearErrors
    EnumRegValue $0 SHCTX "${OWN}\Links" 0
    ${If} ${Errors}
    ${OrIf} $0 == ""
      ${ExitDo}
    ${EndIf}
    ReadRegStr $1 SHCTX "Software\Classes\$0\shell\open\command" ""
    ${If} $1 == '"${opener}" --link "%1"'
      DeleteRegKey SHCTX "Software\Classes\$0"
    ${EndIf}
    ClearErrors
    DeleteRegValue SHCTX "${OWN}\Links" $0
    ${If} ${Errors}
      ${ExitDo}
    ${EndIf}
  ${Loop}
!macroend

; The app that began this one still ends. It goes on when that takes too long, as after another window that stays open, and then finds the
; program in use
Function waitUntilFree
  ${If} $isUpdate != "yes"
  ${OrIfNot} ${FileExists} "$program"
    Return
  ${EndIf}
  StrCpy $R2 0
  ${Do}
    ClearErrors
    ; Windows lets nobody write to a program that runs
    FileOpen $R3 "$program" a
    ${IfNot} ${Errors}
      FileClose $R3
      Return
    ${EndIf}
    Sleep 250
    IntOp $R2 $R2 + 1
  ${LoopUntil} $R2 >= 120
FunctionEnd

Section
  !insertmacro USE_SCOPE
  Call settle
  ${If} $wrong != ""
    MessageBox MB_OK|MB_ICONSTOP "$(isWrong)" /SD IDOK
    Call reopen
    SetErrorLevel 3
    Quit
  ${EndIf}
  Call waitUntilFree
  !insertmacro FREE $program
  !insertmacro FREE "$INSTDIR\${PROGRAM}"
  !insertmacro FREE "$INSTDIR\${HELPER}"
  ${If} $before != ""
  ${AndIf} $before != $INSTDIR
    ; Another place was chosen than the one it had
    Push $INSTDIR
    StrCpy $INSTDIR $before
    !insertmacro REMOVE
    Pop $INSTDIR
  ${EndIf}
  ; The app may have had another name
  ReadRegStr $0 SHCTX "${LISTED}" StartMenu
  ${If} $0 != ""
    Delete $0
  ${EndIf}
  RMDir /r "$INSTDIR\page"
  SetOutPath $INSTDIR
  !insertmacro PUT_FILES
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${LINK}" "$INSTDIR\${PROGRAM}"
  WriteRegStr SHCTX "${LISTED}" StartMenu "$SMPROGRAMS\${LINK}"
  ReadRegStr $0 SHCTX "${LISTED}" Desktop
  ${If} $0 != ""
  ${AndIf} ${FileExists} $0
    Delete $0
    Call putOnDesktop
  ${EndIf}
  WriteRegStr SHCTX "${LISTED}" DisplayName "${NAME}"
  WriteRegStr SHCTX "${LISTED}" DisplayVersion "${VERSION}"
  WriteRegStr SHCTX "${LISTED}" Publisher "${MAKER}"
  WriteRegStr SHCTX "${LISTED}" DisplayIcon "$INSTDIR\${PROGRAM}"
  WriteRegStr SHCTX "${LISTED}" InstallLocation $INSTDIR
  WriteRegStr SHCTX "${LISTED}" UninstallString '"$INSTDIR\uninstall.exe"'
  WriteRegStr SHCTX "${LISTED}" QuietUninstallString '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD SHCTX "${LISTED}" NoModify 1
  WriteRegDWORD SHCTX "${LISTED}" NoRepair 1
  SectionGetSize 0 $0
  WriteRegDWORD SHCTX "${LISTED}" EstimatedSize $0
  ; Offered for the files, and nothing is taken away from another app
  WriteRegStr SHCTX "${OWN}" "" "${NAME}"
  WriteRegStr SHCTX "${OWN}\DefaultIcon" "" "$INSTDIR\${PROGRAM},0"
  WriteRegStr SHCTX "${OWN}\shell\open\command" "" '"$INSTDIR\${PROGRAM}" "%1"'
  !insertmacro ADD_KINDS
  !insertmacro REMOVE_LINKS $program
  !insertmacro ADD_LINKS
  !insertmacro REMOVE_FILE_MENU
  !insertmacro ADD_FILE_MENU
  !insertmacro TELL
  StrCpy $program "$INSTDIR\${PROGRAM}"
  Call reopen
SectionEnd

Function putOnDesktop
  !insertmacro USE_SCOPE
  SetOutPath $INSTDIR
  CreateShortcut "$DESKTOP\${LINK}" "$INSTDIR\${PROGRAM}"
  WriteRegStr SHCTX "${LISTED}" Desktop "$DESKTOP\${LINK}"
FunctionEnd
; Opened by the desktop, for the app is not to be an administrator when this is
Function openApp
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${PROGRAM}"'
FunctionEnd

; --- Removing ---
Function un.onInit
  SetRegView 64
  ; Whoever copied this program elsewhere does not lose what is there
  GetFullPathName /SHORT $R0 $INSTDIR
  ReadRegStr $0 HKLM "${LISTED}" InstallLocation
  GetFullPathName /SHORT $0 $0
  ReadRegStr $1 HKCU "${LISTED}" InstallLocation
  GetFullPathName /SHORT $1 $1
  ${If} $R0 == $1
    StrCpy $scope "me"
  ${ElseIf} $R0 == $0
    StrCpy $scope "all"
    !insertmacro ELEVATE "$INSTDIR\uninstall.exe" ""
    UserInfo::GetAccountType
    Pop $0
    ${If} $0 != "Admin"
      SetErrorLevel 4
      Quit
    ${EndIf}
  ${Else}
    SetErrorLevel 3
    Quit
  ${EndIf}
  !insertmacro USE_SCOPE
FunctionEnd

Section Uninstall
  !insertmacro USE_SCOPE
  !insertmacro FORGET
  !insertmacro FREE "$INSTDIR\${PROGRAM}"
  !insertmacro FREE "$INSTDIR\${HELPER}"
  ; What the app stored is elsewhere, and stays
  !insertmacro REMOVE
  Delete "$SMPROGRAMS\${LINK}"
  ReadRegStr $0 SHCTX "${LISTED}" Desktop
  ${If} $0 != ""
    Delete $0
  ${EndIf}
  ; The app may have put itself there, to open at the login
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${ID}"
  !insertmacro REMOVE_KINDS
  !insertmacro REMOVE_LINKS "$INSTDIR\${PROGRAM}"
  !insertmacro REMOVE_FILE_MENU
  DeleteRegKey SHCTX "${OWN}"
  DeleteRegKey SHCTX "${LISTED}"
  !insertmacro TELL
SectionEnd
