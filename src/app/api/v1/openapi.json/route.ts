import { storeFailure } from "@/contracts/catalog-api";
import { catalogPaths } from "@/contracts/openapi";

export function GET() {
  return Response.json({
    openapi: "3.1.1",
    info: {
      title: "Hemera Nox",
      version: "0.1.0",
      description:
        "Prices are in PHP centavos. Writes affect local demo data. [Sign in](/sign-in) to use protected operations with your browser session. See [Better Auth](/docs#auth) for native endpoints.",
    },
    servers: [{ url: "/api/v1" }],
    components: {
      securitySchemes: {
        guestCart: { type: "apiKey", in: "cookie", name: "hn_cart" },
        session: {
          type: "apiKey",
          in: "cookie",
          name: "better-auth.session_token",
        },
      },
    },
    paths: catalogPaths(storeFailure),
  });
}
