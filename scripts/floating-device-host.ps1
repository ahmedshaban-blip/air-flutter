param(
    [Parameter(Mandatory = $true)][string]$ScrcpyPath,
    [Parameter(Mandatory = $true)][string]$ScrcpyArgsBase64,
    [Parameter(Mandatory = $true)][string]$AdbPath,
    [Parameter(Mandatory = $true)][string]$DeviceSerial,
    [Parameter(Mandatory = $true)][string]$DeviceName,
    [Parameter(Mandatory = $true)][string]$SkinConfigBase64
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class Win32MirrorHost {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);

    [DllImport("user32.dll")]
    public static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);

    public const int GWL_STYLE = -16;
    public const int WS_CHILD = 0x40000000;
    public const int WS_VISIBLE = 0x10000000;
    public const int WS_POPUP = unchecked((int)0x80000000);
    public const int WS_CAPTION = 0x00C00000;
    public const int WS_THICKFRAME = 0x00040000;
    public const int WM_NCLBUTTONDOWN = 0xA1;
    public const int HTCAPTION = 0x2;
}
"@

$skinJson = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($SkinConfigBase64))
$skin = $skinJson | ConvertFrom-Json
$scrcpyArgsJson = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($ScrcpyArgsBase64))
$scrcpyArgs = @($scrcpyArgsJson | ConvertFrom-Json)

$phoneHeight = 760
$aspect = if ($skin.aspectRatio -gt 0.2) { [double]$skin.aspectRatio } else { 0.4615 }
$phoneWidth = [int][Math]::Round($phoneHeight * $aspect)
$dockWidth = 50
$dockGap = 10
$transparentKey = [System.Drawing.Color]::FromArgb(255, 1, 2, 3)

$form = New-Object System.Windows.Forms.Form
$form.Text = "Air Flutter - $DeviceName"
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.ClientSize = New-Object System.Drawing.Size(($phoneWidth + $dockGap + $dockWidth), $phoneHeight)
$form.BackColor = $transparentKey
$form.TransparencyKey = $transparentKey
$form.TopMost = $true
$form.ShowInTaskbar = $true

$phonePanel = New-Object System.Windows.Forms.Panel
$phonePanel.Location = New-Object System.Drawing.Point(0, 0)
$phonePanel.Size = New-Object System.Drawing.Size($phoneWidth, $phoneHeight)
$phonePanel.BackColor = [System.Drawing.ColorTranslator]::FromHtml($skin.frameColor)
$form.Controls.Add($phonePanel)

$hasRealImage = $skin.imagePath -and (Test-Path $skin.imagePath)
if ($hasRealImage) {
    $phonePanel.BackColor = $transparentKey
    $phonePanel.BackgroundImage = [System.Drawing.Image]::FromFile($skin.imagePath)
    $phonePanel.BackgroundImageLayout = [System.Windows.Forms.ImageLayout]::Stretch
}

$sx = [int][Math]::Round($phoneWidth * [double]$skin.screenRect.x)
$sy = [int][Math]::Round($phoneHeight * [double]$skin.screenRect.y)
$sw = [int][Math]::Round($phoneWidth * [double]$skin.screenRect.width)
$sh = [int][Math]::Round($phoneHeight * [double]$skin.screenRect.height)

$screenHost = New-Object System.Windows.Forms.Panel
$screenHost.Location = New-Object System.Drawing.Point($sx, $sy)
$screenHost.Size = New-Object System.Drawing.Size($sw, $sh)
$screenHost.BackColor = [System.Drawing.Color]::Black
$phonePanel.Controls.Add($screenHost)

$dragHandler = {
    param($sender, $e)
    if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
        [Win32MirrorHost]::ReleaseCapture() | Out-Null
        [Win32MirrorHost]::SendMessage($form.Handle, [Win32MirrorHost]::WM_NCLBUTTONDOWN, [Win32MirrorHost]::HTCAPTION, 0) | Out-Null
    }
}
$phonePanel.Add_MouseDown($dragHandler)

# Floating hardware controls dock next to the device frame
$dock = New-Object System.Windows.Forms.FlowLayoutPanel
$dock.Location = New-Object System.Drawing.Point(($phoneWidth + $dockGap), 80)
$dock.Size = New-Object System.Drawing.Size($dockWidth, 430)
$dock.FlowDirection = [System.Windows.Forms.FlowDirection]::TopDown
$dock.WrapContents = $false
$dock.BackColor = [System.Drawing.Color]::FromArgb(255, 23, 26, 33)
$dock.Padding = New-Object System.Windows.Forms.Padding(5, 8, 5, 8)
$form.Controls.Add($dock)

