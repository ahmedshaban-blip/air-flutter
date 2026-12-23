/**
 * Bug report truthfulness.
 *
 * Three ways the packaged report used to mislead the user: the screenshot link
 * pointed at a folder that did not exist, one slow optional adb command threw
 * away the whole capture, and Cookie headers and URL query strings went into a
 * file the user is expected to paste into an issue.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { BugReportPackager } = require('../out/domain/bug-report-packager');

class ScriptedRunner {
  constructor(options = {}) {
    this.options = options;
    this.logcat = options.logcat || [
      '11-04 10:00:00.000  123  123 E AndroidRuntime: password=hunter2'
    ].join('\n');
  }

  async run(args) {
    const command = args.join(' ');
    if (command.includes('logcat')) {
      if (this.options.failLogcat) throw new Error('adb: logcat timed out after 3000ms');
      return this.logcat;
    }
    if (command.includes('getprop')) {
      if (this.options.failGetprop) throw new Error('adb: command timed out after 3000ms');
      return [
        '[ro.product.manufacturer]: [Google]',
        '[ro.product.model]: [Pixel 8]',
        '[ro.build.version.release]: [15]',
        '[ro.build.version.sdk]: [35]'
      ].join('\n');
    }
    if (command.includes('wm size')) {
      if (this.options.failScreenSize) throw new Error('adb: command timed out after 3000ms');
      return 'Physical size: 1080x2400\n';
    }
    if (command.includes('dumpsys battery')) return 'status: 2\nlevel: 87\n';
    return '';
  }

  async captureScreenshot(_serial, destination) {
    if (this.options.failScreenshot) throw new Error('Screenshot capture timed out.');
    fs.writeFileSync(destination, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  }
}

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

(async () => {
  // 1. The image link in the report resolves to the screenshot on disk.
  {
    const directory = tempDir('air-flutter-report-link-');
    const result = await new BugReportPackager(new ScriptedRunner()).create(directory, 'device-1', {
      outputDirectory: directory
    });
    const markdown = fs.readFileSync(result.reportPath, 'utf8');
    const link = markdown.match(/!\[Screenshot\]\(([^)]+)\)/);
    assert.ok(link, 'the report must contain a screenshot link');
    const resolved = path.resolve(path.dirname(result.reportPath), link[1]);
    assert.strictEqual(
      resolved,
      path.resolve(result.screenshotPath),
      `the link "${link[1]}" must resolve to the screenshot at ${result.screenshotPath}`
    );
    assert.ok(fs.existsSync(resolved), 'following the link must land on a real file');
    console.log('  ✓ the screenshot link resolves from the report folder');
  }

  // 1b. The link is computed from the two real paths, so it still works when
  //     the caller writes them apart instead of side by side.
  {
    const reportPath = path.join('/tmp', 'some', 'report.md');
    const screenshotPath = path.join('/tmp', 'shots', 'bug.png');
    const link = BugReportPackager.screenshotLink(reportPath, screenshotPath);
    assert.strictEqual(
      path.resolve(path.dirname(reportPath), link),
      path.resolve(screenshotPath),
      'a report and screenshot in different folders still link to the real file'
    );
    console.log('  ✓ the link follows the files when they are written apart');
  }

  // 2. One optional command timing out costs that line, not the whole report.
  {
    const directory = tempDir('air-flutter-report-partial-');
    const runner = new ScriptedRunner({ failGetprop: true, failScreenSize: true });
    const result = await new BugReportPackager(runner).create(directory, 'device-1', { outputDirectory: directory });

    assert.ok(fs.existsSync(result.reportPath), 'the report is still written');
    assert.ok(fs.existsSync(result.screenshotPath), 'the screenshot is still there');
    assert.strictEqual(result.missingDiagnostics.length, 2, 'both failures are recorded');
    assert.match(result.markdown, /Diagnostics that did not answer/);
    assert.match(result.markdown, /device properties \(getprop\)/);
    assert.match(result.markdown, /screen size \(wm size\)/);
    assert.match(result.markdown, /\*\*Device\*\*: Unknown Unknown/, 'a missing getprop degrades to Unknown');
    assert.match(result.markdown, /\*\*Screen Resolution\*\*: Unknown/);
    assert.match(result.markdown, /87% \(Charging\)/, 'the commands that did answer are still used');
    assert.match(result.markdown, /password=\*\*\*/, 'the logcat that came back is still redacted and included');
    console.log('  ✓ a timed-out optional command still produces a full report');
  }

  // 2b. The screenshot is the one thing that cannot be missing.
  {
    const directory = tempDir('air-flutter-report-noshot-');
    let failed = false;
    try {
      await new BugReportPackager(new ScriptedRunner({ failScreenshot: true })).create(directory, 'device-1', {
        outputDirectory: directory
      });
    } catch (error) {
      failed = true;
      assert.match(String(error.message), /screenshot/i);
    }
    assert.ok(failed, 'a failed screenshot must reject instead of writing a report with a broken link');
    assert.deepStrictEqual(
      fs.readdirSync(directory).filter(name => name.endsWith('.md')),
      [],
      'no report file is left behind'
    );
    console.log('  ✓ a failed screenshot fails the capture instead of writing a broken report');
  }

  // 3. Cookie headers and URL query strings are redacted.
  {
    const logcat = [
      '11-04 10:00:00.000  123  123 I flutter: GET https://api.example.com/v1/orders?access_token=abc123&email=ahmed%40example.com',
      '11-04 10:00:00.001  123  123 I flutter: Cookie: session=deadbeef; theme=dark',
      '11-04 10:00:00.002  123  123 I flutter: Set-Cookie: auth=zzzsecret; Path=/; HttpOnly',
      '11-04 10:00:00.003  123  123 I flutter: Authorization: Bearer abc.def.ghi',
      '11-04 10:00:00.004  123  123 I flutter: {"refresh_token":"json-secret"}'
    ].join('\n');
    const redacted = BugReportPackager.redactSensitiveData(logcat);

    for (const secret of ['abc123', 'ahmed%40example.com', 'deadbeef', 'zzzsecret', 'abc.def.ghi', 'json-secret']) {
      assert.ok(!redacted.includes(secret), `"${secret}" must not survive redaction`);
    }
    assert.ok(
      redacted.includes('https://api.example.com/v1/orders?***'),
      `the endpoint survives, the query does not: ${redacted.split('\n')[0]}`
    );
    assert.match(redacted, /Cookie: \*\*\*/);
    assert.match(redacted, /Set-Cookie: \*\*\*/);
    assert.match(redacted, /Authorization: \*\*\*/);
    console.log('  ✓ Cookie headers and URL query strings are redacted');
  }

  // 3b. A clean line is left alone: redaction must not eat the report.
  {
    const line = '11-04 10:00:00.000  123  123 I flutter: built 42 widgets in 16ms';
    assert.strictEqual(BugReportPackager.redactSensitiveData(line), line);
    console.log('  ✓ a line with no secret is unchanged');
  }

  // 4. A report written into a git repository is covered by .gitignore, once.
  {
    const root = tempDir('air-flutter-report-git-');
    fs.mkdirSync(path.join(root, '.git'), { recursive: true });
    fs.writeFileSync(path.join(root, '.gitignore'), 'build/\n.dart_tool/\n');

    const first = await new BugReportPackager(new ScriptedRunner()).create(root, 'device-1');
    assert.ok(first.gitIgnored, 'the report folder must be reported as ignored');
    assert.ok(
      first.reportPath.startsWith(path.join(root, '.air-flutter', 'diagnostics')),
      `the default report folder is inside the project: ${first.reportPath}`
    );
    const after = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
    assert.match(after, /^\.air-flutter\/diagnostics\/$/m, `the rule was not added:\n${after}`);
    assert.match(after, /^build\/$/m, 'the existing rules are kept');

    await new BugReportPackager(new ScriptedRunner()).create(root, 'device-1');
    const twice = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
    assert.strictEqual(
      twice.match(/^\.air-flutter\/diagnostics\/$/gm).length,
      1,
      'a second report must not duplicate the rule'
    );
    console.log('  ✓ a report in a git repository is covered by .gitignore, once');
  }

  // 4b. A plain folder that is not a git repository gets no .gitignore.
  {
    const root = tempDir('air-flutter-report-plain-');
    const result = await new BugReportPackager(new ScriptedRunner()).create(root, 'device-1');
    assert.strictEqual(result.gitIgnored, false);
    assert.ok(!fs.existsSync(path.join(root, '.gitignore')), 'no ignore file is invented outside git');
    console.log('  ✓ a folder that is not a git repository gets no ignore file');
  }

  console.log('✅ Bug report truthfulness tests passed.');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
