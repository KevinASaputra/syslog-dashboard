export type CollectorLog = (
  level: "info" | "warn" | "error",
  event: string,
  fields?: Record<string, unknown>,
) => void;

export const logCollector: CollectorLog = (level, event, fields = {}) => {
  console[level](
    JSON.stringify({
      timestamp: new Date().toISOString(),
      service: "collector",
      level,
      event,
      ...fields,
    }),
  );
};
