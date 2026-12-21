const paths = {
  compare: "M3 7h6v13H3zM15 4h6v16h-6zM12 2v20",
  check: "m4 12 5 5L20 6",
  swap: "M3 7h17l-4-4M21 17H4l4 4",
  sound: "M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q6 7 0 14",
  mute: "M3 9h4l5-5v16l-5-5H3zM16 9l6 6m-6 0 6-6",
  pause: "M8 5v14M16 5v14",
  play: "M7 4v16l12-8z",
  calendar: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m-7 3h2",
  coupon:
    "M3 5h18v4a3 3 0 0 0 0 6v4H3v-4a3 3 0 0 0 0-6ZM9 15l6-6m-6 .5h.5m5 5h.5",
  rating:
    "m12 2 3.05 6.44 7.05 1-5.12 5 .98 7.1L12 18.1l-6.06 3.44.98-7.1-5.02-5 7.05-1Z",
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  perfume:
    "M9 2h6v4H9zM10 6v3m4-3v3M8 9h8a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3ZM9 14h6m-5 3h4",
  order: "M5 2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2-3 2ZM9 9h6m-6 4h6",
  plus: "M3 12h18M12 3v18",
  minus: "M3 12h18",
  reset: "M3 4v6h6M3.5 10a9 9 0 1 1 .4 6",
  close: "M5 5l14 14M19 5 5 19",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0",
  bag: "M5 7.5h14L20.5 21h-17L5 7.5ZM8.5 10V6a3.5 3.5 0 1 1 7 0v4",
  heart: "M12 21 3.6 12.3C-1.7 6.3 6.2-.7 12 5.8c5.8-6.5 13.7.5 8.4 6.5Z",
  exit: "M11 3H4v18h7m-1-9h11m-5-5 5 5-5 5",
  search: "M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM15.5 15.5 21 21",
  filter:
    "M2 7h4m5 0h11M2 17h11m5 0h4M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  sort: "M7 20V4L3 8m4-4 4 4m6-4v16l4-4m-4 4-4-4",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 4v7m4-7v7",
  up: "M12 21V3m-7 7 7-7 7 7",
  back: "M21 12H3m7-7-7 7 7 7",
  next: "M3 12h18m-7-7 7 7-7 7",
  box: "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",
  star: "M12 1c0 8 3 11 11 11-8 0-11 3-11 11 0-8-3-11-11-11 8 0 11-3 11-11Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M21 14A9.5 9.5 0 0 1 10 3a9.4 9.4 0 1 0 11 11Z",
};

export function Icon({
  name,
  size = 21,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
