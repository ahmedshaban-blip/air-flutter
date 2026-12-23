import * as net from 'net'
import { NetworkValidationError } from './errors'

const HOSTNAME_MAX = 253
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i
const PORT = /^\d{1,5}$/

/** A DNS host name: dot-separated labels, no scheme, no path, no spaces. */
export function isHostname(value: string): boolean {
  const raw = (value || '').trim().replace(/\.$/, '')
  if (!raw || raw.length > HOSTNAME_MAX) {
    return false
  }
  return raw.split('.').every(label => LABEL.test(label))
}

/** An IP address (v4 or v6) or a host name. */
export function isHost(value: string): boolean {
  const raw = (value || '').trim()
  if (!raw) {
    return false
  }
  return net.isIP(raw) !== 0 || isHostname(raw)
}

export function parsePort(value: string | number): number | null {
  const raw = String(value === undefined || value === null ? '' : value).trim()
  if (!PORT.test(raw)) {
    return null
  }
  const port = Number(raw)
  return port >= 1 && port <= 65535 ? port : null
}

/**
 * A proxy target as the device will receive it: `host:port`, with IPv6 hosts
 * bracketed so `[::1]:8888` stays parseable.
 */
export function formatEndpoint(host: string, port: number | string): string {
  const cleanHost = (host || '').trim()
  const cleanPort = String(port).trim()
  return net.isIP(cleanHost) === 6 ? `[${cleanHost}]:${cleanPort}` : `${cleanHost}:${cleanPort}`
}

/** Split an `host:port` endpoint back into its parts (accepts `[::1]:8888`). */
export function splitEndpoint(endpoint: string): { host: string; port: number } | null {
  const raw = (endpoint || '').trim()
  const bracketed = /^\[([^\]]+)\]:(\d{1,5})$/.exec(raw)
  if (bracketed) {
    const port = parsePort(bracketed[2])
    return port === null ? null : { host: bracketed[1], port }
  }
  const index = raw.lastIndexOf(':')
  if (index <= 0) {
    return null
  }
  const port = parsePort(raw.slice(index + 1))
  return port === null ? null : { host: raw.slice(0, index), port }
}

export function validateProxyTarget(host: string, port: string | number): { host: string; port: number } {
  const cleanHost = (host || '').trim()
  if (!isHost(cleanHost)) {
    throw new NetworkValidationError(
      'host',
      `"${cleanHost}" is not an IP address or host name. Use something like 192.168.1.15 or proxy.local.`
    )
  }
  const cleanPort = parsePort(port)
  if (cleanPort === null) {
    throw new NetworkValidationError('port', `"${port}" is not a port between 1 and 65535.`)
  }
  return { host: cleanHost, port: cleanPort }
}

/**
 * A private-DNS host name that Android will accept. A typo here breaks every
 * lookup on the device and looks exactly like the phone being offline, so it is
 * checked before anything is written.
 */
export function validateDnsHostname(value: string): string {
  const raw = (value || '').trim()
  if (!raw) {
    throw new NetworkValidationError('dns', 'A DNS host name is required (for example dns.google).')
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) || raw.includes('/') || raw.includes(' ') || raw.includes('@')) {
    throw new NetworkValidationError(
      'dns',
      `"${raw}" is not a DNS host name. Enter only the host, for example dns.google.`
    )
  }
  if (!isHostname(raw)) {
    throw new NetworkValidationError(
      'dns',
      `"${raw}" is not a valid DNS host name. Labels are letters, digits and hyphens, and the name ends with a dot-separated suffix.`
    )
  }
  return raw
}
