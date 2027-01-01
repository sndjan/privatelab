import type { Library, Topic } from "./lib/types.ts";

// Topics offered with channels to start with. The handles are looked up when
// the topic is switched on; one YouTube doesn't know is skipped.
export const TOPICS: { id: string; name: string; query: string; handles: string[] }[] = [
  { id: "ki", name: "KI", query: "künstliche Intelligenz", handles: ["@TwoMinutePapers", "@3blue1brown", "@AndrejKarpathy", "@TheMorpheusTutorials", "@Computerphile"] },
  { id: "wissenschaft", name: "Wissenschaft", query: "Wissenschaft erklärt", handles: ["@kurzgesagt", "@kurzgesagtde", "@veritasium", "@minutephysics", "@smartereveryday", "@DoktorWhatson"] },
  { id: "technik", name: "Technik", query: "Technik erklärt", handles: ["@mkbhd", "@Fireship", "@TechnologyConnections", "@ct3003"] },
  { id: "geschichte", name: "Geschichte & Politik", query: "Geschichte Doku", handles: ["@MrWissen2go", "@MrWissen2goGeschichte", "@CGPGrey"] },
  { id: "weltraum", name: "Weltraum", query: "Weltraum Astronomie", handles: ["@pbsspacetime", "@scottmanley", "@astrumspace"] },
];

export const makeTopic = (name: string, query = name, pending: string[] = [], id = `t${Date.now().toString(36)}`): Topic => ({ id, name, on: true, query, pending, found: [] });

export const emptyLibrary = (): Library => ({
  version: 1,
  settings: { apiKey: "", homeLater: true, homeSubs: false, lang: "any", autoplay: false, introDone: false },
  channels: [],
  topics: TOPICS.slice(0, 2).map((t) => makeTopic(t.name, t.query, t.handles, t.id)),
  later: [],
  hidden: [],
});
