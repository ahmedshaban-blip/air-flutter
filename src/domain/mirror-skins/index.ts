import * as fs from 'fs'
import * as path from 'path'
import { DeviceSkinId } from '../mirror-profile'

export interface SkinScreenRect {
  /** Normalized percentages (0..1) relative to the device frame image dimensions. */
  x: number
  y: number
  width: number
  height: number
  borderRadiusPx: number
}

export interface DeviceSkinDefinition {
  id: DeviceSkinId
  label: string
  manufacturer: string
  aspectRatio: number
  frameColor: string
  accentColor: string
  hasPunchHole: boolean
  hasDynamicIsland: boolean
  cornerRadiusPx: number
  screenRect: SkinScreenRect
  fileName?: string
}

export interface ResolvedDeviceSkin extends DeviceSkinDefinition {
  imagePath?: string
  hasRealImage: boolean
}

export const DEVICE_SKINS: readonly DeviceSkinDefinition[] = [
  {
    id: 's24-ultra',
    label: 'Samsung Galaxy S24 Ultra',
    manufacturer: 'Samsung',
    aspectRatio: 1440 / 3120,
    frameColor: '#2a2b2f',
    accentColor: '#6f727a',
    hasPunchHole: true,
    hasDynamicIsland: false,
    cornerRadiusPx: 10,
    screenRect: { x: 0.045, y: 0.025, width: 0.91, height: 0.95, borderRadiusPx: 6 },
    fileName: 's24-ultra.png'
  },
  {
    id: 'pixel-8-pro',
    label: 'Google Pixel 8 Pro',
    manufacturer: 'Google',
    aspectRatio: 1344 / 2992,
    frameColor: '#202226',
    accentColor: '#5c6069',
    hasPunchHole: true,
    hasDynamicIsland: false,
    cornerRadiusPx: 36,
    screenRect: { x: 0.052, y: 0.028, width: 0.896, height: 0.944, borderRadiusPx: 28 },
    fileName: 'pixel-8-pro.png'
  },
  {
    id: 'iphone-15-pro-max',
    label: 'iPhone 15 Pro Max',
    manufacturer: 'Apple',
    aspectRatio: 1290 / 2796,
    frameColor: '#3a3834',
    accentColor: '#8d887e',
    hasPunchHole: false,
    hasDynamicIsland: true,
    cornerRadiusPx: 44,
    screenRect: { x: 0.055, y: 0.026, width: 0.89, height: 0.948, borderRadiusPx: 36 },
    fileName: 'iphone-15-pro-max.png'
  },
  {
    id: 'galaxy-s23',
    label: 'Samsung Galaxy S23',
    manufacturer: 'Samsung',
    aspectRatio: 1080 / 2340,
    frameColor: '#1f2329',
    accentColor: '#565d68',
    hasPunchHole: true,
    hasDynamicIsland: false,
    cornerRadiusPx: 34,
    screenRect: { x: 0.05, y: 0.027, width: 0.9, height: 0.946, borderRadiusPx: 26 },
    fileName: 'galaxy-s23.png'
  },
  {
    id: 'frameless',
    label: 'Frameless Minimal',
    manufacturer: 'Generic',
    aspectRatio: 9 / 19.5,
    frameColor: '#111317',
    accentColor: '#2d3139',
    hasPunchHole: false,
    hasDynamicIsland: false,
    cornerRadiusPx: 14,
    screenRect: { x: 0.015, y: 0.01, width: 0.97, height: 0.98, borderRadiusPx: 12 }
  }
]

export function getDeviceSkinById(skinId?: string): DeviceSkinDefinition {
  return DEVICE_SKINS.find(skin => skin.id === skinId) || DEVICE_SKINS[0]
}

export function resolveDeviceSkin(extensionPath: string, skinId?: string): ResolvedDeviceSkin {
  const skin = getDeviceSkinById(skinId)
  if (!skin.fileName) {
    return { ...skin, hasRealImage: false }
  }
  const candidate = path.join(extensionPath, 'media', 'device-skins', skin.fileName)
  const exists = fs.existsSync(candidate)
  return {
    ...skin,
    imagePath: exists ? candidate : undefined,
    hasRealImage: exists
  }
}

export function listResolvedDeviceSkins(extensionPath: string): ResolvedDeviceSkin[] {
  return DEVICE_SKINS.map(skin => resolveDeviceSkin(extensionPath, skin.id))
}
