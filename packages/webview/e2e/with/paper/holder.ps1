# Another app that keeps the clipboard to itself, until it is stopped.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace Own -Name Board -MemberDefinition '[DllImport("user32.dll")] public static extern bool OpenClipboard(System.IntPtr window);'
$window = New-Object System.Windows.Forms.Form
[Own.Board]::OpenClipboard($window.Handle)
Start-Sleep -Seconds 60
