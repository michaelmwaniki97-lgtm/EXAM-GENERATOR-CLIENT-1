const base = "http://127.0.0.1:3000";
for (let attempt = 0; attempt < 20; attempt++) {
  try { if ((await fetch(`${base}/favicon.ico`)).status === 200) break; } catch {}
  if (attempt === 19) throw new Error("standalone server did not start");
  await new Promise((resolve) => setTimeout(resolve, 500));
}
for (const [name, url] of [
  ["plain-png", "/audit/safe.png"],
  ["optimized-png", "/_next/image?url=%2Faudit%2Fsafe.png&w=256&q=75"],
  ["optimized-avif", "/_next/image?url=%2Faudit%2Fsafe.avif&w=256&q=75"],
  ["optimized-svg", "/_next/image?url=%2Faudit%2Fsafe.svg&w=256&q=75"],
  ["remote-loopback", "/_next/image?url=http%3A%2F%2F127.0.0.1%3A9%2F&w=256&q=75"],
]) {
  const response = await fetch(`${base}${url}`, { headers: { accept: "image/avif,image/webp,image/*" } });
  const body = await response.arrayBuffer();
  console.log(JSON.stringify({ name, status: response.status, type: response.headers.get("content-type"), bytes: body.byteLength }));
}
