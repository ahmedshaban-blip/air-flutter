const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { applyNativeSplashDesktop } = require('../out/domain/icon-splash-studio/native-splash-desktop');
const yaml = require('js-yaml');

console.log('🧪 Testing the desktop splash (Windows, macOS, Linux, Dart route)...');

let failed = false;
const check = (fn, message) => {
  try {
    fn();
    console.log(`  ✓ ${message}`);
  } catch (error) {
    failed = true;
    console.error(`  ✗ ${message}: ${error.message}`);
  }
};
const checkAsync = async (fn, message) => {
  try {
    await fn();
    console.log(`  ✓ ${message}`);
  } catch (error) {
    failed = true;
    console.error(`  ✗ ${message}: ${error.message}`);
  }
};

// --- Fixtures: real Flutter runner templates, trimmed but faithful -------------

const WINDOWS_MAIN = `#include <flutter/dart_project.h>
#include <flutter/flutter_view_controller.h>
#include <windows.h>

#include "flutter_window.h"
#include "utils.h"

int APIENTRY wWinMain(_In_ HINSTANCE instance, _In_opt_ HINSTANCE prev,
                      _In_ wchar_t *command_line, _In_ int show_command) {
  if (!::AttachConsole(ATTACH_PARENT_PROCESS) && ::IsDebuggerPresent()) {
    CreateAndAttachConsole();
  }

  ::CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

  flutter::DartProject project(L"data");

  FlutterWindow window(project);
  Win32Window::Point origin(10, 10);
  Win32Window::Size size(1280, 720);
  if (!window.Create(L"demo_app", origin, size)) {
    return EXIT_FAILURE;
  }
  window.SetQuitOnClose(true);

  ::MSG msg;
  while (::GetMessage(&msg, nullptr, 0, 0)) {
    ::TranslateMessage(&msg);
    ::DispatchMessage(&msg);
  }

  ::CoUninitialize();
  return EXIT_SUCCESS;
}
`;

const WIN32_WINDOW = `#include "win32_window.h"

#include <dwmapi.h>
#include <flutter_windows.h>

#include "resource.h"

namespace {

constexpr const wchar_t kWindowClassName[] = L"FLUTTER_RUNNER_WIN32_WINDOW";

const wchar_t* WindowClassRegistrar::GetWindowClass() {
  if (!class_registered_) {
    WNDCLASS window_class{};
    window_class.hCursor = LoadCursor(nullptr, IDC_ARROW);
    window_class.lpszClassName = kWindowClassName;
    window_class.style = CS_HREDRAW | CS_VREDRAW;
    window_class.cbClsExtra = 0;
    window_class.cbWndExtra = 0;
    window_class.hInstance = GetModuleHandle(nullptr);
    window_class.hIcon =
        LoadIcon(window_class.hInstance, MAKEINTRESOURCE(IDI_APP_ICON));
    window_class.hbrBackground = 0;
    window_class.lpszMenuName = nullptr;
    window_class.lpfnWndProc = Win32Window::WndProc;
    RegisterClass(&window_class);
    class_registered_ = true;
  }
  return kWindowClassName;
}

}  // namespace
`;

const FLUTTER_WINDOW = `#include "flutter_window.h"

#include <optional>

#include "flutter/generated_plugin_registrant.h"

FlutterWindow::FlutterWindow(const flutter::DartProject& project)
    : project_(project) {}

bool FlutterWindow::OnCreate() {
  if (!Win32Window::OnCreate()) {
    return false;
  }

  RECT frame = GetClientArea();

  flutter_controller_ = std::make_unique<flutter::FlutterViewController>(
      frame.right - frame.left, frame.bottom - frame.top, project_);
  if (!flutter_controller_->engine() || !flutter_controller_->view()) {
    return false;
  }
  RegisterPlugins(flutter_controller_->engine());
  SetChildContent(flutter_controller_->view()->GetNativeWindow());

  flutter_controller_->engine()->SetNextFrameCallback([&]() {
    this->Show();
  });

  flutter_controller_->ForceRedraw();

  return true;
}
`;

const MACOS_MAIN_WINDOW = `import Cocoa
import FlutterMacOS

class MainFlutterWindow: NSWindow {
  override func awakeFromNib() {
    let flutterViewController = FlutterViewController()
    let windowFrame = self.frame
    self.contentViewController = flutterViewController
    self.setFrame(windowFrame, display: true)

    RegisterGeneratedPlugins(registry: flutterViewController)

    super.awakeFromNib()
  }
}
`;

