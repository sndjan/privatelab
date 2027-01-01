import { useState } from "preact/hooks";
import { count, hoursMinutes } from "../lib/format.ts";
import { type Bar, type Range, streak, summarize } from "../lib/stats.ts";
import type { Source } from "../lib/types.ts";
import { channelById, history, isDone, library, open } from "../store.ts";
import { TopBar } from "./feeds.tsx";
import { Icon } from "./icons.tsx";
import { Avatar, Empty, Scroller } from "./parts.tsx";

const RANGES: { id: Range; name: string }[] = [
  { id: "week", name: "7 Tage" },
  { id: "month", name: "30 Tage" },
  { id: "all", name: "12 Monate" },
];
// The order is fixed, so a source keeps its colour whatever the shares are.
const SOURCES: { id: Source; name: string }[] = [
  { id: "later", name: "Später ansehen" },
  { id: "subs", name: "Abos" },
  { id: "topic", name: "Themen" },
  { id: "other", name: "Sonstiges" },
];

// A round top of the axis and its ticks, in minutes or hours.
function axis(max: number) {
  const steps = [60, 300, 600, 900, 1800, 3600, 7200, 10800, 18000, 36000, 72000, 180000, 360000];
  const step = steps.find((s) => max <= s * 2) ?? Math.ceil(max / 2 / 3600) * 3600;
  const label = (secs: number) => (secs === 0 ? "0" : step * 2 >= 7200 && step % 1800 === 0 ? `${(secs / 3600).toLocaleString("de")} Std.` : `${secs / 60} Min.`);
  return { top: step * 2, ticks: [step * 2, step, 0].map((secs) => ({ secs, label: label(secs) })) };
}

