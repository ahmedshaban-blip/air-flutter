import { ExtensionContext } from 'vscode';

export interface RememberedDevice {
  identity: string;
  name: string;
  model?: string;
  serial?: string;
  alias?: string;
  mac?: string;
  ip: string;
  port: number;
  endpoint: string;
  firstConnectedAt: number;
  lastConnectedAt: number;
  autoReconnect: boolean;
}

export interface RememberedDeviceInput {
  identity: string;
  name: string;
  model?: string;
  serial?: string;
  alias?: string;
  mac?: string;
  ip: string;
  port: number;
  endpoint: string;
}

const STORAGE_KEY = 'airFlutter.rememberedDevices.v1';
const LEGACY_KEYS = [
  'airFlutter.lastConnectedDevice',
  'airFlutter.lastEndpoint',
  'airFlutter.savedDevice',
];

export function extractSerialFromMdnsName(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) {
    return undefined;
  }
  const withoutPrefix = trimmed.startsWith('mdns:') ? trimmed.slice('mdns:'.length) : trimmed;
  const match = /^adb-([A-Za-z0-9._-]+)-[A-Za-z0-9._-]+(?:\._adb-tls-connect\._tcp(?:\.local\.?)?)?$/.exec(
    withoutPrefix,
  );
  if (!match || !match[1]) {
    return undefined;
  }
  const serial = match[1].trim();
  return serial.length > 0 ? serial : undefined;
}

function normalizeSerial(serial?: string): string | undefined {
  if (!serial) {
    return undefined;
  }
  const trimmed = serial.trim();
  if (!trimmed || trimmed.toLowerCase() === 'unknown') {
    return undefined;
  }
  return trimmed;
}

