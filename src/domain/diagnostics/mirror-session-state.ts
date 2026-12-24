/**
 * Whether a mirror session is live, shared by everything that would otherwise
 * poke the phone on a timer.
 *
 * The video runs over the adb transport, so an `adb devices -l` fired every
 * 30 s by the status bar can block for seconds behind the stream. Those callers
 * only need to know one thing, so this keeps it in one place instead of
 * threading a flag through every controller.
 */

let activeSessions = 0

export function markMirrorSessionStarted(): void {
  activeSessions++
}

export function markMirrorSessionEnded(): void {
  activeSessions = Math.max(0, activeSessions - 1)
}

export function isMirrorSessionActive(): boolean {
  return activeSessions > 0
}

/** Tests only: forget every session. */
export function resetMirrorSessions(): void {
  activeSessions = 0
}
