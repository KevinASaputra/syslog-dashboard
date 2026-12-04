export function integerEnvironment(
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = process.env[name];
  const value = raw ? Number(raw) : fallback;
  if (!Number.isInteger(value) || value < min || value > max)
    throw new PollerConfigurationError(name);
  return value;
}
export class PollerConfigurationError extends Error {
  constructor(readonly setting: string) {
    super(setting);
  }
}
