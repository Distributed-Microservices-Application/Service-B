/** Read service configuration from the environment. */
export function loadConfig(env = process.env) {
  const port = Number(env.PORT ?? 3000);

  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new Error(`PORT must be a valid TCP port, got ${env.PORT}`);
  }

  return {
    port,
    connectionString:
      env.DATABASE_URL ??
      'postgres://postgres:postgres@localhost:5432/sums',
  };
}
