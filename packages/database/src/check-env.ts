const environment = {
  database: process.env.POSTGRES_DB,
  username: process.env.POSTGRES_USER,
  hostname: process.env.POSTGRES_HOST,
  port: process.env.POSTGRES_PORT,
  passwordLength: process.env.POSTGRES_PASSWORD?.length ?? 0,
};

console.info("[database] Environment", environment);
