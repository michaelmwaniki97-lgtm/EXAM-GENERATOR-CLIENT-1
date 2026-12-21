/** Unpublished fixtures are usable only against a loopback database in local development. */
export function allowDevelopmentTextbooks(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== "development" || env.CLIENT1_ALLOW_DEVELOPMENT_TEXTBOOKS !== "true") return false;
  try {
    const host = new URL(env.DATABASE_URL ?? "").hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}
