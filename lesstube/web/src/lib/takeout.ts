// Reads what Google Takeout exports for YouTube: the ZIP itself or single CSV
// files. Playlists are lists of video ids, the subscriptions list channel ids.

export type ImportList = { name: string; later: boolean; ids: { id: string; added: number }[] };
export type ImportResult = { lists: ImportList[]; channels: { id: string; title: string }[] };

// One CSV line into its fields.
export function csvFields(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      fields.push(field);
      field = "";
    } else field += c;
  }
  fields.push(field);
  return fields.map((f) => f.trim());
}

// The names differ by language and the umlaut can arrive broken from the ZIP.
const isLater = (name: string) => /sp.{1,3}ter\s*ansehen|watch[\s_-]*later/i.test(name);

// By content, as the file names and headings depend on the account's language.
export function readCsv(name: string, text: string, into: ImportResult) {
  const ids: ImportList["ids"] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const [first, second, third] = csvFields(line);
    if (/^UC[\w-]{22}$/.test(first)) into.channels.push({ id: first, title: third || second || first });
    else if (/^[\w-]{11}$/.test(first) && second && !Number.isNaN(Date.parse(second.replace(" UTC", "Z").replace(" ", "T"))))
      ids.push({ id: first, added: Date.parse(second.replace(" UTC", "Z").replace(" ", "T")) });
  }
  if (ids.length === 0) return;
  const title = name.replace(/^.*\//, "").replace(/\.csv$/i, "").replace(/[-_ ]videos?$/i, "");
  into.lists.push({ name: isLater(title) ? "Später ansehen" : title, later: isLater(title), ids });
}

type Entry = { name: string; method: number; size: number; offset: number };

// The CSV files of a ZIP. Only its table of contents and those files are
// read, so a Takeout of several GB is fine.
async function zipCsvs(file: Blob): Promise<{ name: string; text: string }[]> {
  const tailStart = Math.max(0, file.size - 66_000);
  const tail = new DataView(await file.slice(tailStart).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("Die ZIP-Datei ist unvollständig.");
  const dirSize = tail.getUint32(end + 12, true);
  const dirStart = tail.getUint32(end + 16, true);
  if (dirStart === 0xffffffff) throw new Error("Die ZIP-Datei ist zu groß. Entpacke sie und wähle die CSV-Dateien.");
  const dir = new DataView(await file.slice(dirStart, dirStart + dirSize).arrayBuffer());
  const entries: Entry[] = [];
  for (let at = 0; at + 46 <= dir.byteLength && dir.getUint32(at, true) === 0x02014b50; ) {
    const nameLength = dir.getUint16(at + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, at + 46, nameLength));
    if (/\.csv$/i.test(name))
      entries.push({ name, method: dir.getUint16(at + 10, true), size: dir.getUint32(at + 20, true), offset: dir.getUint32(at + 42, true) });
    at += 46 + nameLength + dir.getUint16(at + 30, true) + dir.getUint16(at + 32, true);
  }
  const result: { name: string; text: string }[] = [];
  for (const entry of entries) {
    if (entry.size > 8_000_000) continue;
    const head = new DataView(await file.slice(entry.offset, entry.offset + 30).arrayBuffer());
    const start = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    const raw = file.slice(start, start + entry.size);
    const data = entry.method === 8 ? raw.stream().pipeThrough(new DecompressionStream("deflate-raw")) : raw;
    result.push({ name: entry.name, text: await new Response(data).text() });
  }
  return result;
}

export async function readTakeout(files: { name: string; blob: Blob }[]): Promise<ImportResult> {
  const result: ImportResult = { lists: [], channels: [] };
  for (const { name, blob } of files) {
    const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    if (magic[0] === 0x50 && magic[1] === 0x4b) for (const csv of await zipCsvs(blob)) readCsv(csv.name, csv.text, result);
    else if (blob.size < 8_000_000) readCsv(name, await blob.text(), result);
  }
  result.channels = [...new Map(result.channels.map((c) => [c.id, c])).values()];
  return result;
}
