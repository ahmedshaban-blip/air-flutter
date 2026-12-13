/** Option readers shared by the workflow generator and its step modules. */

  export function getFlutterSdkConfig(value?: string): {
    label: string
    key: 'channel' | 'flutter-version'
    value: string
  } {
    const raw = (value || 'stable').trim()
    const channels = ['stable', 'beta', 'dev', 'master']
    const channel = channels.find(candidate => candidate === raw.toLowerCase())
    if (channel) {
      return { label: channel, key: 'channel', value: channel }
    }
    if (!/^[0-9A-Za-z][0-9A-Za-z._+-]*$/.test(raw)) {
      throw new Error('Flutter version must be a release tag such as 3.24.0, or a channel: stable, beta, dev, or master.')
    }
    return { label: raw, key: 'flutter-version', value: raw }
  }

  export function getIntegerOption(
    value: number | undefined,
    fallback: number,
    min: number,
    max: number | undefined,
    label: string
  ): number {
    const resolvedValue = value ?? fallback
    if (!Number.isInteger(resolvedValue) || resolvedValue < min || (max !== undefined && resolvedValue > max)) {
      const range = max === undefined ? `at least ${min}` : `between ${min} and ${max}`
      throw new Error(`${label} must be an integer ${range}.`)
    }
    return resolvedValue
  }
