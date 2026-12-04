export function databaseConnection(environment = process.env) {
  const configured = environment.DATABASE_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "postgres:" || url.protocol === "postgresql:") {
        // node-postgres decodes these components when opening a connection.
        decodeURIComponent(url.username);
        decodeURIComponent(url.password);
        decodeURIComponent(url.pathname);
        decodeURIComponent(url.hostname);
        return { connectionString: configured };
      }
    } catch {
      // URL parsing errors can include the connection string.
    }
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL");
  }

  const { POSTGRES_DB: database, POSTGRES_USER: user, POSTGRES_PASSWORD: password } = environment;
  if (!database || !user || !password) {
    throw new Error("Set DATABASE_URL or POSTGRES_DB, POSTGRES_USER, and POSTGRES_PASSWORD");
  }

  const host = (environment.POSTGRES_HOST?.trim() || "127.0.0.1").replace(/^\[(.+)\]$/, "$1");
  const port = Number(environment.POSTGRES_PORT?.trim() || "5432");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("POSTGRES_PORT must be an integer from 1 to 65535");
  }
  return { database, user, password, host, port };
}
