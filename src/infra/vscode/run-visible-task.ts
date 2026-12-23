import * as vscode from 'vscode'

export async function runVisibleTask(
  name: string,
  commandLine: string,
  cwd?: string
): Promise<void> {
  const task = createShellTask(name, commandLine, cwd)
  await waitForTask(task, name)
}

function createShellTask(name: string, commandLine: string, cwd?: string): vscode.Task {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0]
  const task = new vscode.Task(
    { type: 'shell', task: commandLine },
    workspaceFolder || vscode.TaskScope.Workspace,
    `Air Flutter - ${name}`,
    'Air Flutter',
    new vscode.ShellExecution(commandLine, cwd ? { cwd } : undefined)
  )
  task.presentationOptions = {
    reveal: vscode.TaskRevealKind.Always,
    panel: vscode.TaskPanelKind.Dedicated,
    clear: true
  }
  return task
}

async function waitForTask(task: vscode.Task, name: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let execution: vscode.TaskExecution | undefined
    const subscription = vscode.tasks.onDidEndTaskProcess(event => {
      if (!execution || event.execution !== execution) return
      subscription.dispose()
      if (event.exitCode === 0) resolve()
      else reject(new Error(`${name} failed with exit code ${event.exitCode ?? 'unknown'}.`))
    })
    vscode.tasks.executeTask(task).then(
      started => { execution = started },
      error => {
        subscription.dispose()
        reject(error)
      }
    )
  })
}

/** Characters a shell leaves alone, so an argument made of them needs no quotes. */
const BARE_ARGUMENT = /^[A-Za-z0-9_@%+=:,./-]+$/;

function quoteShellArgument(value: string): string {
  if (BARE_ARGUMENT.test(value)) return value;
  if (process.platform === 'win32') {
    // cmd.exe and PowerShell both read a doubled quote inside a quoted argument
    // as one literal quote.
    return `"${value.replace(/"/g, '""')}"`;
  }
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Builds the command line for a shell task.
 *
 * Only an argument that needs quoting gets it: `flutter build apk --release`
 * stays readable, while a configured Flutter path with spaces
 * (`C:\Program Files\flutter\bin\flutter.bat`, an FVM SDK inside a project
 * path with spaces) is quoted as one word. Quoting is applied per platform, so
 * the same code is correct under bash and under cmd/PowerShell.
 */
export function formatShellCommandLine(executable: string, args: string[] = []): string {
  return [executable, ...args].map(quoteShellArgument).join(' ');
}
