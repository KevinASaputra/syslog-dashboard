export function findDeviceBySourceIp<T extends { ipAddress: string }>(
  devices: T[],
  sourceIp: string,
): T | null {
  const normalizedSource = sourceIp.replace(/^::ffff:/, "");
  return (
    devices.find(({ ipAddress }) => ipAddress.replace(/^::ffff:/, "") === normalizedSource) ?? null
  );
}