function normalizeAlias(alias?: string): string | undefined {
  if (alias === undefined) {
    return undefined;
  }
  const trimmed = alias.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function rememberDevice(
  list: readonly RememberedDevice[],
  input: RememberedDeviceInput,
  now: number = Date.now(),
): RememberedDevice[] {
  const serial = normalizeSerial(input.serial);
  const inputAlias = normalizeAlias(input.alias);

  const serialMatches: RememberedDevice[] = [];
  let identityMatch: RememberedDevice | undefined;
  let macMatch: RememberedDevice | undefined;

  for (const item of list) {
    if (serial && item.serial === serial) {
      serialMatches.push(item);
      continue;
    }
    if (item.identity === input.identity) {
      identityMatch = item;
      continue;
    }
    if (!serial && input.mac && item.mac && item.mac === input.mac) {
      macMatch = item;
    }
  }

  const matched = new Set<RememberedDevice>(serialMatches);
  if (identityMatch) {
    matched.add(identityMatch);
  }
  if (macMatch) {
    matched.add(macMatch);
  }

  const matchedList = Array.from(matched);

  let earliestFirstConnectedAt = now;
  let existingAlias: string | undefined;
  let existingSerial: string | undefined;
  let existingModel: string | undefined;
  let existingMac: string | undefined;
  let autoReconnect = true;

  if (matchedList.length > 0) {
    autoReconnect = matchedList.some((m) => m.autoReconnect);
    for (const m of matchedList) {
      if (m.firstConnectedAt < earliestFirstConnectedAt) {
        earliestFirstConnectedAt = m.firstConnectedAt;
      }
      if (!existingAlias && m.alias) {
        existingAlias = m.alias;
      }
      if (!existingSerial && m.serial) {
        existingSerial = m.serial;
      }
      if (!existingModel && m.model) {
        existingModel = m.model;
      }
      if (!existingMac && m.mac) {
        existingMac = m.mac;
      }
    }
  }

  const resolvedSerial = serial ?? existingSerial;
  const resolvedAlias = inputAlias !== undefined ? inputAlias : existingAlias;
  const resolvedIdentity = resolvedSerial ? `serial:${resolvedSerial}` : input.identity;

  const entry: RememberedDevice = {
    identity: resolvedIdentity,
    name: input.name,
    ...(input.model || existingModel ? { model: input.model || existingModel } : {}),
    ...(resolvedSerial ? { serial: resolvedSerial } : {}),
    ...(resolvedAlias ? { alias: resolvedAlias } : {}),
    ...(input.mac || existingMac ? { mac: input.mac || existingMac } : {}),
    ip: input.ip,
    port: input.port,
    endpoint: input.endpoint,
    firstConnectedAt: earliestFirstConnectedAt,
    lastConnectedAt: now,
    autoReconnect,
  };

  const next = list.filter((item) => !matched.has(item));
  next.unshift(entry);
  return next;
}

export function renameDevice(
  list: readonly RememberedDevice[],
  key: string,
  alias?: string,
): RememberedDevice[] {
  const trimmedKey = key.trim();
  if (!trimmedKey) {
    return [...list];
  }
  const normalizedAlias = normalizeAlias(alias);
  const serialKey = trimmedKey.startsWith('serial:')
    ? trimmedKey.slice('serial:'.length)
    : trimmedKey;

  return list.map((item) => {
    const matchesIdentity = item.identity === trimmedKey;
    const matchesSerial =
      Boolean(item.serial) && (item.serial === trimmedKey || item.serial === serialKey);
    if (!matchesIdentity && !matchesSerial) {
      return item;
    }
    if (!normalizedAlias) {
      const { alias: _removed, ...rest } = item;
      return rest;
    }
    return { ...item, alias: normalizedAlias };
  });
}

export function forgetDevice(
  list: readonly RememberedDevice[],
  identity: string,
): RememberedDevice[] {
  return list.filter((d) => d.identity !== identity);
}

export function setDeviceAutoReconnect(
  list: readonly RememberedDevice[],
  identity: string,
  autoReconnect: boolean,
): RememberedDevice[] {
  return list.map((d) => (d.identity === identity ? { ...d, autoReconnect } : d));
}

export function findDeviceForSighting(
  list: readonly RememberedDevice[],
  sighting: { identity?: string; mac?: string; ip?: string; serial?: string },
): RememberedDevice | undefined {
  const serial = normalizeSerial(sighting.serial);
  if (serial) {
    const bySerial = list.find(
      (d) => d.serial === serial || d.identity === `serial:${serial}`,
    );
    if (bySerial) {
      return bySerial;
    }
  }
  if (sighting.identity) {
    const byIdentity = list.find((d) => d.identity === sighting.identity);
    if (byIdentity) {
      return byIdentity;
    }
    const inferredSerial = extractSerialFromMdnsName(sighting.identity);
    if (inferredSerial) {
      const byInferred = list.find(
        (d) => d.serial === inferredSerial || d.identity === `serial:${inferredSerial}`,
      );
      if (byInferred) {
        return byInferred;
      }
    }
  }
  if (sighting.mac) {
    const byMac = list.find((d) => d.mac && d.mac === sighting.mac);
    if (byMac) {
      return byMac;
    }
  }
  if (sighting.ip) {
    return list.find((d) => d.ip === sighting.ip);
  }
  return undefined;
}

export function autoReconnectCandidates(
  list: readonly RememberedDevice[],
): RememberedDevice[] {
  return list
    .filter((d) => d.autoReconnect)
    .sort((a, b) => b.lastConnectedAt - a.lastConnectedAt);
}

function isRememberedDevice(value: unknown): value is RememberedDevice {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v.identity === 'string' &&
    typeof v.name === 'string' &&
    typeof v.ip === 'string' &&
    typeof v.port === 'number' &&
    typeof v.endpoint === 'string' &&
    typeof v.firstConnectedAt === 'number' &&
    typeof v.lastConnectedAt === 'number' &&
    typeof v.autoReconnect === 'boolean' &&
    (v.model === undefined || typeof v.model === 'string') &&
    (v.serial === undefined || typeof v.serial === 'string') &&
    (v.alias === undefined || typeof v.alias === 'string') &&
    (v.mac === undefined || typeof v.mac === 'string')
  );
}

export class RememberedDeviceStore {
  constructor(private readonly context: ExtensionContext) {}

  list(): RememberedDevice[] {
    const raw = this.context.globalState.get<unknown>(STORAGE_KEY);
    if (!Array.isArray(raw)) {
      return [];
    }
    return raw.filter(isRememberedDevice);
  }

  async remember(input: RememberedDeviceInput, now: number = Date.now()): Promise<RememberedDevice[]> {
    const next = rememberDevice(this.list(), input, now);
    await this.context.globalState.update(STORAGE_KEY, next);
    return next;
  }

  async rename(key: string, alias?: string): Promise<RememberedDevice[]> {
    const next = renameDevice(this.list(), key, alias);
    await this.context.globalState.update(STORAGE_KEY, next);
    return next;
  }

  async forget(identity: string): Promise<RememberedDevice[]> {
    const next = forgetDevice(this.list(), identity);
    await this.context.globalState.update(STORAGE_KEY, next);
    return next;
  }

  async setAutoReconnect(identity: string, autoReconnect: boolean): Promise<RememberedDevice[]> {
    const next = setDeviceAutoReconnect(this.list(), identity, autoReconnect);
    await this.context.globalState.update(STORAGE_KEY, next);
    return next;
  }

  async clearLegacyKeys(): Promise<void> {
    for (const key of LEGACY_KEYS) {
      if (this.context.globalState.get(key) !== undefined) {
        await this.context.globalState.update(key, undefined);
      }
    }
  }
}
