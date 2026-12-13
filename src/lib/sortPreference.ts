export function readSortPreference<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T | 'random' = 'random',
): T | 'random' {
  try {
    return (
      allowed.find((value) => value === localStorage.getItem(key)) ?? fallback
    )
  } catch {
    return fallback
  }
}

export function saveSortPreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Sorting still works when browser storage is unavailable.
  }
}
