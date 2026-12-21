/** Ordinary topic browsing may use only a loopback embedding provider. */
export function canEmbedDuringTopicBrowse(provider: string): boolean {
  return provider === "local";
}
