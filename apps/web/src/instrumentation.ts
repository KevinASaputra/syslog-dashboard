export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { credentialKeyFromEnvironment } = await import("@syslog/core/credentials");
    try {
      credentialKeyFromEnvironment();
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Invalid SNMP_CREDENTIAL_KEY");
      // Next.js can log an instrumentation error and continue listening.
      process.exit(1);
    }
  }
}
