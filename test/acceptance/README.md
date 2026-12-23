# Package 4 acceptance suites

Acceptance tests for the build, flavors and workflow-generator defects listed in
todo `todo-01MAGRQEF98R18Q3TW072WBR69`. They were written against
`instinct/icon-splash-native-mode` and are meant to be run before and after the
fixes.

## Run

```bash
npm install          # once
npm run compile      # builds out/, which every suite requires
node test/acceptance/run.js
```

Useful flags:

```bash
node test/acceptance/run.js --only=09      # one area
node test/acceptance/run.js --json         # machine-readable result
node test/acceptance/p4-06-build-filter.js # one suite, directly
```

Each suite prints `CHECK|name|PASS` / `CHECK|name|FAIL|message` lines and a
`SUMMARY|suite|passed|total` line, and exits non-zero on any failure. The runner
runs each suite in its own process, so one crash cannot hide the rest.

## Environment

Nothing here needs a device, a network, a Dart or Flutter SDK, or a JDK:

- `dart`, `flutter` and `keytool` are shell scripts written into a temp dir and
  put first on `PATH`; they record their argv and exit with a chosen code.
- Flutter projects are temp dirs with a `pubspec.yaml` and a real-shaped
  `android/app/build.gradle` (or `.kts`).
- The workflow form and the cockpit are driven in jsdom from the real
  `media/modules/*.js` and the real view HTML.
- The extension-host classes are loaded with a `vscode` stub (`installVscodeStub`
  in `helpers.js`), and `runVisibleTask` is swapped for a recorder.

## Areas

| File | Defect it pins down |
| --- | --- |
| `p4-01-workflow-targets.js` | Generate fails on every target but Windows because the form posts `windowsPackageFormat` and the generator rejects it; one file per platform; the two-file Android layout. |
| `p4-02-ndk-preservation.js` | A pinned `ndkVersion` is destroyed, there is no backup, web/quality rewrite `build.gradle`, and a failed generation leaves the edit behind. |
| `p4-03-branch-and-basehref.js` | An unvalidated target branch and a `webBaseHref` interpolated into a shell string (checked by running the generated command through bash). |
| `p4-04-command-dispatch.js` | Every id the palette can dispatch reaches a handler; `buildAppBundle` reports "Unknown command". |
| `p4-05-build-runner-lifecycle.js` | After a panel close the next panel is deaf; the build must still be observable and stoppable from it. |
| `p4-06-build-filter.js` | `shell: true` lets a filter run a second command and splits a filter containing a space. |
| `p4-07-clean-cache.js` | Clean Cache deletes the cache mid-build, and a missing project path is reported as "Already clean". |
| `p4-08-cockpit-webview.js` | stderr indistinguishable from stdout, a non-zero exit never reported, no watch mode in the terminal, and `--delete-conflicting-outputs` ignoring its checkbox. |
| `p4-09-flavors.js` | The Gradle block lands outside `android { }`, a comment counts as configured, a spaced entrypoint splits, a batch build does not name successes and failures, and an entrypoint imports a missing `main.dart`. |
| `p4-10-signing.js` | A finished setup writes no `key.properties`, no `.gitignore` entry and no `signingConfigs`, and the passwords are cleared from the form before the user confirms they are saved. |

## Seams these suites assume

Three assertions pin where a fix has to land. They are called out here so a
partial fix is read as a partial fix rather than a test bug:

1. `p4-01` reads the payload from the real form and feeds it to the generator, so
   it accepts a fix in either layer. The separate check *"form payload for
   `<platform>`: windows-only options are not sent"* requires the Windows-only
   options to be dropped before they reach a non-Windows target.
2. `p4-05` models a panel as a handler instance. For a second panel to see a build
   that started before the close, the `BuildRunnerService` has to outlive the
   panel (shared instance, and `dispose()` unsubscribes without stopping it).
3. `p4-08` calls `openInTerminal(watch, filter, deleteConflictingOutputs)`, the
   argument list the controller dispatch uses today plus the checkbox state.

The workflow generator has no iOS target: its platform set is android, web,
windows, macos, linux and quality. The iOS platform belongs to the icon and
splash studio, so no workflow-target check exists for it.
