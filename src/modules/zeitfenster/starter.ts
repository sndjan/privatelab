// Educational channels offered in the list (and loaded once on the first
// visit, while the list is still empty). A handle YouTube doesn't know is
// skipped. group: the group a channel goes into.
export const starterChannels = [
  { handle: "@kurzgesagt", name: "Kurzgesagt", lang: "EN", group: "Wissen" },
  { handle: "@kurzgesagtde", name: "Dinge Erklärt – Kurzgesagt", lang: "DE", group: "Wissen" },
  { handle: "@veritasium", name: "Veritasium", lang: "EN", group: "Wissen" },
  { handle: "@Vsauce", name: "Vsauce", lang: "EN", group: "Entertainment" },
  { handle: "@minutephysics", name: "MinutePhysics", lang: "EN", group: "Wissen" },
  { handle: "@3blue1brown", name: "3Blue1Brown", lang: "EN", group: "Wissen" },
  { handle: "@smartereveryday", name: "SmarterEveryDay", lang: "EN", group: "Wissen" },
  { handle: "@TomScottGo", name: "Tom Scott", lang: "EN", group: "Entertainment" },
  { handle: "@CGPGrey", name: "CGP Grey", lang: "EN", group: "Entertainment" },
  { handle: "@MrWissen2go", name: "MrWissen2go", lang: "DE", group: "Wissen" },
  { handle: "@DoktorWhatson", name: "Doktor Whatson", lang: "DE", group: "Wissen" },
  { handle: "@maiLab", name: "maiLab", lang: "DE", group: "Wissen" },
] as const;
