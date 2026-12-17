param(
    [Parameter(Mandatory = $true)][string]$ScrcpyPath,
    [Parameter(Mandatory = $true)][string]$ScrcpyArgsBase64,
    [Parameter(Mandatory = $true)][string]$AdbPath,
    [Parameter(Mandatory = $true)][string]$DeviceSerial,
    [Parameter(Mandatory = $true)][string]$DeviceName,
    [Parameter(Mandatory = $true)][string]$SkinConfigBase64,
    [Parameter(Mandatory = $true)][string]$WindowMatchTitle
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class Win32MirrorHost {
    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll")]
    public static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);

    [DllImport("gdi32.dll", SetLastError = true)]
    public static extern IntPtr CreateRoundRectRgn(int nLeftRect, int nTopRect, int nRightRect, int nBottomRect, int nWidthEllipse, int nHeightEllipse);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);

    public const int GWL_STYLE = -16;
    public const int WS_CHILD = 0x40000000;
    public const int WS_VISIBLE = 0x10000000;
    public const int WS_POPUP = unchecked((int)0x80000000);
    public const int WS_CAPTION = 0x00C00000;
    public const int WS_THICKFRAME = 0x00040000;
    public const int WM_NCLBUTTONDOWN = 0xA1;
    public const int HTCAPTION = 0x2;
    public const uint SWP_FRAMECHANGED = 0x0020;
    public const uint SWP_NOZORDER = 0x0004;
}
"@

$skinJson = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($SkinConfigBase64))
$skin = ConvertFrom-Json -InputObject $skinJson
$scrcpyArgsJson = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($ScrcpyArgsBase64))
$parsedScrcpyArgs = ConvertFrom-Json -InputObject $scrcpyArgsJson

$phoneHeight = 760
$aspect = if ($skin.aspectRatio -gt 0.2) { [double]$skin.aspectRatio } else { 0.4615 }
$phoneWidth = [int][Math]::Round($phoneHeight * $aspect)
$dockWidth = 54
$dockGap = 6
$topBarHeight = 26

$formBg = [System.Drawing.Color]::FromArgb(255, 18, 20, 26)
$frameBg = [System.Drawing.ColorTranslator]::FromHtml($skin.frameColor)

# Note: Avoid Form.TransparencyKey (WS_EX_LAYERED) because it conflicts with
# hardware-accelerated SDL2/Direct3D child windows reparented via SetParent.
$form = New-Object System.Windows.Forms.Form
$form.Text = "Air Flutter - $DeviceName"
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.ClientSize = New-Object System.Drawing.Size(($phoneWidth + $dockGap + $dockWidth), ($phoneHeight + $topBarHeight))
$form.BackColor = $formBg
$form.TopMost = $true
$form.ShowInTaskbar = $true

# Apply clean rounded corners to the outer window without WS_EX_LAYERED
$form.Add_Shown({
    $rgn = [Win32MirrorHost]::CreateRoundRectRgn(0, 0, $form.Width + 1, $form.Height + 1, 24, 24)
    [Win32MirrorHost]::SetWindowRgn($form.Handle, $rgn, $true) | Out-Null
})

# Drag handle bar at top so moving the floating device is always effortless
$dragBar = New-Object System.Windows.Forms.Panel
$dragBar.Location = New-Object System.Drawing.Point(0, 0)
$dragBar.Size = New-Object System.Drawing.Size(($phoneWidth + $dockGap + $dockWidth), $topBarHeight)
$dragBar.BackColor = [System.Drawing.Color]::FromArgb(255, 24, 27, 35)
$form.Controls.Add($dragBar)

$titleLabel = New-Object System.Windows.Forms.Label
$titleLabel.Text = "$DeviceName  ·  $($skin.label)"
$titleLabel.ForeColor = [System.Drawing.Color]::FromArgb(255, 180, 190, 205)
$titleLabel.Font = New-Object System.Drawing.Font("Segoe UI", 8.5, [System.Drawing.FontStyle]::Regular)
$titleLabel.AutoSize = $false
$titleLabel.Size = New-Object System.Drawing.Size(($phoneWidth + $dockGap + $dockWidth - 16), $topBarHeight)
$titleLabel.Location = New-Object System.Drawing.Point(10, 0)
$titleLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleLeft
$dragBar.Controls.Add($titleLabel)

$dragHandler = {
    param($sender, $e)
    if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
        [Win32MirrorHost]::ReleaseCapture() | Out-Null
        [Win32MirrorHost]::SendMessage($form.Handle, [Win32MirrorHost]::WM_NCLBUTTONDOWN, [Win32MirrorHost]::HTCAPTION, 0) | Out-Null
    }
}
$dragBar.Add_MouseDown($dragHandler)
$titleLabel.Add_MouseDown($dragHandler)