function Invoke-AdbKey([string]$keycode) {
    Start-Process -FilePath $AdbPath -ArgumentList @("-s", $DeviceSerial, "shell", "input", "keyevent", $keycode) -WindowStyle Hidden
}

function Add-DockButton([string]$label, [string]$tooltip, [scriptblock]$onClick, [bool]$isDanger = $false) {
    $btn = New-Object System.Windows.Forms.Button
    $btn.Text = $label
    $btn.Size = New-Object System.Drawing.Size(38, 36)
    $btn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $btn.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(255, 42, 48, 60)
    $btn.BackColor = if ($isDanger) { [System.Drawing.Color]::FromArgb(255, 127, 29, 29) } else { [System.Drawing.Color]::FromArgb(255, 34, 39, 51) }
    $btn.ForeColor = [System.Drawing.Color]::White
    $btn.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
    $btn.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, 6)
    $btn.Add_Click($onClick)
    $tip = New-Object System.Windows.Forms.ToolTip
    $tip.SetToolTip($btn, $tooltip)
    $dock.Controls.Add($btn)
    return $btn
}

Add-DockButton "V+" "Volume Up" { Invoke-AdbKey "24" } | Out-Null
Add-DockButton "V-" "Volume Down" { Invoke-AdbKey "25" } | Out-Null
Add-DockButton "M" "Mute / Unmute" { Invoke-AdbKey "164" } | Out-Null
Add-DockButton "PWR" "Power / Screen" { Invoke-AdbKey "26" } | Out-Null
Add-DockButton "<" "Back" { Invoke-AdbKey "4" } | Out-Null
Add-DockButton "O" "Home" { Invoke-AdbKey "3" } | Out-Null
Add-DockButton "[]" "Recents" { Invoke-AdbKey "187" } | Out-Null
$pinBtn = Add-DockButton "PIN" "Toggle Always on Top" {
    $form.TopMost = -not $form.TopMost
    $pinBtn.BackColor = if ($form.TopMost) { [System.Drawing.Color]::FromArgb(255, 14, 116, 144) } else { [System.Drawing.Color]::FromArgb(255, 34, 39, 51) }
}
$pinBtn.BackColor = [System.Drawing.Color]::FromArgb(255, 14, 116, 144)
Add-DockButton "X" "Close Mirroring" { $form.Close() } $true | Out-Null

# Start borderless scrcpy and reparent into the phone screen panel
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $ScrcpyPath
$psi.Arguments = ($scrcpyArgs | ForEach-Object { if ($_ -match '\s') { "`"$_`"" } else { $_ } }) -join ' '
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.EnvironmentVariables["ADB"] = $AdbPath

$scrcpyProc = [System.Diagnostics.Process]::Start($psi)

$attachTimer = New-Object System.Windows.Forms.Timer
$attachTimer.Interval = 150
$script:attached = $false
$script:attempts = 0
$attachTimer.Add_Tick({
    $script:attempts++
    if ($scrcpyProc.HasExited) {
        $attachTimer.Stop()
        $form.Close()
        return
    }
    if (-not $script:attached) {
        $scrcpyProc.Refresh()
        if ($scrcpyProc.MainWindowHandle -ne [IntPtr]::Zero) {
            $hwnd = $scrcpyProc.MainWindowHandle
            $style = [Win32MirrorHost]::GetWindowLong($hwnd, [Win32MirrorHost]::GWL_STYLE)
            $style = ($style -band (-bnot ([Win32MirrorHost]::WS_POPUP -bor [Win32MirrorHost]::WS_CAPTION -bor [Win32MirrorHost]::WS_THICKFRAME))) -bor [Win32MirrorHost]::WS_CHILD -bor [Win32MirrorHost]::WS_VISIBLE
            [Win32MirrorHost]::SetWindowLong($hwnd, [Win32MirrorHost]::GWL_STYLE, $style) | Out-Null
            [Win32MirrorHost]::SetParent($hwnd, $screenHost.Handle) | Out-Null
            [Win32MirrorHost]::MoveWindow($hwnd, 0, 0, $screenHost.Width, $screenHost.Height, $true) | Out-Null
            $script:attached = $true
        } elseif ($script:attempts -gt 80) {
            $attachTimer.Stop()
        }
    }
})
$attachTimer.Start()

$form.Add_FormClosing({
    $attachTimer.Stop()
    if ($scrcpyProc -and -not $scrcpyProc.HasExited) {
        try { $scrcpyProc.Kill() } catch {}
    }
})

[System.Windows.Forms.Application]::Run($form)
