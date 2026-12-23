import { normalizeLocaleTag } from './adb-output';

/**
 * The webview posts whatever the DOM held, so a value can arrive as a number, a
 * numeric string, or `NaN`. The host validates here instead of trusting the
 * panel: `settings put system font_scale NaN` is a real thing that reached a
 * device before this existed.
 *
 * Out-of-range values are rejected, not clamped. Clamping looks helpful but it
 * writes a value the user never asked for, and then reports that value as
 * applied, which is exactly the kind of quiet surprise this package removes.
 */
export class InputValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputValidationError';
  }
}

export const FONT_SCALE_RANGE = { min: 0.5, max: 3.0 } as const;
export const BATTERY_RANGE = { min: 1, max: 100 } as const;
export const DENSITY_RANGE = { min: 100, max: 800 } as const;

export type RotationValue = 0 | 1 | 2 | 3;

function finiteNumber(value: unknown, label: string): number {
  const reject = (): never => {
    throw new InputValidationError(
      `${label} must be a number. Got "${String(value ?? '')}".`
    );
  };
  if (value === null || value === undefined) {
    return reject();
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : reject();
  }
  const text = String(value).trim();
  if (text === '') {
    return reject();
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : reject();
}

function withinRange(
  value: number,
  range: { min: number; max: number },
  label: string
): number {
  if (value < range.min || value > range.max) {
    throw new InputValidationError(
      `${label} must be between ${range.min} and ${range.max}. Got ${value}.`
    );
  }
  return value;
}

export function parseFontScale(value: unknown): number {
  const raw = finiteNumber(value, 'Font scale');
  return withinRange(Number(raw.toFixed(2)), FONT_SCALE_RANGE, 'Font scale');
}

export function parseBatteryLevelInput(value: unknown): number {
  const raw = Math.round(finiteNumber(value, 'Battery level'));
  return withinRange(raw, BATTERY_RANGE, 'Battery level');
}

export type ParsedDensity = number | 'reset';

export function parseDensityInput(value: unknown): ParsedDensity {
  if (value === 'reset') {
    return 'reset';
  }
  const raw = Math.round(finiteNumber(value, 'Display density'));
  return withinRange(raw, DENSITY_RANGE, 'Display density');
}

export function parseRotationInput(value: unknown): RotationValue | 'auto' {
  if (value === 'auto' || value === undefined || value === null || value === '') {
    return 'auto';
  }
  const raw = finiteNumber(value, 'Screen rotation');
  if (!Number.isInteger(raw) || raw < 0 || raw > 3) {
    throw new InputValidationError(
      `Screen rotation must be 0, 1, 2, 3 or auto. Got "${String(value)}".`
    );
  }
  return raw as RotationValue;
}

export function parseLocaleInput(value: unknown): string {
  const raw = String(value ?? '').trim();
  const tag = normalizeLocaleTag(raw);
  if (!tag) {
    throw new InputValidationError(
      `"${raw}" is not a locale tag. Use a language and optional region, such as ar-EG or en-US.`
    );
  }
  return tag;
}

export function parseBooleanInput(value: unknown, label: string): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  const normalized = String(value ?? '').trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'on') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'off') {
    return false;
  }
  throw new InputValidationError(`${label} must be true or false. Got "${String(value ?? '')}".`);
}
