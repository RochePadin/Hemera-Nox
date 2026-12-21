import type { Metadata } from "next";
import Link from "next/link";
import { authActions } from "@/contracts/identity";
import { Reference } from "./reference";
import "./docs.css";

export const metadata: Metadata = { title: "API reference · Hemera Nox" };

export default function Documentation() {
  return (
    <div className="reference-page">
      <div className="reference-bar">
        <Link href="/" className="brand">
          Hemera Nox
        </Link>
        <details>
          <summary>Better Auth</summary>
          <div id="auth">
            <p>
              Use the <Link href="/sign-in">sign-in page</Link> for a local
              session. Native responses have no data envelope.
            </p>
            <p>
              GET <code>/api/auth/get-session</code> returns the current session
              and user, or null.
            </p>
            <p>POST JSON with the local Origin to these paths.</p>
            {Array.from(authActions, ([action, schema]) => (
              <p key={action}>
                <code>/api/auth/{action}</code>
                <br />
                {Object.keys(schema.toJSONSchema().properties ?? {}).join(
                  ", ",
                ) || "{}"}
              </p>
            ))}
          </div>
        </details>
        <a href="/api/v1/openapi.json">OpenAPI</a>
      </div>
      <Reference />
    </div>
  );
}
