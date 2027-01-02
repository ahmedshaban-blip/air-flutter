import * as fs from 'fs'
import { resolveKeytoolPath, runKeytool } from './keytool'

/** One entry in an existing keystore, as keytool -list -v reports it. */
export interface KeystoreAliasInfo {
  alias: string
  entryType?: string
  keyAlgorithm?: string
  sha1?: string
  sha256?: string
  validFrom?: string
  validUntil?: string
}

export interface KeystoreInspection {
  keyPath: string
  storeType?: string
  aliases: KeystoreAliasInfo[]
}

export interface InspectKeystoreInput {
  keyPath: string
  storePassword: string
  keytoolPath?: string
}

function matchLine(body: string, label: string): string | undefined {
  return new RegExp(`^${label}:\\s*(.+)$`, 'm').exec(body)?.[1]?.trim()
}

/**
 * Parses `keytool -list -v` output.
 *
 * Each alias starts with `Alias name:`; the certificate fingerprints and the
 * validity window belong to the alias block that follows it, so the text is
 * split on those headers rather than scanned as a whole.
 */
export function parseKeytoolListOutput(raw: string): Omit<KeystoreInspection, 'keyPath'> {
  const storeType = /^Keystore type:\s*(.+)$/m.exec(raw)?.[1]?.trim()
  const aliases: KeystoreAliasInfo[] = []

  for (const block of raw.split(/^Alias name:\s*/m).slice(1)) {
    const newline = block.indexOf('\n')
    const alias = (newline === -1 ? block : block.slice(0, newline)).trim()
    if (!alias) continue
    const body = newline === -1 ? '' : block.slice(newline + 1)
    const validity = /Valid from:\s*(.+?)\s+until:\s*(.+)$/m.exec(body)
    aliases.push({
      alias,
      entryType: matchLine(body, 'Entry type'),
      keyAlgorithm: matchLine(body, 'Subject Public Key Algorithm'),
      sha1: /SHA1:\s*([0-9A-Fa-f:]{20,})/m.exec(body)?.[1]?.trim(),
      sha256: /SHA256:\s*([0-9A-Fa-f:]{40,})/m.exec(body)?.[1]?.trim(),
      validFrom: validity?.[1]?.trim(),
      validUntil: validity?.[2]?.trim()
    })
  }

  return { storeType, aliases }
}

/**
 * Reads an existing keystore: aliases, algorithm, validity and the SHA-1 /
 * SHA-256 fingerprints Play and Firebase ask for.
 *
 * The password goes through the same environment variable the generator uses,
 * so it never reaches the command line or an error message.
 */
export async function inspectKeystore(input: InspectKeystoreInput): Promise<KeystoreInspection> {
  const keyPath = input.keyPath?.trim()
  if (!keyPath) {
    throw new Error('Choose a keystore file to inspect.')
  }
  if (!fs.existsSync(keyPath)) {
    throw new Error(`No keystore file was found at ${keyPath}.`)
  }
  if (!input.storePassword) {
    throw new Error('The keystore password is required to read the key.')
  }

  const run = await runKeytool(
    input.keytoolPath ?? resolveKeytoolPath(),
    ['-list', '-v', '-keystore', keyPath, '-storepass:env', 'AIR_FLUTTER_STORE_PASSWORD'],
    input.storePassword
  )

  return { keyPath, ...parseKeytoolListOutput(run.stdout) }
}
