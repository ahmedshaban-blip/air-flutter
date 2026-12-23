export interface FlavorBatchFailure {
  flavor: string
  message: string
}

export interface FlavorBatchResult {
  built: string[]
  failed: FlavorBatchFailure[]
}

/**
 * Runs one build per flavor, in order, and keeps going after a failure so the
 * user learns which flavors built and which did not in a single pass.
 */
export async function runBatchFlavors(
  flavors: string[],
  run: (flavor: string) => Promise<void>
): Promise<FlavorBatchResult> {
  const built: string[] = []
  const failed: FlavorBatchFailure[] = []

  for (const flavor of flavors) {
    try {
      await run(flavor)
      built.push(flavor)
    } catch (error) {
      failed.push({ flavor, message: error instanceof Error ? error.message : String(error) })
    }
  }

  return { built, failed }
}

/** One line that names every flavor that built and every flavor that did not. */
export function formatBatchSummary(total: number, result: FlavorBatchResult): string {
  const built = result.built.length > 0 ? result.built.join(', ') : 'none'
  const parts = [`Built ${result.built.length}/${total} flavor APKs: ${built}.`]
  if (result.failed.length > 0) {
    const failures = result.failed.map(failure => `${failure.flavor} (${failure.message})`).join('; ')
    parts.push(`Failed: ${failures}.`)
  }
  return parts.join(' ')
}
