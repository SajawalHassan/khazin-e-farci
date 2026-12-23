export function getDbUrl() {
  return process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/khazin";
}

export function hasDbConfig() {
  return !!process.env.DATABASE_URL;
}
