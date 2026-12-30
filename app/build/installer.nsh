!macro customInstall
  ; iPhone cần gọi được vào máy này. Chỉ mở cho máy cùng mạng nội bộ, chỉ cho đúng chương trình nhận hình.
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kin Man"'
  Pop $0
  nsExec::Exec 'netsh advfirewall firewall add rule name="Kin Man" dir=in action=allow profile=any remoteip=localsubnet program="$INSTDIR\resources\engine\bin\kinman-engine.exe"'
  Pop $0
!macroend
!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kin Man"'
  Pop $0
!macroend
