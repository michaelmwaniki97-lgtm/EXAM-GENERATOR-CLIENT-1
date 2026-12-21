export type BankVersionRow<T> = { itemId: string; version: number; payload: T };
export function selectOwnedVersion<T>(rows: readonly BankVersionRow<T>[], itemId: string, version?: number): BankVersionRow<T> | null {
  const itemRows = rows.filter(row => row.itemId === itemId);
  if (!itemRows.length) return null;
  if (version !== undefined) return itemRows.find(row => row.version === version) ?? null;
  return [...itemRows].sort((a,b)=>b.version-a.version)[0] ?? null;
}