$phonePanel = New-Object System.Windows.Forms.Panel
$phonePanel.Location = New-Object System.Drawing.Point(0, $topBarHeight)
$phonePanel.Size = New-Object System.Drawing.Size($phoneWidth, $phoneHeight)
$phonePanel.BackColor = $frameBg
$phonePanel.Add_MouseDown($dragHandler)
$form.Controls.Add($phonePanel)

$hasRealImage = $skin.imagePath -and (Test-Path $skin.imagePath)
if ($hasRealImage) {
    $phonePanel.BackgroundImage = [System.Drawing.Image]::FromFile($skin.imagePath)
    $phonePanel.BackgroundImageLayout = [System.Windows.Forms.ImageLayout]::Stretch
    $sx = [int][Math]::Round($phoneWidth * [double]$skin.screenRect.x)
    $sy = [int][Math]::Round($phoneHeight * [double]$skin.screenRect.y)
    $sw = [int][Math]::Round($phoneWidth * [double]$skin.screenRect.width)
    $sh = [int][Math]::Round($phoneHeight * [double]$skin.screenRect.height)
} else {
    $bezel = 10
    $sx = $bezel
    $sy = $bezel
    $sw = $phoneWidth - ($bezel * 2)
    $sh = $phoneHeight - ($bezel * 2)
}

$screenHost = New-Object System.Windows.Forms.Panel
$screenHost.Location = New-Object System.Drawing.Point($sx, $sy)
$screenHost.Size = New-Object System.Drawing.Size($sw, $sh)
$screenHost.BackColor = [System.Drawing.Color]::Black
$phonePanel.Controls.Add($screenHost)

$statusLabel = New-Object System.Windows.Forms.Label
$statusLabel.Text = "Starting scrcpy..."
$statusLabel.ForeColor = [System.Drawing.Color]::FromArgb(255, 180, 190, 205)
$statusLabel.BackColor = [System.Drawing.Color]::Black
$statusLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$statusLabel.Dock = [System.Windows.Forms.DockStyle]::Fill
$statusLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$statusLabel.Padding = New-Object System.Windows.Forms.Padding(12)
$screenHost.Controls.Add($statusLabel)

# Floating hardware controls dock next to the device frame
$dock = New-Object System.Windows.Forms.FlowLayoutPanel
$dock.Location = New-Object System.Drawing.Point(($phoneWidth + $dockGap), ($topBarHeight + 48))
$dock.Size = New-Object System.Drawing.Size($dockWidth, 430)
$dock.FlowDirection = [System.Windows.Forms.FlowDirection]::TopDown
$dock.WrapContents = $false
$dock.BackColor = [System.Drawing.Color]::FromArgb(255, 23, 26, 33)
$dock.Padding = New-Object System.Windows.Forms.Padding(6, 8, 6, 8)
$form.Controls.Add($dock)

function Invoke-AdbKey([string]$keycode) {
    Start-Process -FilePath $AdbPath -ArgumentList @("-s", $DeviceSerial, "shell", "input", "keyevent", $keycode) -WindowStyle Hidden
}

function Add-DockButton([string]$label, [string]$tooltip, [scriptblock]$onClick, [bool]$isDanger = $false) {
    $btn = New-Object System.Windows.Forms.Button
    $btn.Text = $label
    $btn.Size = New-Object System.Drawing.Size(40, 36)
    $btn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $btn.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(255, 42, 48, 60)
    $btn.BackColor = if ($isDanger) { [System.Drawing.Color]::FromArgb(255, 127, 29, 29) } else { [System.Drawing.Color]::FromArgb(255, 34, 39, 51) }
    $btn.ForeColor = [System.Drawing.Color]::White
    $btn.Font = New-Object System.Drawing.Font("Segoe UI", 8.5, [System.Drawing.FontStyle]::Bold)
    $btn.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, 6)
    $btn.Add_Click($onClick)
    $tip = New-Object System.Windows.Forms.ToolTip
    $tip.SetToolTip($btn, $tooltip)
    $dock.Controls.Add($btn)
    return $btn
}

Add-DockButton "V+" "Volume Up" { Invoke-AdbKey "24" } | Out-Null
Add-DockButton "V-" "Volume Down" { Invoke-AdbKey "25" } | Out-Null
Add-DockButton "MUTE" "Mute / Unmute" { Invoke-AdbKey "164" } | Out-Null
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

# Flatten JSON array safely (PowerShell 5.1 ConvertFrom-Json wraps arrays in a single pipeline object)
$launchArgs = [System.Collections.Generic.List[string]]::new()
foreach ($entry in $parsedScrcpyArgs) {
    if ($entry -is [System.Array]) {
        foreach ($item in $entry) {
            if ($null -ne $item) { $launchArgs.Add([string]$item) }
        }
    } elseif ($null -ne $entry) {
        $launchArgs.Add([string]$entry)
    }
}
$launchArgs.Add("--window-width")
$launchArgs.Add([string]$sw)
$launchArgs.Add("--window-height")
$launchArgs.Add([string]$sh)

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $ScrcpyPath
$psi.Arguments = ($launchArgs | ForEach-Object {
    $s = [string]$_
    if ($s -match '[\s"]') {
        '"' + ($s -replace '"', '\"') + '"'
    } else {
        $s
    }
}) -join ' '
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.RedirectStandardError = $true
$psi.EnvironmentVariables["ADB"] = $AdbPath
if ($ScrcpyPath -match '[\\/]') {
    $scrcpyDir = Split-Path -Parent $ScrcpyPath
    if ($scrcpyDir -and (Test-Path $scrcpyDir)) {
        $psi.WorkingDirectory = $scrcpyDir
    }
}

