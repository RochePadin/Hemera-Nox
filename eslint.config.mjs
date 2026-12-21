import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

export default defineConfig([
  ...next,
  ...ts,
  {
    files: ["src/{app,components,features,scene}/**/*.{js,jsx,ts,tsx}"],
    ignores: [
      "src/app/api/**",
      "src/features/commerce/request.ts",
      "src/features/auth/forms.tsx",
      "src/app/docs/reference.tsx",
    ],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          checkGlobalObject: true,
          globals: [
            {
              name: "fetch",
              message:
                "Use request from @/features/commerce/request for v1 browser calls.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([".local/**", "test-results/**", "playwright-report/**"]),
]);
