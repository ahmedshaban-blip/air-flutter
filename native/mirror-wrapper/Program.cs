using System.Diagnostics;
using System.Runtime.InteropServices;

namespace AirFlutterMirrorWrapper;

internal static class NativeMethods
{
    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool MoveWindow(IntPtr hWnd, int x, int y, int width, int height, bool repaint);

    [DllImport("user32.dll")]
    public static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
}

internal sealed class MirrorHostForm : Form
{
    private const int WM_NCLBUTTONDOWN = 0xA1;
    private const int HT_CAPTION = 0x2;

    private readonly string _scrcpyPath;
    private readonly string _adbPath;
    private readonly string _serial;
    private readonly Panel _viewportHost;
    private Process? _scrcpyProcess;

    public MirrorHostForm(string scrcpyPath, string adbPath, string serial, string title, string skinPath, bool topMost)
    {
        _scrcpyPath = scrcpyPath;
        _adbPath = adbPath;
        _serial = serial;

        Text = title;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(18, 20, 24);
        TopMost = topMost;
        ClientSize = new Size(410, 820);

        var dragHeader = new Panel { Dock = DockStyle.Top, Height = 30, BackColor = Color.FromArgb(24, 27, 32) };
        dragHeader.MouseDown += (_, e) =>
        {
            if (e.Button == MouseButtons.Left)
            {
                NativeMethods.ReleaseCapture();
                NativeMethods.SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HT_CAPTION, IntPtr.Zero);
            }
        };

        var closeBtn = new Button { Text = "✕", Dock = DockStyle.Right, Width = 34, FlatStyle = FlatStyle.Flat, ForeColor = Color.White };
        closeBtn.FlatAppearance.BorderSize = 0;
        closeBtn.Click += (_, _) => Close();

        var pinBtn = new Button { Text = topMost ? "Pinned" : "Pin", Dock = DockStyle.Right, Width = 58, FlatStyle = FlatStyle.Flat, ForeColor = Color.White };
        pinBtn.FlatAppearance.BorderSize = 0;
        pinBtn.Click += (_, _) =>
        {
            TopMost = !TopMost;
            pinBtn.Text = TopMost ? "Pinned" : "Pin";
        };

        dragHeader.Controls.Add(pinBtn);
        dragHeader.Controls.Add(closeBtn);

        var controlRail = BuildControlRail();
        _viewportHost = new Panel { Dock = DockStyle.Fill, BackColor = Color.Black };

        if (!string.IsNullOrWhiteSpace(skinPath) && File.Exists(skinPath))
        {
            BackgroundImage = Image.FromFile(skinPath);
            BackgroundImageLayout = ImageLayout.Zoom;
        }

        Controls.Add(_viewportHost);
        Controls.Add(controlRail);
        Controls.Add(dragHeader);

        Shown += async (_, _) => await LaunchAndEmbedScrcpyAsync();
        FormClosing += (_, _) => StopScrcpy();
    }

    private Panel BuildControlRail()
    {
        var rail = new FlowLayoutPanel
        {
            Dock = DockStyle.Right,
            Width = 54,
            FlowDirection = FlowDirection.TopDown,
            BackColor = Color.FromArgb(24, 27, 32),
            Padding = new Padding(4, 10, 4, 10)
        };

        rail.Controls.Add(CreateKeyButton("Vol+", 24));
        rail.Controls.Add(CreateKeyButton("Vol-", 25));
        rail.Controls.Add(CreateKeyButton("Mute", 164));
        rail.Controls.Add(CreateKeyButton("Pwr", 26));
        rail.Controls.Add(CreateKeyButton("Back", 4));
        rail.Controls.Add(CreateKeyButton("Home", 3));
        return rail;
    }

    private Button CreateKeyButton(string label, int keycode)
    {
        var btn = new Button
        {
            Text = label,
            Width = 44,
            Height = 32,
            FlatStyle = FlatStyle.Flat,
            ForeColor = Color.White,
            BackColor = Color.FromArgb(36, 40, 48),
            Margin = new Padding(0, 0, 0, 6)
        };
        btn.FlatAppearance.BorderSize = 0;
        btn.Click += (_, _) => SendAdbKey(keycode);
        return btn;
    }

    private void SendAdbKey(int keycode)
    {
        Process.Start(new ProcessStartInfo
        {
            FileName = _adbPath,
            Arguments = $"-s \"{_serial}\" shell input keyevent {keycode}",
            UseShellExecute = false,
            CreateNoWindow = true
        });
    }

    private async Task LaunchAndEmbedScrcpyAsync()
    {
        _scrcpyProcess = Process.Start(new ProcessStartInfo
        {
            FileName = _scrcpyPath,
            Arguments = $"-s \"{_serial}\" --window-borderless",
            UseShellExecute = false,
            CreateNoWindow = true
        });

        if (_scrcpyProcess == null)
        {
            return;
        }

        for (var attempt = 0; attempt < 40; attempt++)
        {
            await Task.Delay(150);
            _scrcpyProcess.Refresh();
            if (_scrcpyProcess.MainWindowHandle != IntPtr.Zero)
            {
                NativeMethods.SetParent(_scrcpyProcess.MainWindowHandle, _viewportHost.Handle);
                NativeMethods.MoveWindow(
                    _scrcpyProcess.MainWindowHandle,
                    0,
                    0,
                    _viewportHost.ClientSize.Width,
                    _viewportHost.ClientSize.Height,
                    true
                );
                break;
            }
        }
    }

    private void StopScrcpy()
    {
        if (_scrcpyProcess != null && !_scrcpyProcess.HasExited)
        {
            _scrcpyProcess.Kill(entireProcessTree: true);
        }
    }
}

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        string GetArg(string key, string fallback = "")
        {
            var idx = Array.IndexOf(args, key);
            return idx >= 0 && idx + 1 < args.Length ? args[idx + 1] : fallback;
        }

        ApplicationConfiguration.Initialize();
        Application.Run(new MirrorHostForm(
            scrcpyPath: GetArg("--scrcpy", "scrcpy"),
            adbPath: GetArg("--adb", "adb"),
            serial: GetArg("--serial"),
            title: GetArg("--title", "Air Flutter Device"),
            skinPath: GetArg("--skin"),
            topMost: GetArg("--topmost", "1") == "1"
        ));
    }
}
