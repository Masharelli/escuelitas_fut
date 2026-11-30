function normalizeName(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function matchesStudent(name: string, query: string) {
  const normalized = normalizeName(name);
  return normalizeName(query).trim().split(/\s+/).every((word) => normalized.includes(word));
}
