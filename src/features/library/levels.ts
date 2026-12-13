const standard = /^(N[1-5]|HSK\s*[1-9]|[ABC][12])$/i;
const prefix = /^level\s*:\s*/i;

export function levelLabel(name: string) {
  const value = name.normalize("NFKC").trim();
  if (standard.test(value)) return value.toUpperCase().replace(/\s/g, "");
  if (!prefix.test(value)) return null;
  const label = value.replace(prefix, "").trim();
  return standard.test(label)
    ? label.toUpperCase().replace(/\s/g, "")
    : label || null;
}

export function levelName(input: string) {
  const value = input
    .normalize("NFKC")
    .trim()
    .replace(prefix, "")
    .trim()
    .replace(/\s+/g, " ");
  if (!value || prefix.test(value)) return "";
  return standard.test(value)
    ? value.toUpperCase().replace(/\s/g, "")
    : "Level: " + value;
}
