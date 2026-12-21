// One channel per tab so the tab changing identity keeps its own redirect.
export const sessionChanges =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("hn-session")
    : null;