$scrcpyProc = $null
$stderrTask = $null
try {
    $scrcpyProc = [System.Diagnostics.Process]::Start($psi)
    $stderrTask = $scrcpyProc.StandardError.ReadToEndAsync()
} catch {
    $statusLabel.Text = "Failed to start scrcpy:`r`n$($_.Exception.Message)"
}

$attachTimer = New-Object System.Windows.Forms.Timer
$attachTimer.Interval = 150
$script:attachedHwnd = [IntPtr]::Zero
$script:trackedPid = 0
$script:attempts = 0

$attachTimer.Add_Tick({
    $script:attempts++

    # Once attached, keep checking that the embedded scrcpy window still exists
    if ($script:attachedHwnd -ne [IntPtr]::Zero) {
        if (-not [Win32MirrorHost]::IsWindow($script:attachedHwnd)) {
            $attachTimer.Stop()
            $form.Close()
        }
        return
    }

    # Try locating the scrcpy window by unique title first (handles shims & child processes)
    $hwnd = [Win32MirrorHost]::FindWindow($null, $WindowMatchTitle)
    if ($hwnd -eq [IntPtr]::Zero -and $scrcpyProc -and -not $scrcpyProc.HasExited) {
        $scrcpyProc.Refresh()
        if ($scrcpyProc.MainWindowHandle -ne [IntPtr]::Zero) {
            $hwnd = $scrcpyProc.MainWindowHandle
        }
    }

    if ($hwnd -ne [IntPtr]::Zero) {
        $pidOut = [uint32]0
        [Win32MirrorHost]::GetWindowThreadProcessId($hwnd, [ref]$pidOut) | Out-Null
        $script:trackedPid = $pidOut
        $script:attachedHwnd = $hwnd

        $style = [Win32MirrorHost]::GetWindowLong($hwnd, [Win32MirrorHost]::GWL_STYLE)
        $style = ($style -band (-bnot ([Win32MirrorHost]::WS_POPUP -bor [Win32MirrorHost]::WS_CAPTION -bor [Win32MirrorHost]::WS_THICKFRAME))) -bor [Win32MirrorHost]::WS_CHILD -bor [Win32MirrorHost]::WS_VISIBLE
        [Win32MirrorHost]::SetWindowLong($hwnd, [Win32MirrorHost]::GWL_STYLE, $style) | Out-Null
        [Win32MirrorHost]::SetParent($hwnd, $screenHost.Handle) | Out-Null
        [Win32MirrorHost]::SetWindowPos($hwnd, [IntPtr]::Zero, 0, 0, $screenHost.Width, $screenHost.Height, ([Win32MirrorHost]::SWP_FRAMECHANGED -bor [Win32MirrorHost]::SWP_NOZORDER)) | Out-Null
        [Win32MirrorHost]::MoveWindow($hwnd, 0, 0, $screenHost.Width, $screenHost.Height, $true) | Out-Null
        $statusLabel.Visible = $false
        return
    }

    # If scrcpy exited before creating a window, show the real error instead of silently vanishing
    if ($scrcpyProc -and $scrcpyProc.HasExited -and $script:attempts -gt 12) {
        $attachTimer.Stop()
        $errText = ""
        if ($stderrTask -and $stderrTask.IsCompleted) {
            $errText = $stderrTask.Result.Trim()
        }
        if (-not $errText) {
            $errText = "scrcpy exited with code $($scrcpyProc.ExitCode)."
        }
        $statusLabel.ForeColor = [System.Drawing.Color]::FromArgb(255, 252, 165, 165)
        $statusLabel.Text = "scrcpy failed to attach:`r`n$errText"
        return
    }

    if ($script:attempts -gt 100) {
        $attachTimer.Stop()
        $statusLabel.ForeColor = [System.Drawing.Color]::FromArgb(255, 252, 165, 165)
        $statusLabel.Text = "Timed out waiting for scrcpy window.`r`nClick X to close."
    }
})
$attachTimer.Start()

$form.Add_FormClosing({
    $attachTimer.Stop()
    if ($script:trackedPid -gt 0) {
        try { Stop-Process -Id $script:trackedPid -Force -ErrorAction SilentlyContinue } catch {}
    }
    if ($scrcpyProc -and -not $scrcpyProc.HasExited) {
        try { $scrcpyProc.Kill() } catch {}
    }
})

[System.Windows.Forms.Application]::Run($form)
