/**
 * Store all keys for extension state management
 */
export function allPackages() {
  return 'last_app_package_name'
}
export function lastUsedIP() {
  return 'lastIPAddress'
}
export function lastUsedPort() {
  return 'last_used_port'
}
/**
 * Stable identity of the last device used: the mDNS service name or adb serial.
 * Unlike the IP this survives the device moving address.
 */
export function lastUsedIdentity() {
  return 'last_used_identity'
}
/**
 * The phones the user has connected to, keyed by stable identity, so they survive an
 * address change and can be offered again tomorrow.
 */
export function rememberedDevices() {
  return 'remembered_devices'
}
/**
 * The device every command goes to when more than one phone is connected.
 * Stored as the adb serial, so it survives the phone moving address.
 */
export function activeDeviceSerial() {
  return 'active_device_serial'
}
export function customADBPathKey() {
  return 'user_adb_path'
}
export function localhostBridgeRules() {
  return 'localhost_bridge_rules'
}
