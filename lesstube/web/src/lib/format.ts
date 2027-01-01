export function clock(seconds: number) {
  const s = Math.round(seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export function hoursMinutes(seconds: number) {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} Min.`;
  return m % 60 ? `${Math.floor(m / 60)} Std. ${m % 60} Min.` : `${m / 60} Std.`;
}

const plural = (n: number, one: string, many: string) => `vor ${n} ${n === 1 ? one : many}`;
export function ago(time: number, now = Date.now()) {
  const minutes = Math.max(1, Math.floor((now - time) / 60_000));
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "gestern";
  if (days < 7) return plural(days, "Tag", "Tagen");
  if (days < 30) return plural(Math.floor(days / 7), "Woche", "Wochen");
  if (days < 365) return plural(Math.floor(days / 30), "Monat", "Monaten");
  return plural(Math.floor(days / 365), "Jahr", "Jahren");
}

export const count = (n: number, one: string, many: string) => `${n.toLocaleString("de")} ${n === 1 ? one : many}`;
