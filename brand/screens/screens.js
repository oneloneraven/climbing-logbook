// `path` is under the climber's own pages. `ready` is what the page must show before framing, `shows` after it.
export const SCREENS = [
  {
    name: "log",
    path: "log",
    ready: "climbing-entries-table .place-header",
    framing: { openSections: 1 },
    shows: "climbing-entries-table tbody tr",
  },
  {
    name: "grade-by-wall-angle",
    path: "performance/strengths",
    ready: 'section[aria-labelledby="strengths-angles"] svg',
    framing: { scrollTo: 'section[aria-labelledby="strengths-angles"]', headroom: 24 },
    shows: 'section[aria-labelledby="strengths-angles"] svg',
  },
];
