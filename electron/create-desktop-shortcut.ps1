$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut("C:\Users\admin\Desktop\SmartPOS.lnk")
$shortcut.TargetPath = "C:\Users\admin\Desktop\SmartPOS-Desktop-App\SmartPOS.exe"
$shortcut.WorkingDirectory = "C:\Users\admin\Desktop\SmartPOS-Desktop-App"
$shortcut.IconLocation = "C:\Users\admin\Desktop\SmartPOS-Desktop-App\resources\app\icon.ico"
$shortcut.Description = "Smart POS Enterprise Live Client"
$shortcut.Save()
Write-Host ">>> Shortcut created at C:\Users\admin\Desktop\SmartPOS.lnk"
