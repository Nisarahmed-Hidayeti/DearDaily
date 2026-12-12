export function readSortPreference<T extends string>(
  key: string,
  allowed: readonly T[],
): T | 'random' {
  try {
    return (
      allowed.find((value) => value === localStorage.getItem(key)) ?? 'random'
    )
  } catch {
    return 'random'
  }
}

export function saveSortPreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Sorting still works when browser storage is unavailable.
  }
}