function Columns({ bars, label }: { bars: Bar[]; label: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const { top, ticks } = axis(Math.max(60, ...bars.map((b) => b.secs)));
  const shown = picked !== null ? bars[picked] : null;
  return (
    <>
      <p class="readout" role="status">
        {shown ? (
          <>
            <b>{hoursMinutes(shown.secs)}</b> {shown.title}
          </>
        ) : (
          "Tippe auf einen Balken für den genauen Wert."
        )}
      </p>
      <div class="chart" role="group" aria-label={label}>
        <div class="plot">
          {ticks.map((t) => (
            <span key={t.secs} class={`tick${t.secs ? "" : " base"}`} style={{ bottom: `${(t.secs / top) * 100}%` }}>
              <i>{t.label}</i>
            </span>
          ))}
          <div class="bars">
            {bars.map((bar, i) => (
              <button key={bar.title} type="button" class={picked === i ? "on" : ""} aria-label={`${bar.title}: ${hoursMinutes(bar.secs)}`} onClick={() => setPicked(picked === i ? null : i)}>
                {bar.secs > 0 && <i style={{ height: `max(3px, ${(bar.secs / top) * 100}%)` }} />}
              </button>
            ))}
          </div>
        </div>
        <div class="x" aria-hidden="true">
          {bars.map((bar) => (
            <span key={bar.title}>{bar.label}</span>
          ))}
        </div>
      </div>
    </>
  );
}

export function Stats() {
  const [range, setRange] = useState<Range>("week");
  const [allChannels, setAllChannels] = useState(false);
  const now = Date.now();
  const s = summarize(range === "all" ? history.watches.filter((w) => w.at > now - 365 * 86_400_000) : history.watches, range, now);
  const days = streak(history.watches, now);
  const change = s.previous ? Math.round(((s.total - s.previous) / s.previous) * 100) : null;
  const most = s.channels[0]?.secs ?? 1;
  const seenLater = library.later.filter((l) => isDone(l.id)).length;
  const hourBars: Bar[] = s.hours.map((secs, h) => ({ label: h % 6 === 0 ? `${h}` : "", title: `${h} bis ${h + 1} Uhr`, secs }));

  return (
    <>
      <TopBar title="Statistik" />
      <Scroller>
        {history.watches.length === 0 ? (
          <Empty icon="stats" title="Noch nichts geschaut" text="Sobald du Videos ansiehst, steht hier, wie lange und von welchen Kanälen." />
        ) : (
          <div class="stats">
            <div class="ranges" role="group" aria-label="Zeitraum">
              {RANGES.map((r) => (
                <button key={r.id} type="button" class={range === r.id ? "on" : ""} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
                  {r.name}
                </button>
              ))}
            </div>

            <section class="panel">
              <h2>Geschaut</h2>
              <p class="hero">{hoursMinutes(s.total)}</p>
              {change !== null && (
                <p class="dim">
                  {change === 0 ? "genauso viel wie" : `${Math.abs(change)} % ${change > 0 ? "mehr" : "weniger"} als`} {range === "week" ? "in den 7 Tagen davor" : "in den 30 Tagen davor"}
                </p>
              )}
              <Columns key={range} bars={s.bars} label={range === "all" ? "Zeit pro Monat" : "Zeit pro Tag"} />
            </section>

            <div class="tiles">
              <div>
                <b>{s.videos.toLocaleString("de")}</b>
                <span>{s.videos === 1 ? "Video" : "Videos"}</span>
              </div>
              <div>
                <b>{Math.round(s.perDay / 60)} Min.</b>
                <span>pro Tag</span>
              </div>
              <div>
                <b>{count(days, "Tag", "Tage")}</b>
                <span>in Folge</span>
              </div>
            </div>

            {s.total > 0 && (
              <section class="panel">
                <h2>Meistgesehene Kanäle</h2>
                <ol class="ranking">
                  {s.channels.slice(0, allChannels ? 50 : 5).map((c) => (
                    <li key={c.key}>
                      <button type="button" disabled={!channelById(c.channelId)} onClick={() => c.channelId && open({ kind: "channel", id: c.channelId })}>
                        <Avatar id={c.channelId} title={c.channel} size={40} />
                        <span class="rank-text">
                          <span>
                            <b>{c.channel || "Unbekannt"}</b>
                            <span>{hoursMinutes(c.secs)}</span>
                          </span>
                          <i class="rank-bar" style={{ width: `${Math.max(1.5, (c.secs / most) * 100)}%` }} />
                          <small>{count(c.videos, "Video", "Videos")}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
                {s.channels.length > 5 && (
                  <button type="button" class="button quiet small" onClick={() => setAllChannels(!allChannels)}>
                    {allChannels ? "Weniger zeigen" : "Alle Kanäle"}
                  </button>
                )}
              </section>
            )}

            {s.total > 0 && (
              <section class="panel">
                <h2>Woher die Videos kamen</h2>
                <div class="split" aria-hidden="true">
                  {SOURCES.map((source, i) => s.sources[source.id] > 0 && <i key={source.id} style={{ flexGrow: s.sources[source.id], background: `var(--series-${i + 1})` }} />)}
                </div>
                <ul class="legend">
                  {SOURCES.map(
                    (source, i) =>
                      s.sources[source.id] > 0 && (
                        <li key={source.id}>
                          <i style={{ background: `var(--series-${i + 1})` }} />
                          {source.name}
                          <b>{Math.round((s.sources[source.id] / s.total) * 100)} %</b>
                          <span>{hoursMinutes(s.sources[source.id])}</span>
                        </li>
                      ),
                  )}
                </ul>
              </section>
            )}

            {s.total > 0 && (
              <section class="panel">
                <h2>Zu welcher Uhrzeit</h2>
                <Columns key={`h${range}`} bars={hourBars} label="Zeit nach Uhrzeit" />
              </section>
            )}

            {library.later.length > 0 && (
              <section class="panel">
                <h2>„Später ansehen“ abgearbeitet</h2>
                <p class="done-line">
                  <b>{seenLater.toLocaleString("de")}</b> von {count(library.later.length, "Video", "Videos")}
                </p>
                <div class="meter">
                  <i style={{ width: `${(seenLater / library.later.length) * 100}%` }} />
                </div>
              </section>
            )}

            <button type="button" class="line" onClick={() => open({ kind: "history" })}>
              <Icon name="clock" size={22} />
              <span class="line-text">
                <b>Verlauf</b>
                <span>Alles, was du geschaut hast</span>
              </span>
              <span class="dim">
                <Icon name="right" size={18} />
              </span>
            </button>
          </div>
        )}
      </Scroller>
    </>
  );
}
