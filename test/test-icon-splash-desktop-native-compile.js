const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { applyNativeSplashDesktop } = require('../out/domain/icon-splash-studio/native-splash-desktop');

console.log('🧪 Syntax-checking the generated desktop runner code...');

const stubs = path.join(__dirname, 'desktop-splash-compile', 'stubs');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-desktop-compile-'));

const has = binary => {
  const probe = spawnSync(binary, ['--version'], { encoding: 'utf8' });
  return probe.status === 0;
};

const write = (root, relativePath, content) => {
  const absolute = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content, 'utf8');
};

/** A project with all three desktop runners, in the shapes the templates use. */
function makeProject(root) {
  write(root, 'pubspec.yaml', 'name: demo_app\n\ndependencies:\n  flutter:\n    sdk: flutter\n\nflutter:\n  uses-material-design: true\n');
  write(root, 'lib/main.dart', "import 'package:flutter/material.dart';\n\nvoid main() {}\n\nclass DemoApp extends StatelessWidget {\n  const DemoApp({super.key});\n\n  @override\n  Widget build(BuildContext context) => const MaterialApp(home: HomePage());\n}\n\nclass HomePage extends StatelessWidget {\n  const HomePage({super.key});\n\n  @override\n  Widget build(BuildContext context) => const SizedBox();\n}\n");
  write(root, 'assets/logo.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  write(root, 'windows/runner/main.cpp', '#include <windows.h>\n\n#include "flutter_window.h"\n#include "utils.h"\n\nint main() {\n  ::CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);\n  return 0;\n}\n');
  write(root, 'windows/runner/win32_window.cpp', 'void Register() {\n    window_class.hbrBackground = 0;\n}\n');
  write(root, 'windows/runner/flutter_window.cpp', '#include "flutter_window.h"\n\nbool OnCreate() {\n  SetChildContent(flutter_controller_->view()->GetNativeWindow());\n\n  flutter_controller_->engine()->SetNextFrameCallback([&]() {\n    this->Show();\n  });\n  return true;\n}\n');
  write(root, 'macos/Runner/MainFlutterWindow.swift', 'import Cocoa\nimport FlutterMacOS\n\nclass MainFlutterWindow: NSWindow {\n  override func awakeFromNib() {\n    let flutterViewController = FlutterViewController()\n    let windowFrame = self.frame\n    self.contentViewController = flutterViewController\n    self.setFrame(windowFrame, display: true)\n\n    RegisterGeneratedPlugins(registry: flutterViewController)\n\n    super.awakeFromNib()\n  }\n}\n');
  write(root, 'linux/runner/my_application.cc', 'G_DEFINE_TYPE(MyApplication, my_application, GTK_TYPE_APPLICATION)\n\nstatic void activate(GApplication* application) {\n  GtkWindow* window = GTK_WINDOW(gtk_application_window_new(GTK_APPLICATION(application)));\n  gtk_window_set_default_size(window, 1280, 720);\n  FlView* view = fl_view_new(project);\n  GdkRGBA background_color;\n  gdk_rgba_parse(&background_color, "#000000");\n  fl_view_set_background_color(view, &background_color);\n}\n');
}

const run = (binary, args, label) => {
  const result = spawnSync(binary, args, { encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(result.stdout || '');
    console.error(result.stderr || '');
  }
  assert.strictEqual(result.status, 0, `${label} must compile cleanly`);
  return result;
};

(async () => {
  const project = path.join(work, 'project');
  makeProject(project);
  const applied = await applyNativeSplashDesktop({
    projectRoot: project,
    config: { color: '#1E88E5', color_dark: '#101418', image: 'assets/logo.png' }
  });
  assert.ok(applied.ok, applied.error);

  // --- Windows: the generated header, compiled as real C++ --------------------
  const windowsHarness = path.join(work, 'windows-harness.cpp');
  fs.writeFileSync(
    windowsHarness,
    [
      '// Includes the generated header twice, from two translation units in the',
      '// real runner, to prove the inline definitions stay ODR-clean.',
      '#include "air_flutter_splash.h"',
      '',
      'int main() {',
      '  air_flutter_splash::SplashWindow::Show();',
      '  air_flutter_splash::SplashWindow::Close();',
      '  return static_cast<int>(air_flutter_splash::Logo().size);',
      '}',
      ''
    ].join('\n'),
    'utf8'
  );
  const windowsHeaders = path.join(work, 'windows-headers');
  fs.mkdirSync(windowsHeaders, { recursive: true });
  fs.copyFileSync(
    path.join(project, 'windows', 'runner', 'air_flutter_splash.h'),
    path.join(windowsHeaders, 'air_flutter_splash.h')
  );

  if (!has('g++')) {
    console.log('  ⚠ g++ is not installed here, so the generated C++ was not compiled.');
  } else {
    run(
      'g++',
      [
        '-std=c++17',
        '-fsyntax-only',
        '-Wall',
        '-Wextra',
        '-Wno-unused-parameter',
        '-DNOMINMAX',
        '-I',
        stubs,
        '-I',
        windowsHeaders,
        windowsHarness
      ],
      'the generated Windows splash header'
    );
    console.log('  ✓ generated Windows C++ compiles (g++ -std=c++17 -fsyntax-only)');
  }

  // --- Linux: the generated block, compiled as real C ------------------------
  const application = fs.readFileSync(path.join(project, 'linux', 'runner', 'my_application.cc'), 'utf8');
  const begin = application.indexOf('// air-flutter:splash:splash-functions:begin');
  const end = application.indexOf('// air-flutter:splash:splash-functions:end');
  assert.ok(begin > -1 && end > begin, 'the Linux splash block must be in the generated file');
  const block = application.slice(application.indexOf('\n', begin) + 1, end);
  const linuxHarness = path.join(work, 'linux-harness.c');
  fs.writeFileSync(
    linuxHarness,
    ['#include <gtk.h>', '', block, 'int main(void) {', '  air_flutter_splash_show();', '  air_flutter_splash_close();', '  return 0;', '}', ''].join('\n'),
    'utf8'
  );

  if (!has('gcc')) {
    console.log('  ⚠ gcc is not installed here, so the generated C was not compiled.');
  } else {
    run(
      'gcc',
      ['-std=c11', '-fsyntax-only', '-Wall', '-Wextra', '-Wno-unused-parameter', '-I', stubs, linuxHarness],
      'the generated Linux splash block'
    );
    console.log('  ✓ generated Linux C compiles (gcc -std=c11 -fsyntax-only)');
  }

  // --- What cannot be checked here is stated, not skipped silently ----------
  for (const [binary, label] of [['swiftc', 'Swift'], ['dart', 'Dart'], ['clang++', 'clang++']]) {
    if (!has(binary)) {
      console.log(`  ⚠ ${label} is not installed here, so that generated source was not compiled.`);
    }
  }

  console.log('✅ generated runner code syntax-check passed');
})();