const LINUX_APPLICATION = `#include "my_application.h"

#include <flutter_linux/flutter_linux.h>

#include "flutter/generated_plugin_registrant.h"

struct _MyApplication {
  GtkApplication parent_instance;
  char** dart_entrypoint_arguments;
};

G_DEFINE_TYPE(MyApplication, my_application, GTK_TYPE_APPLICATION)

// Called when first Flutter frame received.
static void first_frame_cb(MyApplication* self, FlView* view) {
  gtk_widget_show(gtk_widget_get_toplevel(GTK_WIDGET(view)));
}

// Implements GApplication::activate.
static void my_application_activate(GApplication* application) {
  MyApplication* self = MY_APPLICATION(application);

  GtkWindow* window =
      GTK_WINDOW(gtk_application_window_new(GTK_APPLICATION(application)));
  gtk_window_set_default_size(window, 1280, 720);

  gtk_window_set_title(window, "demo_app");

  g_autoptr(FlDartProject) project = fl_dart_project_new();
  fl_dart_project_set_dart_entrypoint_arguments(
      project, self->dart_entrypoint_arguments);

  FlView* view = fl_view_new(project);
  GdkRGBA background_color;
  gdk_rgba_parse(&background_color, "#000000");
  fl_view_set_background_color(view, &background_color);
  gtk_widget_show(GTK_WIDGET(view));
  gtk_container_add(GTK_CONTAINER(window), GTK_WIDGET(view));

  g_signal_connect_swapped(view, "first-frame", G_CALLBACK(first_frame_cb),
                           self);
  gtk_widget_realize(GTK_WIDGET(view));

  fl_register_plugins(FL_PLUGIN_REGISTRY(view));

  gtk_widget_grab_focus(GTK_WIDGET(view));
}

static void my_application_class_init(MyApplicationClass* klass) {
  G_APPLICATION_CLASS(klass)->activate = my_application_activate;
}
`;

const PUBSPEC = `name: demo_app
description: A demo Flutter app.
publish_to: 'none'
version: 1.0.0+1

environment:
  sdk: '>=3.0.0 <4.0.0'

dependencies:
  flutter:
    sdk: flutter

dev_dependencies:
  flutter_test:
    sdk: flutter

flutter:
  uses-material-design: true
`;

const MAIN_DART = `import 'package:flutter/material.dart';

void main() {
  runApp(const DemoApp());
}

class DemoApp extends StatelessWidget {
  const DemoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Demo',
      theme: ThemeData(colorSchemeSeed: Colors.teal),
      home: const HomePage(),
    );
  }
}

class HomePage extends StatelessWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context) {
    return const Scaffold(body: Center(child: Text('Demo')));
  }
}
`;

// 1x1 8-bit RGBA PNG (colour type 6), so "logo with transparency" is real.
const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const roots = [];
const tempRoot = prefix => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
};

/**
 * Builds a Flutter project fixture.
 * platforms: subset of ['windows', 'macos', 'linux', 'dart'].
 */
function makeProject(options = {}) {
  const {
    platforms = ['windows', 'macos', 'linux', 'dart'],
    root = tempRoot('air-flutter-desktop-splash-'),
    logo = true,
    logoBytes = TRANSPARENT_PNG,
    logoPath = 'assets/logo.png',
    declareAsset = true,
    pubspec = PUBSPEC,
    mainDart = MAIN_DART,
    windowsMain = WINDOWS_MAIN,
    win32Window = WIN32_WINDOW,
    flutterWindow = FLUTTER_WINDOW,
    macosWindow = MACOS_MAIN_WINDOW,
    linuxApplication = LINUX_APPLICATION
  } = options;

  const write = (relativePath, content) => {
    const absolute = path.join(root, ...relativePath.split('/'));
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content, 'utf8');
  };

  if (platforms.includes('dart')) {
    write('pubspec.yaml', pubspec);
    write('lib/main.dart', mainDart);
  }
  if (platforms.includes('windows')) {
    write('windows/runner/main.cpp', windowsMain);
    write('windows/runner/win32_window.cpp', win32Window);
    write('windows/runner/flutter_window.cpp', flutterWindow);
  }
  if (platforms.includes('macos')) {
    write('macos/Runner/MainFlutterWindow.swift', macosWindow);
  }
  if (platforms.includes('linux')) {
    write('linux/runner/my_application.cc', linuxApplication);
  }
  if (logo) {
    const absolute = path.join(root, ...logoPath.split('/'));
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, logoBytes);
    if (declareAsset) {
      write('pubspec.yaml', fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')
        .replace('flutter:\n  uses-material-design: true', `flutter:\n  uses-material-design: true\n  assets:\n    - ${logoPath}`));
    }
  }
  return root;
}

const config = extra => Object.assign({ color: '#1E88E5', image: 'assets/logo.png' }, extra);

const read = (root, relativePath) =>
  fs.readFileSync(path.join(root, ...relativePath.split('/')), 'utf8');
const exists = (root, relativePath) =>
  fs.existsSync(path.join(root, ...relativePath.split('/')));

