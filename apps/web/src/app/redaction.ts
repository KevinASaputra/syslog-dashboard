export function redactDevice<T extends Record<string, unknown>>(
  device: T,
): Omit<T, "snmpAuthSecretEncrypted" | "snmpPrivacySecretEncrypted" | "snmpCommunityEncrypted"> {
  const {
    snmpAuthSecretEncrypted: _auth,
    snmpPrivacySecretEncrypted: _privacy,
    snmpCommunityEncrypted: _community,
    ...safe
  } = device;
  return safe;
}
