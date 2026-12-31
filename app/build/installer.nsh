; Đã cài rồi thì ghi đè đúng thư mục cũ, không hỏi lại. Chỉ lần cài đầu mới cho chọn thư mục.
; $perMachineInstallationFolder do bộ cài đọc từ registry trong .onInit.
!macro customWelcomePage
  !include StrContains.nsh
  Function kmDirPre
    ${if} $perMachineInstallationFolder != ""
      ${if} ${FileExists} "$perMachineInstallationFolder\${APP_EXECUTABLE_FILENAME}"
      ${orIf} ${FileExists} "$perMachineInstallationFolder\Kin Man.exe"     ; tên cho tới bản 0.3.0
        Abort
      ${endIf}
    ${endIf}
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_PRE kmDirPre
  !insertmacro MUI_PAGE_DIRECTORY
!macroend

!macro customPageAfterChangeDir
  ; chọn "D:\App" thì cài vào "D:\App\Brimcast", để lúc gỡ không xoá nhầm thứ khác
  Function kmFilesPre
    ${if} $INSTDIR != $perMachineInstallationFolder
      ${StrContains} $0 "${APP_FILENAME}" $INSTDIR
      ${if} $0 == ""
        StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
      ${endIf}
    ${endIf}
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_PRE kmFilesPre
!macroend

!macro customInstall
  ; iPhone cần gọi được vào máy này. Chỉ mở cho máy cùng mạng nội bộ, chỉ cho đúng chương trình nhận hình.
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kin Man"'
  Pop $0
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Brimcast"'
  Pop $0
  nsExec::Exec 'netsh advfirewall firewall add rule name="Brimcast" dir=in action=allow profile=any remoteip=localsubnet program="$INSTDIR\resources\engine\bin\brimcast-engine.exe"'
  Pop $0
!macroend
!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Brimcast"'
  Pop $0
!macroend
