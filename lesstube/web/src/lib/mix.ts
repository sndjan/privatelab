export function shuffle<T>(items: T[], random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// One random order out of several groups. Each group gets its share of the
// places whatever its size, so 900 saved videos don't bury 40 on a topic, and
// the same channel doesn't come twice in a row if it can be helped.
export function mix(
  groups: { ids: string[]; weight: number }[],
  channelOf: (id: string) => string | undefined,
  random = Math.random,
): string[] {
  const used = new Set<string>();
  const queues = groups.map((g) => ({ ids: shuffle(g.ids, random), weight: g.weight }));
  const result: string[] = [];
  let last: string | undefined;
  for (;;) {
    for (const queue of queues) queue.ids = queue.ids.length && used.has(queue.ids[0]) ? queue.ids.filter((id) => !used.has(id)) : queue.ids;
    const open = queues.filter((q) => q.ids.length > 0);
    if (open.length === 0) return result;
    let pick = random() * open.reduce((sum, q) => sum + q.weight, 0);
    const queue = open.find((q) => (pick -= q.weight) < 0) ?? open[0];
    let index = 0;
    while (index < Math.min(8, queue.ids.length) && (used.has(queue.ids[index]) || (last && channelOf(queue.ids[index]) === last))) index++;
    if (index >= queue.ids.length || used.has(queue.ids[index])) index = 0;
    const [id] = queue.ids.splice(index, 1);
    used.add(id);
    result.push(id);
    last = channelOf(id);
  }
}
