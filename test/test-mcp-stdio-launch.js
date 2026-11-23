const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { resolveStdioCommand, resolveExecutablePath } = require('../out/mcp/executableResolver');

const run = (command, args) =>
  new Promise(resolve => {
    execFile(command, args, { windowsHide: true, timeout: 20000 }, (error, stdout, stderr) =>
      resolve({ error, output: `${stdout || ''}${stderr || ''}` })
    );
  });

(async () => {
  if (process.platform !== 'win32') {
    // POSIX: the resolver must be a strict no-op.
    assert.deepStrictEqual(resolveStdioCommand('anything', ['--x', 'a b']), {
      command: 'anything',
      args: ['--x', 'a b']
    });
    console.log('MCP stdio launch tests passed (POSIX no-op contract).');
    return;
  }

  // A `.bat` shim inside a directory whose name contains a space, the way a real
  // user profile looks. It reports each argument separately, because that is how a
  // quoting bug shows up: `value with space` must arrive as a single argument.
  const shimDir = path.join(os.tmpdir(), 'air-flutter shim probe');
  fs.rmSync(shimDir, { recursive: true, force: true });
  fs.mkdirSync(shimDir, { recursive: true });
  const shimName = 'air-flutter-probe';
  const shimPath = path.join(shimDir, `${shimName}.bat`);
  fs.writeFileSync(
    shimPath,
    '@echo off\r\necho P1=[%1]\r\necho P2=[%2]\r\necho P3=[%3]\r\necho P4=[%4]\r\n'
  );

  const savedPath = process.env.PATH;
  process.env.PATH = `${shimDir}${path.delimiter}${savedPath}`;
  try {
    const launched = resolveStdioCommand(shimName, ['--flag', 'value with space', '-y']);

    // A `.bat` cannot be spawned directly on Windows, so it must go through cmd.exe.
    assert.ok(
      /(^|[\\/])cmd(\.exe)?$/i.test(launched.command),
      `a .bat shim must launch through cmd.exe, got "${launched.command}"`
    );
    assert.deepStrictEqual(launched.args.slice(0, 3), ['/d', '/c', 'call']);

    // The shim path must travel unquoted: the spawner quotes it when it contains
    // spaces, and pre-quoting makes Node escape the quotes into the file name.
    assert.ok(
      !launched.args[3].includes('"'),
      `the shim path must not be pre-quoted, got ${JSON.stringify(launched.args[3])}`
    );
    assert.strictEqual(path.resolve(launched.args[3]), path.resolve(shimPath));
    assert.deepStrictEqual(launched.args.slice(4), ['--flag', 'value with space', '-y']);

    // Prove it actually launches and that every argument survives intact.
    const { error, output } = await run(launched.command, launched.args);
    assert.ok(!error, `launching the shim failed: ${error && error.message}`);
    assert.match(output, /P1=\[--flag\]/, `argv[1] was lost:\n${output}`);
    assert.match(output, /P2=\["?value with space"?\]/, `an argument containing spaces was split:\n${output}`);
    assert.match(output, /P3=\[-y\]/, `the last argument was swallowed:\n${output}`);
    assert.match(output, /P4=\[\]/, `an extra argument appeared:\n${output}`);

    // No arguments at all must not leak the `call` keyword into the script.
    const noArgs = resolveStdioCommand(shimName, []);
    const noArgsResult = await run(noArgs.command, noArgs.args);
    assert.ok(!noArgsResult.error, `launching without arguments failed: ${noArgsResult.error && noArgsResult.error.message}`);
    assert.match(noArgsResult.output, /P1=\[\]/, `the script received a phantom argument:\n${noArgsResult.output}`);
  } finally {
    process.env.PATH = savedPath;
  }

  // A genuine `.exe` on PATH is launched directly, with no cmd.exe wrapper.
  const nodeExe = resolveExecutablePath('node');
  if (nodeExe && /\.exe$/i.test(nodeExe)) {
    assert.deepStrictEqual(resolveStdioCommand('node', ['--version']), {
      command: 'node',
      args: ['--version']
    });
  }

  // A real-world shim installed under a path with spaces (Node's default
  // `C:\Program Files\nodejs\npx.cmd`): the shape must launch it, which is what
  // the previous pre-quoted form could not do.
  const npx = resolveExecutablePath('npx');
  if (npx && /\.cmd$/i.test(npx) && /\s/.test(npx)) {
    const launchedNpx = resolveStdioCommand('npx', ['--version']);
    const result = await run(launchedNpx.command, launchedNpx.args);
    assert.ok(!result.error, `launching ${npx} failed: ${result.error && result.error.message}`);
    assert.match(result.output, /\d+\.\d+\.\d+/, `npx reported no version:\n${result.output}`);
  }

  // A name that resolves to nothing keeps its original shape.
  assert.deepStrictEqual(resolveStdioCommand('air-flutter-missing-shim', ['-y']), {
    command: 'air-flutter-missing-shim',
    args: ['-y']
  });

  console.log('MCP stdio launch tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
