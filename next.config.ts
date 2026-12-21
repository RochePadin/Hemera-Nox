import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  // Never cache permission-checked attachments via the image optimizer.
  images: { localPatterns: [{ pathname: "/art/**" }] },
  // Keep the project's hand-written AGENTS.md intact across dev server runs.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
