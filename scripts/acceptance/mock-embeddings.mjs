import { createServer } from "node:http";

if (process.env.CLIENT1_ACCEPTANCE_MODE !== "1") throw new Error("Disposable acceptance mode required.");
const port = Number(process.env.CLIENT1_MOCK_EMBEDDING_PORT || 45556);
const server = createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/embeddings") {
    response.writeHead(404).end();
    return;
  }
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!Array.isArray(payload.input) || payload.input.length > 24 || payload.input.some(text => typeof text !== "string")) throw new Error("Invalid fixture request.");
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ data: payload.input.map((_, index) => ({ index, embedding: Array.from({ length: 2048 }, (__, coordinate) => coordinate === index % 2048 ? 1 : 0) })) }));
  } catch {
    response.writeHead(400).end();
  }
});
server.listen(port, "127.0.0.1", () => console.log(`Mock embeddings listening on loopback ${port}`));
