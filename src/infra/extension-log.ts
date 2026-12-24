/**
 * One place failures go, so a component that cannot start is never silent.
 *
 * Activation used to be a single try block: the first throw skipped every
 * controller after it, and the sidebar view was left without a provider while
 * the only trace was a console line nobody sees. Everything caught during
 * activation now lands in the "Air Flutter" output channel with its stack, and
 * the webviews can report their own startup failures into the same place.
 */
import * as vscode from 'vscode'

let channel: vscode.OutputChannel | undefined

/** Called once during activation. Disposal is owned by the extension context. */
export function setLogChannel(next: vscode.OutputChannel | undefined): void {
  channel = next
}

export function logLine(message: string): void {
  try {
    channel?.appendLine(message)
  } catch {
    // Logging must never be the reason something fails.
  }
}

/**
 * Records a failure with its stack and returns the text that was logged, so a
 * caller can name the same thing in a notification.
 */
export function logFailure(component: string, error: unknown): string {
  const detail =
    error instanceof Error
      ? `${error.message}\n${error.stack || ''}`.trim()
      : String(error)
  const line = `[${new Date().toISOString()}] ${component} failed: ${detail}`
  logLine(line)
  return detail
}

/** Brings the channel into view: only worth doing when something broke. */
export function revealLog(): void {
  try {
    channel?.show(true)
  } catch {
    // Same rule as above: a viewer that cannot open is not an error.
  }
}
