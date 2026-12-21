type Environment = Record<string, string | undefined>;
/** Independent of generation: never reads a generation provider or its credential. */
export function embeddingConfig(env: Environment = process.env) {
    const provider = env.EMBEDDING_PROVIDER || "nvidia";
    if (!["nvidia", "local"].includes(provider))
        throw new Error("Unsupported embedding provider.");
    const baseURL = (env.EMBEDDING_BASE_URL || (provider === "nvidia" ? "https://integrate.api.nvidia.com/v1" : "")).replace(/\/$/, "");
    const url = new URL(baseURL);
    if (url.username || url.password || url.search || url.hash)
        throw new Error("Invalid embedding endpoint.");
    if (provider === "nvidia" && url.origin !== "https://integrate.api.nvidia.com")
        throw new Error("NVIDIA credentials require the NVIDIA endpoint.");
    if (provider === "local" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
        throw new Error("Local embeddings require a loopback endpoint.");
    const model = env.EMBEDDING_MODEL || "nvidia/nemotron-3-embed-1b";
    const dimensions = Number(env.EMBEDDING_DIMENSIONS || 2048);
    const timeoutMs = Number(env.EMBEDDING_TIMEOUT_MS || 60000);
    if (dimensions !== 2048)
        throw new Error("The current pgvector schema requires 2048-dimensional embeddings.");
    if (!model || !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 300000)
        throw new Error("Invalid embedding configuration.");
    const apiKey = env.EMBEDDING_API_KEY || (provider === "nvidia" ? env.NVIDIA_API_KEY : undefined);
    // Catch an accidentally copied Claude credential without ever using it.
    if (apiKey && (apiKey.startsWith("sk-ant-") || apiKey === env.ANTHROPIC_API_KEY))
        throw new Error("A generation credential cannot be used for embeddings.");
    return { provider, baseURL, model, dimensions, timeoutMs, apiKey, identity: `${provider}:${model}:${dimensions}` };
}
