/** Toggle a complete textbook branch in one state update. */
export function toggleSelectedBookLeafIds(selected: readonly string[], leaves: readonly string[]): string[] {
  const branch = [...new Set(leaves)];
  if (!branch.length) return [...selected];
  if (branch.every(id => selected.includes(id))) {
    const removed = new Set(branch);
    return selected.filter(id => !removed.has(id));
  }
  return [...new Set([...selected, ...branch])];
}
