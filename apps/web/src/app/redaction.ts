export function redactDevice<T extends Record<string, unknown>>(
  device: T,
): Omit<T, "snmpAuthSecretEncrypted" | "snmpPrivacySecretEncrypted"> {
  const { snmpAuthSecretEncrypted: _auth, snmpPrivacySecretEncrypted: _privacy, ...safe } = device;
  return safe;
}
