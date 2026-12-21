const base = "http://127.0.0.1:3000";
for (let attempt = 0; attempt < 20; attempt++) {
  try { if ((await fetch(`${base}/login`)).status === 200) break; } catch {}
  if (attempt === 19) throw new Error("standalone server did not start");
  await new Promise((resolve) => setTimeout(resolve, 500));
}
for (const [name, path] of [
  ["login", "/login"],
  ["teacher-dashboard", "/teacher/dashboard"],
  ["candidate-pdf", "/api/exams/00000000-0000-4000-8000-000000000001/pdf?type=candidate"],
]) {
  const response = await fetch(`${base}${path}`, { redirect: "manual" });
  console.log(JSON.stringify({ name, status: response.status }));
}
