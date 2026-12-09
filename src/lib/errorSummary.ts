/** An error's first line, with emails hidden, cut to 300 characters. */
export function errorSummary(error: unknown): string {
  const first = (s: string) => s.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const raw = error instanceof Error ? `${error.name}: ${first(error.message)}` : first(String(error));
  return raw
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
    .slice(0, 300);
}
