// Educational channels offered in the list (and loaded once on the first
// visit, while the list is still empty). A handle YouTube doesn't know is
// skipped.
export const starterChannels = [
  { handle: "@kurzgesagt", name: "Kurzgesagt", lang: "EN" },
  { handle: "@kurzgesagtde", name: "Dinge Erklärt – Kurzgesagt", lang: "DE" },
  { handle: "@veritasium", name: "Veritasium", lang: "EN" },
  { handle: "@Vsauce", name: "Vsauce", lang: "EN" },
  { handle: "@minutephysics", name: "MinutePhysics", lang: "EN" },
  { handle: "@3blue1brown", name: "3Blue1Brown", lang: "EN" },
  { handle: "@smartereveryday", name: "SmarterEveryDay", lang: "EN" },
  { handle: "@TomScottGo", name: "Tom Scott", lang: "EN" },
  { handle: "@CGPGrey", name: "CGP Grey", lang: "EN" },
  { handle: "@MrWissen2go", name: "MrWissen2go", lang: "DE" },
  { handle: "@DoktorWhatson", name: "Doktor Whatson", lang: "DE" },
  { handle: "@maiLab", name: "maiLab", lang: "DE" },
] as const;
