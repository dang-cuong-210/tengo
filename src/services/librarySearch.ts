// Fixed fields/operators. Escape literal regex, then PostgREST's quoted value.
export function librarySearchFilter(value: string): string {
  const meta = new Set("\\^$.|?*+()[]{}".split(""));
  const literal = [...value]
    .map((char) => (meta.has(char) ? "\\" + char : char))
    .join("");
  const quoted =
    '"' + literal.replaceAll("\\", "\\\\").replaceAll('"', '\\"') + '"';
  return [
    "title",
    "meaning",
    "notes",
    "attributes->>reading",
    "attributes->>pinyin",
    "attributes->>onyomi",
    "attributes->>kunyomi",
    "attributes->>pattern",
    "attributes->>explanation",
    "attributes->>body",
  ]
    .map((field) => `${field}.imatch.${quoted}`)
    .join(",");
}
