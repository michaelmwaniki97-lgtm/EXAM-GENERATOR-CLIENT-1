/** Narrow arithmetic checks: only explicit, self-contained integer equalities. */
export function incorrectIntegerEqualities(text: string): string[] {
  const failures: string[] = [];
  const pattern = /(^|[^\w.])(-?\d{1,6})\s*([+−-]|×|\*|÷|\/)\s*(-?\d{1,6})(?:\s*\((?:carried|carry|regrouped)\))?\s*=\s*(-?\d{1,9})(?!\d|\.\d)/gi;
  for (const match of text.matchAll(pattern)) {
    if (/\d\s*[+−*/×÷]\s*$/.test(text.slice(0, match.index))) continue;
    const left = Number(match[2]), right = Number(match[4]), stated = Number(match[5]);
    const result = match[3] === "+" ? left + right : match[3] === "×" || match[3] === "*" ? left * right : match[3] === "÷" || match[3] === "/" ? right === 0 ? NaN : left / right : left - right;
    if (!Number.isFinite(result) || result !== stated) failures.push(match[0].trim());
  }
  return failures;
}

export function repeatedArithmeticScenario(a: string, b: string): boolean {
  const numbers = (text: string) => [...text.matchAll(/\b\d+(?:\.\d+)?\b/g)].map(match => match[0]).sort();
  const left = numbers(a), right = numbers(b);
  if (left.length < 2 || left.join(",") !== right.join(",")) return false;
  const words = (text: string) => new Set(text.toLowerCase().replace(/\b\d+(?:\.\d+)?\b/g, " ").match(/[a-z]{4,}/g)?.filter(word => !["what", "write", "find", "show", "your", "does", "many", "total", "number", "altogether"].includes(word)) ?? []);
  const x = words(a), y = words(b);
  const shared = [...x].filter(word => y.has(word)).length;
  return shared >= 3 && shared / Math.min(x.size, y.size) >= .6;
}
