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
export function customADBPathKey() {
  return 'user_adb_path'
}
export function localhostBridgeRules() {
  return 'localhost_bridge_rules'
}

/**
 * The serial of the phone every tool acts on, as picked in the device list.
 *
 * Stored rather than inferred: with two phones attached there is no honest
 * default, and guessing one is how Install APK ended up refusing work the
 * sidebar would happily do on a different phone.
 */
export function selectedDeviceSerial() {
  return 'selected_device_serial'
}
