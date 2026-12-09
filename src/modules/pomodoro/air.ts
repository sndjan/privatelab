// How long to air the room, by month. Stoßlüften (window wide open) swaps the
// air faster the colder it is outside, so winter needs a few minutes and
// summer much longer. The temperatures are rough monthly means for southern
// Germany around Stuttgart and Ulm (DWD 1991–2020, rounded); the minutes follow
// the usual guidance from the Umweltbundesamt and the Verbraucherzentralen.

type Month = { name: string; celsius: number; minutes: number };

export const airMonths: Month[] = [
  { name: "Januar", celsius: 0, minutes: 5 },
  { name: "Februar", celsius: 1, minutes: 5 },
  { name: "März", celsius: 5, minutes: 10 },
  { name: "April", celsius: 9, minutes: 15 },
  { name: "Mai", celsius: 13, minutes: 20 },
  { name: "Juni", celsius: 17, minutes: 25 },
  { name: "Juli", celsius: 19, minutes: 25 },
  { name: "August", celsius: 18, minutes: 25 },
  { name: "September", celsius: 14, minutes: 20 },
  { name: "Oktober", celsius: 9, minutes: 15 },
  { name: "November", celsius: 4, minutes: 10 },
  { name: "Dezember", celsius: 1, minutes: 5 },
];

export const airMonth = (ms: number) => airMonths[new Date(ms).getMonth()];

// "Dezember, etwa 1 °C draußen"
export const airWhy = (ms: number) => {
  const month = airMonth(ms);
  return `${month.name}, draußen etwa ${month.celsius} °C`;
};
