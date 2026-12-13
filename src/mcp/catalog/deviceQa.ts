/**
 * Device & QA entries of the MCP catalog.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13. The entries are unchanged and stay in their
 * original order; src/mcp/catalog.ts reassembles MCP_CATALOG from them in category order.
 */
import { McpServerDefinition } from '../types';
import { isHttpUrl, required } from './validation';

export const DEVICE_QA: McpServerDefinition[] = [

  {
    id: 'adb-mcp',
    name: 'Android ADB MCP Server',
    category: 'Device & QA',
    source: 'community',
    maintenance: 'active',
    sourceUrl: 'https://github.com/martingeidobler/android-mcp-server',
    description:
      'Device/emulator automation, screenshot capture, UI hierarchy dumps and logcat streaming.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', 'android-mcp-server'],
    env: {},
    parameters: [
      {
        key: 'ANDROID_HOME',
        label: 'Android SDK path (optional)',
        description:
          'Leave empty to use the SDK from the environment. Air Flutter can auto-detect this for you.',
        placeholder: 'C:\\Users\\you\\AppData\\Local\\Android\\Sdk',
        required: false
      },
      {
        key: 'ADB_PATH',
        label: 'Full path to adb executable (optional)',
        description:
          'Leave empty to use adb from PATH. Air Flutter can auto-detect this for you.',
        placeholder: 'C:\\Users\\you\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe',
        required: false
      },
      {
        key: 'ANDROID_SERIAL',
        label: 'Target device serial (optional)',
        description:
          'Pin a specific device when several are connected. See `adb devices`.',
        placeholder: 'emulator-5554',
        required: false
      }
    ],
    defaultInstructions:
      'Before any destructive device action (uninstall, clear data, reboot), state the exact command and the target device serial, and wait for confirmation.',
    instructionTemplates: [
      {
        label: 'Confirm destructive actions',
        description: 'Require confirmation before uninstall, clear or reboot.',
        value:
          'Before running any destructive device command such as `pm clear`, `uninstall`, `reboot` or `am force-stop`, print the exact command and the target device serial and wait for explicit confirmation.'
      },
      {
        label: 'Filter logcat by package',
        description: 'Only surface logs for this app, not the whole device.',
        value:
          'When reading logcat, filter to this application’s package and its Flutter engine tags. Do not dump unfiltered device logs unless asked.'
      }
    ]
  },
  {
    id: 'marionette-mcp',
    name: 'Marionette MCP Server',
    category: 'Device & QA',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://pub.dev/packages/marionette_flutter',
    description:
      'Drive a running Flutter app: inspect the widget tree, tap, type, scroll and screenshot.',
    transport: 'stdio',
    // The official bridge is a Dart package activated globally, not an npm one.
    runtime: 'dart-bridge',
    command: 'marionette_mcp',
    args: [],
    env: {},
    parameters: [],
    companionPackage: {
      packageName: 'marionette_flutter',
      addCommand: 'flutter pub add marionette_flutter',
      docsUrl: 'https://pub.dev/packages/marionette_flutter',
      requiredImport: "import 'package:marionette_flutter/marionette_flutter.dart';",
      bindingCall: 'MarionetteBinding.ensureInitialized()',
      mainDartSnippet: `void main() {
  if (kDebugMode) {
    MarionetteBinding.ensureInitialized();
  } else {
    WidgetsFlutterBinding.ensureInitialized();
  }
  runApp(const MyApp());
}`,
      setupSteps: [
        'Add the package to your app: flutter pub add marionette_flutter',
        'Open lib/main.dart and add the marionette_flutter import.',
        'Initialize MarionetteBinding in main() inside a kDebugMode check, so it never runs in release builds.',
        'Activate the MCP bridge: dart pub global activate marionette_mcp',
        'In Antigravity, register the server under Global scope so it lands in ~/.gemini/config/mcp_config.json, then restart Antigravity.',
        'Run your app in debug mode (flutter run) and copy the VM service URI it prints.',
        'Ask your agent to connect using that URI, then it can drive the app.'
      ]
    },
    defaultInstructions:
      'Drive the running app the way a real user would: tap real widgets, wait for frames to settle, and verify state through the widget tree rather than by reading source code.',
    instructionTemplates: [
      {
        label: 'Verify visually before concluding',
        description: 'Confirm UI state through the widget tree, not assumptions.',
        value:
          'After every interaction, inspect the widget tree to confirm the resulting state before concluding it worked. Never assume a tap succeeded without verifying the tree changed as expected.'
      },
      {
        label: 'Debug-build only',
        description: 'Never leave testing hooks enabled in a release build.',
        value:
          'Assume the app exposes Marionette only in debug builds, guarded by kDebugMode. Never suggest removing that guard or shipping the binding in a release build.'
      }
    ]
  },
  {
    id: 'mobile-mcp',
    name: 'Mobile MCP Server (Android / iOS)',
    category: 'Device & QA',
    source: 'vendor',
    maintenance: 'active',
    sourceUrl: 'https://github.com/mobile-next/mobile-mcp',
    description:
      'Platform-agnostic device automation for emulators, simulators and real Android/iOS devices.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', '@mobilenext/mobile-mcp@latest'],
    env: {},
    parameters: [
      {
        key: 'MOBILEMCP_DISABLE_TELEMETRY',
        label: 'Disable anonymous telemetry',
        description:
          'Set to 1 to opt out of the server’s anonymous usage telemetry.',
        placeholder: '1',
        defaultValue: '1',
        required: false
      },
      {
        key: 'ANDROID_HOME',
        label: 'Android SDK path (optional)',
        description:
          'Only needed when the Android SDK is not already discoverable via the environment.',
        placeholder: 'C:\\Users\\you\\AppData\\Local\\Android\\Sdk',
        required: false
      }
    ],
    defaultInstructions:
      'Before installing, uninstalling or clearing app data on a device, state the exact target device and package and wait for confirmation. Prefer accessibility-based element targeting over raw coordinates.',
    instructionTemplates: [
      {
        label: 'Accessibility-first interaction',
        description: 'Read the accessibility tree instead of guessing coordinates.',
        value:
          'Drive the device from the accessibility tree: list elements on screen and target them by their ref rather than by raw coordinates. Only fall back to coordinates when no accessible element matches.'
      },
      {
        label: 'Confirm destructive device actions',
        description: 'Require confirmation before uninstall or clear-data.',
        value:
          'Before running any destructive tool such as mobile_uninstall_app or mobile_clear_app_data, print the target device and package and wait for explicit confirmation.'
      },
      {
        label: 'Keep telemetry off',
        description: 'Do not re-enable anonymous telemetry.',
        value:
          'Leave MOBILEMCP_DISABLE_TELEMETRY enabled. Never suggest removing it or re-enabling anonymous telemetry.'
      }
    ]
  },
];
