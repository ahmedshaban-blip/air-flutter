import { FlutterKeystrokeSender } from './index';

/**
 * A terminal the extension can type into. `vscode.Terminal` satisfies this.
 */
export interface FlutterRunTerminalLike {
  name: string;
  sendText(text: string, addNewLine?: boolean): void;
}

/**
 * The panel starts the app two ways: a terminal literally named "Flutter Run",
 * and a task titled "Air Flutter - Run App". Both appear in
 * `vscode.window.terminals`, so match either by name, newest first.
 */
const RUN_TERMINAL_PATTERNS: RegExp[] = [
  /^flutter run\b/i,
  /flutter run/i,
  /(^|[\s-])run app\b/i
];

export function findFlutterRunTerminal(
  terminals: readonly FlutterRunTerminalLike[]
): FlutterRunTerminalLike | undefined {
  for (let index = terminals.length - 1; index >= 0; index -= 1) {
    const terminal = terminals[index];
    const name = (terminal && terminal.name ? terminal.name : '').trim();
    if (!name) {
      continue;
    }
    if (RUN_TERMINAL_PATTERNS.some(pattern => pattern.test(name))) {
      return terminal;
    }
  }
  return undefined;
}

/**
 * Types a single character (no newline) into the newest Flutter run terminal.
 * Returns false when there is no such terminal or the terminal refused it, so
 * the caller can say the overlay was never delivered instead of assuming it was.
 */
export function createFlutterRunKeystrokeSender(
  getTerminals: () => readonly FlutterRunTerminalLike[]
): FlutterKeystrokeSender {
  return async (char: string) => {
    if (!char) {
      return false;
    }
    let terminals: readonly FlutterRunTerminalLike[] = [];
    try {
      terminals = getTerminals() || [];
    } catch {
      return false;
    }
    const terminal = findFlutterRunTerminal(terminals);
    if (!terminal) {
      return false;
    }
    try {
      terminal.sendText(char, false);
      return true;
    } catch {
      return false;
    }
  };
}
