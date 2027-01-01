// Line icons on a 24 grid (after Lucide, ISC licence).
const paths = {
  home: "M3 10.2 12 3l9 7.2V20a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 20zM9.5 21.5V14h5v7.5",
  subs: "M4 10.5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5zM6 5.8h12M8.5 2.8h7M10.5 12.4v5.2l4.2-2.6z",
  stats: "M5 21v-7M12 21V3M19 21V9",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  settings: "M4 7h9M19 7h1M4 17h1M11 17h9M16 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  shuffle: "M2 18h2.5a4 4 0 0 0 3.3-1.8L14 7.8A4 4 0 0 1 17.300 6H22M18 2l4 4-4 4M2 6h2.500a4 4 0 0 1 3 1.400M22 18h-4.700a4 4 0 0 1-3-1.400M18 14l4 4-4 4",
  more: "M12 5.500v.01M12 12v.01M12 18.500v.01",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2",
  check: "M20 6 9 17l-5-5",
  plus: "M12 5v14M5 12h14",
  close: "M18 6 6 18M6 6l12 12",
  down: "m6 9 6 6 6-6",
  back: "m15 18-6-6 6-6",
  right: "m9 18 6-6-6-6",
  share: "M12 15V3M8 7l4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6",
  hide: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.700 5.700l12.600 12.600",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14",
  download: "M12 4v12M7 11l5 5 5-5M4 20h16",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  external: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  key: "M15 14a5 5 0 1 0-4.600-3L3 18.400V21h3v-2h2v-2h2l1.600-1.600A5 5 0 0 0 15 14zM16 8v.01",
  replay: "M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  spark: "M12 3l2 6.500L20.500 12 14 14.500 12 21l-2-6.500L3.500 12 10 9.500z",
  play: "M7 4.500v15l12.500-7.500z",
};
export type IconName = keyof typeof paths;

export const Icon = ({ name, size = 24, fill = false, width = 1.9 }: { name: IconName; size?: number; fill?: boolean; width?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={fill ? "currentColor" : "none"}
    stroke="currentColor"
    stroke-width={name === "more" ? 3 : width}
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d={paths[name]} />
  </svg>
);

// The mark: a play triangle with a slice taken out.
export const Logo = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 3.200v6.900h11.300L7.600 2.300A1 1 0 0 0 6 3.200zM6 13.900v6.900a1 1 0 0 0 1.600.9l9.700-7.800z" fill="var(--accent)" />
  </svg>
);
