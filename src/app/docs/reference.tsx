"use client";

import dynamic from "next/dynamic";
import type { AnyApiReferenceConfiguration } from "@scalar/api-reference-react";

const Scalar = dynamic(
  () =>
    import("@scalar/api-reference-react").then((mod) => mod.ApiReferenceReact),
  { ssr: false, loading: () => <p role="status">Loading API reference…</p> },
);

const configuration: AnyApiReferenceConfiguration = {
  url: "/api/v1/openapi.json",
  darkMode: true,
  hideDarkModeToggle: true,
  hideClientButton: true,
  showDeveloperTools: "never",
  withDefaultFonts: false,
  persistAuth: false,
  telemetry: false,
  agent: { disabled: true },
  documentDownloadType: "json",
  customFetch(input, init) {
    const request = new Request(input, {
      ...init,
      credentials: "same-origin",
      mode: "same-origin",
    });
    const url = new URL(request.url);
    if (
      url.origin !== location.origin ||
      !url.pathname.startsWith("/api/v1/")
    ) {
      throw new Error("Only local store requests are supported.");
    }
    if (request.method !== "GET") request.headers.set("X-HN-Request", "1");
    return fetch(request);
  },
};

export function Reference() {
  return <Scalar configuration={configuration} />;
}
