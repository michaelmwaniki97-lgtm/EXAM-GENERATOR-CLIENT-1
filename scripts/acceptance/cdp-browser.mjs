import { writeFile } from "node:fs/promises";

const [action, ...arguments_] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${process.env.CLIENT1_CDP_PORT ?? "9222"}/json/list`)).json();
const target = targets.find(item => item.type === "page");
if (!target) throw new Error("No isolated Chrome page is available.");
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
let nextId = 0;
function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    function receive(event) {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      socket.removeEventListener("message", receive);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    }
    socket.addEventListener("message", receive);
    socket.send(JSON.stringify({ id, method, params }));
  });
}
try {
  if (action === "navigate") {
    await send("Page.enable");
    await send("Page.navigate", { url: arguments_[0] });
    await new Promise(resolve => setTimeout(resolve, 1500));
    console.log(JSON.stringify({ url: arguments_[0] }));
  } else if (action === "eval") {
    const result = await send("Runtime.evaluate", { expression: arguments_[0], awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    console.log(JSON.stringify(result.result.value));
  } else if (action === "file") {
    const root = (await send("DOM.getDocument", { depth: 1 })).root.nodeId;
    const node = (await send("DOM.querySelector", { nodeId: root, selector: arguments_[0] })).nodeId;
    if (!node) throw new Error(`No file input matches ${arguments_[0]}`);
    await send("DOM.setFileInputFiles", { nodeId: node, files: arguments_.slice(1) });
    console.log(JSON.stringify({ files: arguments_.length - 1 }));
  } else if (action === "screenshot") {
    const result = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    await writeFile(arguments_[0], Buffer.from(result.data, "base64"));
    console.log(JSON.stringify({ path: arguments_[0] }));
  } else if (action === "download") {
    const path = arguments_[1];
    const expression = `(async () => { const response = await fetch(${JSON.stringify(arguments_[0])}); const bytes = new Uint8Array(await response.arrayBuffer()); let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte); return { status: response.status, type: response.headers.get("content-type"), base64: btoa(binary) }; })()`;
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    const value = result.result.value;
    if (value.status !== 200 || !value.type?.includes("application/pdf")) throw new Error(`PDF download failed: status ${value.status}, type ${value.type}`);
    const bytes = Buffer.from(value.base64, "base64");
    if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new Error("Download is not a PDF.");
    await writeFile(path, bytes);
    console.log(JSON.stringify({ path, status: value.status, bytes: bytes.length }));
  } else if (action === "viewport") {
    await send("Emulation.setDeviceMetricsOverride", { width: Number(arguments_[0]), height: Number(arguments_[1]), deviceScaleFactor: 1, mobile: true });
    const result = await send("Runtime.evaluate", { expression: "({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,body:document.body.scrollWidth})", returnByValue: true });
    if (arguments_[2]) {
      const screenshot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
      await writeFile(arguments_[2], Buffer.from(screenshot.data, "base64"));
    }
    console.log(JSON.stringify({ requestedWidth: Number(arguments_[0]), ...result.result.value, screenshot: arguments_[2] ?? null }));
  } else throw new Error("Use navigate, eval, file, screenshot, download, or viewport.");
} finally {
  socket.close();
}
