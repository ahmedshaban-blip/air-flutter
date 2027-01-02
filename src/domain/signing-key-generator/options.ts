import * as fs from 'fs'
import * as path from 'path'
import { SigningKeyOptions, SigningKeyStoreType, ValidatedSigningKeyOptions } from './types'

const LINE_BREAK = /[\r\n]/

export function validate(options: SigningKeyOptions): ValidatedSigningKeyOptions {
  const projectPath = options.projectPath?.trim()
  if (!projectPath || !fs.existsSync(path.join(projectPath, 'pubspec.yaml'))) {
    throw new Error('Select a valid Flutter project containing pubspec.yaml.')
  }
  if (!fs.existsSync(path.join(projectPath, 'android', 'app'))) {
    throw new Error('The selected Flutter project does not contain android/app.')
  }

  const requestedFileName = options.fileName?.trim() || 'upload-keystore.jks'
  const fileName = requestedFileName.toLowerCase().endsWith('.jks')
    ? requestedFileName
    : `${requestedFileName}.jks`
  if (path.basename(fileName) !== fileName || !/^[A-Za-z0-9._-]+\.jks$/i.test(fileName)) {
    throw new Error('Key file name may only contain letters, numbers, dots, underscores, and hyphens.')
  }

  const alias = options.alias?.trim()
  if (!alias || alias.length > 100) {
    throw new Error('Key alias is required and must be 100 characters or fewer.')
  }
  if (LINE_BREAK.test(alias)) {
    throw new Error('Key alias cannot contain a line break.')
  }
  if (!options.storePassword || options.storePassword.length < 6) {
    throw new Error('Keystore password must contain at least 6 characters.')
  }
  if (!options.keyPassword || options.keyPassword.length < 6) {
    throw new Error('Key password must contain at least 6 characters.')
  }
  if (LINE_BREAK.test(options.storePassword) || LINE_BREAK.test(options.keyPassword)) {
    throw new Error('Passwords cannot contain a line break: android/key.properties stores one value per line.')
  }

  const fullName = options.fullName?.trim()
  if (!fullName) {
    throw new Error('Certificate owner name is required.')
  }

  const countryCode = options.countryCode?.trim().toUpperCase() || ''
  if (countryCode && !/^[A-Z]{2}$/.test(countryCode)) {
    throw new Error('Country code must contain exactly two letters, for example EG or US.')
  }

  const validityDays = options.validityDays ?? 10000
  if (!Number.isInteger(validityDays) || validityDays < 1) {
    throw new Error('Validity period must be a positive whole number of days.')
  }

  const requestedStoreType = (options.storeType ?? 'PKCS12').toString().trim().toUpperCase()
  if (requestedStoreType !== 'PKCS12' && requestedStoreType !== 'JKS') {
    throw new Error('Keystore format must be PKCS12 or JKS.')
  }
  const storeType = requestedStoreType as SigningKeyStoreType

  const keySize = options.keySize ?? 2048
  if (keySize !== 2048 && keySize !== 4096) {
    throw new Error('RSA key size must be 2048 or 4096 bits.')
  }

  return {
    projectPath,
    fileName,
    alias,
    storePassword: options.storePassword,
    keyPassword: options.keyPassword,
    fullName,
    organizationalUnit: options.organizationalUnit?.trim() || '',
    organization: options.organization?.trim() || '',
    city: options.city?.trim() || '',
    state: options.state?.trim() || '',
    countryCode,
    validityDays,
    keySize,
    storeType
  }
}

export function createDistinguishedName(options: ValidatedSigningKeyOptions): string {
  const fields: Array<[string, string]> = [
    ['CN', options.fullName],
    ['OU', options.organizationalUnit],
    ['O', options.organization],
    ['L', options.city],
    ['ST', options.state],
    ['C', options.countryCode]
  ]
  return fields
    .filter(([, value]) => value.length > 0)
    .map(([key, value]) => `${key}=${escapeDistinguishedNameValue(value)}`)
    .join(',')
}

function escapeDistinguishedNameValue(value: string): string {
  let escaped = value.replace(/([,+=<>#;"\\])/g, '\\$1')
  escaped = escaped.replace(/^\s/, '\\ ').replace(/\s$/, '\\ ')
  return escaped
}