/** Snapshot of every file under the project, for byte-exact comparisons. */
function snapshot(root) {
  const files = {};
  const walk = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(absolute);
      } else {
        files[path.relative(root, absolute)] = fs.readFileSync(absolute).toString('base64');
      }
    }
  };
  walk(root);
  return files;
}

const partStatus = (result, part, platform) => {
  const report = result.parts.find(entry => entry.part === part && entry.platform === platform);
  return report ? report.status : 'missing';
};

(async () => {
  // --- Happy path -------------------------------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(result.ok, result.error || JSON.stringify(result.parts.map(p => [p.part, p.platform, p.status, p.reason])));
    assert.strictEqual(result.parts.length, 7, 'three platforms for two parts, plus the Dart route');
    for (const platform of ['windows', 'macos', 'linux']) {
      assert.strictEqual(partStatus(result, 'window-background', platform), 'applied');
      assert.strictEqual(partStatus(result, 'splash-window', platform), 'applied');
    }
    assert.strictEqual(partStatus(result, 'dart-splash', 'dart'), 'applied');
    assert.ok(result.writtenFiles.includes('windows/runner/air_flutter_splash.h'));
  }, 'applies all three parts across Windows, macOS and Linux');

  // --- Part 1: window background colour per platform ---------------------------
  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    const win32 = read(root, 'windows/runner/win32_window.cpp');
    assert.ok(
      win32.includes('window_class.hbrBackground = ::CreateSolidBrush(RGB(0x1e, 0x88, 0xe5));'),
      'the window class background brush must be the splash colour'
    );
    const swift = read(root, 'macos/Runner/MainFlutterWindow.swift');
    assert.ok(swift.includes('self.backgroundColor = NSColor('), 'the macOS window background must be set');
    assert.ok(
      swift.includes('flutterViewController.backgroundColor = NSColor('),
      'the Flutter view background must match, or the window colour never shows'
    );
    const linux = read(root, 'linux/runner/my_application.cc');
    assert.ok(linux.includes('gdk_rgba_parse(&background_color, "#1e88e5");'), 'the GTK view background must be the splash colour');
  }, 'paints the splash colour in every desktop runner');

  // --- Part 2: splash window hooks --------------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    const main = read(root, 'windows/runner/main.cpp');
    assert.ok(main.includes('#include "air_flutter_splash.h"'), 'the Windows runner must include the generated header');
    assert.ok(main.includes('air_flutter_splash::SplashWindow::Show();'), 'the Windows splash must be shown before Flutter runs');
    const flutterWindow = read(root, 'windows/runner/flutter_window.cpp');
    assert.ok(
      flutterWindow.includes('air_flutter_splash::SplashWindow::Close();'),
      'the Windows splash must close on the first frame'
    );
    const header = read(root, 'windows/runner/air_flutter_splash.h');
    assert.ok(header.includes('constexpr COLORREF kSplashColour = RGB(0x1e, 0x88, 0xe5);'));
    assert.ok(header.includes('#pragma comment(lib, "gdiplus.lib")'), 'GDI+ must be linked for PNG decoding');
    assert.ok(header.includes('SW_SHOWNOACTIVATE'), 'the splash must not steal focus');
    assert.ok(header.includes('WS_POPUP'), 'the splash must be borderless');
    const swift = read(root, 'macos/Runner/MainFlutterWindow.swift');
    assert.ok(swift.includes('AirFlutterSplashWindow.present('), 'macOS must present its splash window');
    assert.ok(swift.includes('final class AirFlutterSplashWindow {'), 'macOS must generate the splash window class');
    const linux = read(root, 'linux/runner/my_application.cc');
    assert.ok(linux.includes('air_flutter_splash_show();'), 'Linux must show the splash window');
    assert.ok(linux.includes('air_flutter_splash_close();'), 'Linux must close the splash on the first frame');
    assert.ok(linux.includes('GTK_WIN_POS_CENTER'), 'the Linux splash must be centred');
  }, 'opens and closes a real splash window on each desktop platform');

  // --- Logo with transparency is embedded as-is -------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    const header = read(root, 'windows/runner/air_flutter_splash.h');
    assert.ok(header.includes('0x89, 0x50, 0x4e, 0x47'), 'the PNG signature must survive embedding');
    assert.ok(
      header.includes('0x08, 0x06'),
      'the IHDR colour type 6 (RGBA) must survive, so transparency is kept'
    );
    const swift = read(root, 'macos/Runner/MainFlutterWindow.swift');
    assert.ok(swift.includes('logoBase64: """'), 'macOS must embed the logo');
    const linux = read(root, 'linux/runner/my_application.cc');
    assert.ok(linux.includes('g_base64_decode'), 'Linux must decode the embedded logo');
  }, 'embeds a transparent PNG logo on every platform');

  // --- Missing logo ------------------------------------------------------------
  await checkAsync(async () => {
    const root = makeProject({ logo: false });
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: { color: '#1E88E5', image: 'assets/missing.png' }
    });
    assert.ok(result.ok, result.error);
    assert.ok(
      result.warnings.some(warning => warning.includes('does not exist')),
      'a missing logo must be reported'
    );
    const header = read(root, 'windows/runner/air_flutter_splash.h');
    assert.ok(header.includes('inline LogoData Logo() { return LogoData{nullptr, 0}; }'));
    const swift = read(root, 'macos/Runner/MainFlutterWindow.swift');
    assert.ok(swift.includes('logoBase64: nil'), 'macOS must fall back to a colour-only splash');
  }, 'a missing logo degrades to a colour-only splash instead of failing');

  // --- Very large logo ---------------------------------------------------------
  await checkAsync(async () => {
    const large = Buffer.alloc(300 * 1024, 7);
    const root = makeProject({ logoBytes: large });
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(result.ok, result.error);
    assert.ok(
      result.warnings.some(warning => warning.includes('only accepts up to 256 KB')),
      'an oversized logo must be reported with the limit'
    );
    const header = read(root, 'windows/runner/air_flutter_splash.h');
    assert.ok(header.includes('LogoData{nullptr, 0}'), 'the oversized logo must not be embedded');
    assert.ok(header.length < 40 * 1024, 'the generated header must stay small');
  }, 'a very large logo is refused with a reason, not embedded');

  // --- Colour without a leading # ---------------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: { color: '1E88E5', image: 'assets/logo.png' }
    });
    assert.ok(result.ok, result.error);
    assert.ok(read(root, 'linux/runner/my_application.cc').includes('"#1e88e5"'));
    assert.ok(read(root, 'windows/runner/win32_window.cpp').includes('RGB(0x1e, 0x88, 0xe5)'));
  }, 'accepts a colour without the leading #');

  await checkAsync(async () => {
    const root = makeProject();
    const before = snapshot(root);
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: { color: 'not-a-colour' }
    });
    assert.strictEqual(result.ok, false);
    assert.ok(/not a hex colour/.test(result.error), `unexpected error: ${result.error}`);
    assert.deepStrictEqual(snapshot(root), before, 'nothing may be written for an invalid colour');
  }, 'refuses an invalid colour and writes nothing');

  // --- Light and dark ----------------------------------------------------------
  await checkAsync(async () => {
    const light = makeProject();
    await applyNativeSplashDesktop({
      projectRoot: light,
      config: { color: '#FFFFFF', color_dark: '#101418', image: 'assets/logo.png' }
    });
    assert.ok(read(light, 'windows/runner/win32_window.cpp').includes('RGB(0xff, 0xff, 0xff)'));

    const dark = makeProject();
    await applyNativeSplashDesktop({
      projectRoot: dark,
      config: { color: '#FFFFFF', color_dark: '#101418', image: 'assets/logo.png' },
      appearance: 'dark'
    });
    assert.ok(
      read(dark, 'windows/runner/win32_window.cpp').includes('RGB(0x10, 0x14, 0x18)'),
      'the dark appearance must bake the dark colour'
    );
    const bootstrap = read(light, 'lib/features/splash/splash_bootstrap.dart');
    assert.ok(bootstrap.includes('kSplashColour = Color(0xFFFFFFFF)'), 'the Dart route carries the light colour');
    assert.ok(bootstrap.includes('kSplashDarkColour = Color(0xFF101418)'), 'the Dart route carries the dark colour');
  }, 'handles light and dark, and the Dart route keeps both');

  // --- Idempotency -------------------------------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    const first = snapshot(root);
    const second = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(second.ok, second.error);
    assert.deepStrictEqual(snapshot(root), first, 'a second run must produce no diff');
    assert.deepStrictEqual(second.writtenFiles, [], 'a second run must write nothing');
    for (const report of second.parts) {
      assert.strictEqual(report.status, 'unchanged', `${report.part}/${report.platform} must be unchanged`);
    }
  }, 're-running produces no diff the second time');

  // --- Updating the colour in place -------------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    const updated = await applyNativeSplashDesktop({
      projectRoot: root,
      config: config({ color: '#00C853' })
    });
    assert.ok(updated.ok, updated.error);
    assert.ok(read(root, 'windows/runner/win32_window.cpp').includes('RGB(0x00, 0xc8, 0x53)'));
    const win32 = read(root, 'windows/runner/win32_window.cpp');
    assert.strictEqual(
      (win32.match(/air-flutter:splash:window-background:begin/g) || []).length,
      1,
      'changing the colour must update the block, not stack a second one'
    );
  }, 'changing the colour updates the existing block in place');

  // --- Revert restores the original bytes exactly ------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    const before = snapshot(root);
    await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    const applied = snapshot(root);
    assert.notDeepStrictEqual(applied, before, 'the apply must have changed something');
    const reverted = await applyNativeSplashDesktop({
      projectRoot: root,
      config: config(),
      revert: true
    });
    assert.ok(reverted.ok, reverted.error);
    const after = snapshot(root);
    for (const [relativePath, bytes] of Object.entries(before)) {
      assert.strictEqual(after[relativePath], bytes, `${relativePath} must be restored byte for byte`);
    }
    const added = Object.keys(after).filter(relativePath => !(relativePath in before));
    assert.deepStrictEqual(added, [], `revert must remove everything it added, left: ${added.join(', ')}`);
  }, 'revert restores the original bytes exactly');

  await checkAsync(async () => {
    const root = makeProject();
    const before = snapshot(root);
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: config(),
      revert: true
    });
    assert.ok(result.ok, result.error);
    assert.deepStrictEqual(snapshot(root), before, 'reverting a clean project must change nothing');
  }, 'reverting a project that was never applied changes nothing');

  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    const reverted = await applyNativeSplashDesktop({
      projectRoot: root,
      config: config(),
      revert: true
    });
    assert.ok(reverted.ok, reverted.error);
    assert.ok(!fs.existsSync(path.join(root, 'lib/features/splash')), 'the generated feature folder must be gone');
    assert.ok(fs.existsSync(path.join(root, 'lib/main.dart')), 'lib/ must stay');
  }, 'revert removes the empty folders it created');

  await checkAsync(async () => {
    // The logo is not declared, so this run adds the pubspec asset block as well
    // as the dependency block: revert has to unwind both.
    const root = makeProject({ declareAsset: false });
    const before = read(root, 'pubspec.yaml');
    const applied = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(applied.ok, applied.error);
    assert.ok(read(root, 'pubspec.yaml').includes('air-flutter:splash:asset:begin'), 'the asset block is added');
    const reverted = await applyNativeSplashDesktop({ projectRoot: root, config: config(), revert: true });
    assert.ok(reverted.ok, reverted.error);
    assert.strictEqual(read(root, 'pubspec.yaml'), before, 'revert must restore the pubspec byte for byte');
    assert.ok(
      !read(root, 'pubspec.yaml').includes('air-flutter:splash:'),
      'no marker may survive a revert'
    );
  }, 'revert restores a pubspec it added the asset block to');

  // --- A runner file the user edited ------------------------------------------
  await checkAsync(async () => {
    const root = makeProject({
      win32Window: WIN32_WINDOW.replace(
        'window_class.hbrBackground = 0;',
        'window_class.hbrBackground = my_own_brush;'
      )
    });
    const before = snapshot(root);
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.strictEqual(result.ok, false);
    assert.ok(
      /win32_window\.cpp does not match the Flutter template/.test(result.error),
      `unexpected error: ${result.error}`
    );
    assert.ok(result.error.includes('left untouched'), 'the error must say the file was left alone');
    assert.deepStrictEqual(snapshot(root), before, 'a hand-edited runner must block every write');
  }, 'a hand-edited runner stops the apply and leaves the project untouched');

  await checkAsync(async () => {
    const root = makeProject({
      flutterWindow: FLUTTER_WINDOW.replace('    this->Show();', '    this->ShowWithFade();')
    });
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.strictEqual(result.ok, false);
    assert.ok(
      /flutter_window\.cpp does not match the Flutter template/.test(result.error),
      `unexpected error: ${result.error}`
    );
  }, 'an unknown first-frame callback body stops the Windows splash instead of guessing');

  // --- Missing platform folders -----------------------------------------------
  await checkAsync(async () => {
    const root = makeProject({ platforms: ['dart'] });
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(result.ok, result.error);
    for (const platform of ['windows', 'macos', 'linux']) {
      assert.strictEqual(partStatus(result, 'window-background', platform), 'skipped');
      assert.strictEqual(partStatus(result, 'splash-window', platform), 'skipped');
    }
    assert.strictEqual(partStatus(result, 'dart-splash', 'dart'), 'applied');
    assert.ok(result.parts.some(part => part.reason && part.reason.includes('no windows/runner/win32_window.cpp')));
  }, 'a project without desktop folders gets only the Dart route');

  await checkAsync(async () => {
    const root = makeProject({ platforms: ['windows', 'dart'] });
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(result.ok, result.error);
    assert.strictEqual(partStatus(result, 'splash-window', 'windows'), 'applied');
    assert.strictEqual(partStatus(result, 'splash-window', 'macos'), 'skipped');
    assert.strictEqual(partStatus(result, 'splash-window', 'linux'), 'skipped');
    assert.ok(!exists(root, 'macos/Runner/MainFlutterWindow.swift'));
  }, 'each missing platform is skipped independently');

  // --- Parts 1 and 2 never touch pubspec.yaml ---------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    const before = read(root, 'pubspec.yaml');
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: config(),
      parts: ['window-background', 'splash-window']
    });
    assert.ok(result.ok, result.error);
    assert.strictEqual(read(root, 'pubspec.yaml'), before, 'native-only parts must not touch pubspec.yaml');
    assert.ok(!exists(root, 'lib/features/splash/splash_bootstrap.dart'));
  }, 'the native parts add nothing to pubspec.yaml and generate no Dart');

  // --- Dart route: wiring ------------------------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config(), parts: ['dart-splash'] });
    const main = read(root, 'lib/main.dart');
    assert.ok(main.includes("import 'features/splash/splash_bootstrap.dart';"));
    assert.ok(
      main.includes('home: buildSplashFirstRoute(next: (context) => const HomePage()),'),
      `main.dart must wire the splash as the first route:\n${main}`
    );
    assert.ok(main.includes('// home: const HomePage(),'), 'the original line is kept for an exact revert');
    assert.ok(read(root, 'pubspec.yaml').includes('flutter_bloc: ^9.0.0'));
    const parsed = yaml.load(read(root, 'pubspec.yaml'));
    assert.strictEqual(
      parsed.dependencies.flutter_bloc,
      '^9.0.0',
      'the pubspec must still parse as YAML with the dependency in place'
    );
    assert.ok(
      !read(root, 'pubspec.yaml').includes('^9.1.4'),
      'the floor must resolve on current stable Flutter, not require a newer SDK'
    );
    assert.strictEqual(parsed.name, 'demo_app', 'the rest of the pubspec must survive');
    for (const relativePath of [
      'lib/features/splash/domain/entities/splash_task.dart',
      'lib/features/splash/domain/usecases/run_splash_tasks.dart',
      'lib/features/splash/presentation/cubit/splash_state.dart',
      'lib/features/splash/presentation/cubit/splash_cubit.dart',
      'lib/features/splash/presentation/pages/splash_page.dart',
      'lib/features/splash/presentation/widgets/splash_view.dart',
      'lib/features/splash/presentation/widgets/splash_background.dart',
      'lib/features/splash/presentation/widgets/splash_logo.dart',
      'lib/features/splash/presentation/widgets/splash_progress.dart',
      'lib/features/splash/presentation/widgets/splash_error_panel.dart',
      'lib/features/splash/splash_bootstrap.dart'
    ]) {
      assert.ok(exists(root, relativePath), `${relativePath} must be generated`);
    }
  }, 'the Dart splash is wired as the first route with a Cubit and one widget per file');

  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config(), parts: ['dart-splash'] });
    const files = [];
    const walk = directory => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          walk(absolute);
        } else {
          files.push(absolute);
        }
      }
    };
    walk(path.join(root, 'lib/features/splash'));
    let relativeImports = 0;
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const match of content.matchAll(/^import '([^']+)';$/gm)) {
        const target = match[1];
        if (target.startsWith('package:') || target.startsWith('dart:')) {
          continue;
        }
        relativeImports += 1;
        const resolved = path.resolve(path.dirname(file), target);
        assert.ok(fs.existsSync(resolved), `${path.relative(root, file)} imports ${target}, which does not exist`);
      }
      for (const match of content.matchAll(/^import 'package:(\w+)\//gm)) {
        if (match[1] === 'flutter') {
          continue;
        }
        assert.ok(
          read(root, 'pubspec.yaml').includes(`${match[1]}:`),
          `${path.relative(root, file)} imports ${match[1]}, which pubspec.yaml does not declare`
        );
      }
    }
    assert.ok(relativeImports >= 10, `expected the generated files to import each other, saw ${relativeImports}`);
  }, 'every relative import in the generated Dart resolves to a generated file');

  await checkAsync(async () => {
    const root = makeProject({
      pubspec: PUBSPEC.replace('dependencies:\n', 'dependencies:\n  flutter_bloc: ^9.0.0\n')
    });
    const before = read(root, 'pubspec.yaml');
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config(), parts: ['dart-splash'] });
    assert.ok(result.ok, result.error);
    assert.strictEqual(read(root, 'pubspec.yaml'), before, 'an existing flutter_bloc must be left alone');
    assert.ok(
      !result.warnings.some(warning => warning.includes('flutter_bloc')),
      'no dependency warning when the project already depends on it'
    );
  }, 'a project that already depends on flutter_bloc keeps its pubspec untouched');

  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config(), parts: ['dart-splash'] });
    const files = [];
    const walk = directory => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          walk(absolute);
        } else {
          files.push(absolute);
        }
      }
    };
    walk(path.join(root, 'lib/features/splash'));
    for (const file of files) {
      const lines = fs.readFileSync(file, 'utf8').split('\n').length;
      assert.ok(lines < 150, `${path.relative(root, file)} is ${lines} lines, over the 150-line limit`);
      const content = fs.readFileSync(file, 'utf8');
      const widgets = (content.match(/class \w+ extends (StatelessWidget|StatefulWidget)/g) || []).length;
      assert.ok(widgets <= 1, `${path.relative(root, file)} declares ${widgets} widgets, one per file is the rule`);
      assert.ok(!/(setState\(|extends ChangeNotifier)/.test(content), `${path.relative(root, file)} must stay Cubit-only`);
    }
    assert.ok(files.length >= 10, 'the feature is split across feature-based folders');
  }, 'the generated Dart follows the 150-line, one-widget-per-file, Cubit-only rules');

  await checkAsync(async () => {
    const root = makeProject({
      mainDart: MAIN_DART.replace('      home: const HomePage(),\n', '')
    });
    const before = read(root, 'lib/main.dart');
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config(), parts: ['dart-splash'] });
    assert.ok(result.ok, result.error);
    assert.strictEqual(read(root, 'lib/main.dart'), before, 'main.dart must be left alone');
    assert.ok(result.instructions.some(text => text.includes('buildSplashFirstRoute')), 'the exact manual step must be reported');
    assert.ok(exists(root, 'lib/features/splash/splash_bootstrap.dart'), 'the files are still generated');
  }, 'a main.dart without a single home widget gets instructions instead of a rewrite');

  await checkAsync(async () => {
    const root = makeProject();
    await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(
      read(root, 'lib/features/splash/splash_bootstrap.dart').includes(
        "const String kSplashLogoAsset = 'assets/logo.png';"
      ),
      'a declared asset logo must be used by the Dart route'
    );
  }, 'the Dart route reuses a logo the project already declares as an asset');

  await checkAsync(async () => {
    const root = makeProject({ declareAsset: false });
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: { color: '#1E88E5', image: 'assets/logo.png' }
    });
    assert.ok(result.ok, result.error);
    const pubspec = yaml.load(read(root, 'pubspec.yaml'));
    assert.deepStrictEqual(
      pubspec.flutter.assets,
      ['assets/logo.png'],
      'an undeclared logo must be declared in the pubspec assets list'
    );
    assert.strictEqual(pubspec.flutter['uses-material-design'], true, 'the rest of the flutter block must survive');
    assert.ok(
      read(root, 'lib/features/splash/splash_bootstrap.dart').includes(
        "const String kSplashLogoAsset = 'assets/logo.png';"
      ),
      'the Dart splash must actually show the logo'
    );
    assert.ok(result.instructions.length === 0, 'no manual step is needed when the pubspec can be extended');
  }, 'an undeclared logo is added to the pubspec assets list automatically');

  await checkAsync(async () => {
    // A pubspec with two assets lists is not safe to extend automatically.
    const root = makeProject({
      declareAsset: false,
      pubspec: PUBSPEC.replace('flutter:\n  uses-material-design: true', 'flutter:\n  uses-material-design: true\n  assets:\n    - assets/one.png')
        .replace('dev_dependencies:', 'extra:\n  assets:\n    - assets/two.png\n\ndev_dependencies:')
    });
    const before = yaml.load(read(root, 'pubspec.yaml'));
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: { color: '#1E88E5', image: 'assets/logo.png' }
    });
    const after = yaml.load(read(root, 'pubspec.yaml'));
    assert.deepStrictEqual(after.flutter.assets, before.flutter.assets, 'the flutter assets list must be untouched');
    assert.deepStrictEqual(after.extra.assets, before.extra.assets, 'the other assets list must be untouched');
    const bootstrap = read(root, 'lib/features/splash/splash_bootstrap.dart');
    assert.ok(
      bootstrap.includes('const String? kSplashLogoAsset = null;'),
      'the constant is nullable only in the branch where it stays null'
    );
    assert.ok(result.instructions.some(text => text.includes('assets:\n    - assets/logo.png')));
  }, 'an ambiguous pubspec gets the manual asset step instead of a guess');

  await checkAsync(async () => {
    const root = makeProject({
      declareAsset: false,
      pubspec: PUBSPEC.replace('flutter:\n  uses-material-design: true', 'flutter:\n  generate: true')
    });
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: { color: '#1E88E5', image: 'assets/logo.png' }
    });
    assert.ok(result.ok, result.error);
    const pubspec = yaml.load(read(root, 'pubspec.yaml'));
    assert.deepStrictEqual(pubspec.flutter.assets, ['assets/logo.png'], 'a flutter block without assets gets one');
  }, 'a flutter block with no assets list gets one');

  // --- Rollback when a write fails part way through ---------------------------
  await checkAsync(async () => {
    const root = makeProject();
    const before = snapshot(root);
    // A directory where a generated file must go makes the Dart write fail, after
    // Windows, macOS and Linux were already written.
    fs.mkdirSync(path.join(root, 'lib/features/splash/domain/entities/splash_task.dart'), { recursive: true });
    const withBlocker = snapshot(root);
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.rolledBack, true, 'the failure must be reported as a rollback');
    assert.deepStrictEqual(snapshot(root), withBlocker, 'every file written before the failure must be restored');
    for (const relativePath of Object.keys(before)) {
      assert.ok(withBlocker[relativePath] !== undefined, `${relativePath} must still exist`);
    }
    assert.ok(!exists(root, 'windows/runner/air_flutter_splash.h'), 'the generated header must be removed again');
  }, 'a failure part way through leaves the project unchanged');

  // --- Dry run ----------------------------------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    const before = snapshot(root);
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config(), dryRun: true });
    assert.ok(result.ok, result.error);
    assert.deepStrictEqual(snapshot(root), before, 'a dry run must not write anything');
    assert.ok(result.parts.some(part => part.files.some(file => file.action === 'created')));
    assert.ok(result.parts.some(part => part.files.some(file => file.action === 'patched')));
  }, 'a dry run reports the plan and writes nothing');

  // --- Non-ASCII project path --------------------------------------------------
  await checkAsync(async () => {
    const root = makeProject({ root: tempRoot('مشروع-سبلاش-') });
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(result.ok, result.error);
    assert.ok(exists(root, 'windows/runner/air_flutter_splash.h'));
    assert.ok(read(root, 'linux/runner/my_application.cc').includes('air_flutter_splash_show();'));
  }, 'a project path with non-ASCII characters works');

  // --- CRLF runners -----------------------------------------------------------
  await checkAsync(async () => {
    const root = makeProject({
      win32Window: WIN32_WINDOW.replace(/\n/g, '\r\n')
    });
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(result.ok, result.error);
    const win32 = read(root, 'windows/runner/win32_window.cpp');
    assert.ok(win32.includes('\r\n'), 'CRLF must be preserved');
    assert.ok(!/[^\r]\n/.test(win32), 'no bare LF may be introduced');
    const reverted = await applyNativeSplashDesktop({ projectRoot: root, config: config(), revert: true });
    assert.ok(reverted.ok, reverted.error);
    assert.strictEqual(read(root, 'windows/runner/win32_window.cpp'), WIN32_WINDOW.replace(/\n/g, '\r\n'));
  }, 'a CRLF runner keeps its line endings through apply and revert');

  // --- Older runner shapes ----------------------------------------------------
  await checkAsync(async () => {
    const root = makeProject({
      flutterWindow: FLUTTER_WINDOW.replace(
        `  flutter_controller_->engine()->SetNextFrameCallback([&]() {
    this->Show();
  });

`,
        ''
      ),
      linuxApplication: LINUX_APPLICATION.replace(
        `  g_signal_connect_swapped(view, "first-frame", G_CALLBACK(first_frame_cb),
                           self);
`,
        ''
      ).replace(
        `// Called when first Flutter frame received.
static void first_frame_cb(MyApplication* self, FlView* view) {
  gtk_widget_show(gtk_widget_get_toplevel(GTK_WIDGET(view)));
}

`,
        ''
      )
    });
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(result.ok, result.error);
    const flutterWindow = read(root, 'windows/runner/flutter_window.cpp');
    assert.ok(
      flutterWindow.includes('flutter_controller_->engine()->SetNextFrameCallback([&]() {'),
      'a runner without a first-frame callback must get one'
    );
    assert.ok(flutterWindow.includes('air_flutter_splash::SplashWindow::Close();'));
    const linux = read(root, 'linux/runner/my_application.cc');
    assert.ok(linux.includes('g_timeout_add(900, air_flutter_splash_close_cb, NULL);'), 'Linux must fall back to a timeout');
    assert.ok(result.warnings.some(warning => warning.includes('no first-frame signal')));
  }, 'older runner templates without a first-frame hook get a working fallback');

  // --- Only the parts that were asked for --------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    const result = await applyNativeSplashDesktop({
      projectRoot: root,
      config: config(),
      parts: ['splash-window']
    });
    assert.ok(result.ok, result.error);
    assert.strictEqual(result.parts.length, 3, 'three platforms, no window background and no Dart');
    assert.ok(!read(root, 'windows/runner/win32_window.cpp').includes('air-flutter:splash'));
    assert.ok(read(root, 'windows/runner/flutter_window.cpp').includes('air_flutter_splash::SplashWindow::Close();'));
  }, 'only the requested parts run');

  // --- Instructions and warnings are honest ------------------------------------
  await checkAsync(async () => {
    const root = makeProject();
    const result = await applyNativeSplashDesktop({ projectRoot: root, config: config() });
    assert.ok(
      result.warnings.some(warning => warning.includes('macOS has no first-frame callback')),
      'the macOS timer limitation must be stated, not hidden'
    );
  }, 'the macOS first-frame limitation is reported, not hidden');

  if (failed) {
    console.error('FAILED');
    process.exit(1);
  }
  console.log('✅ desktop splash passed');
})();
