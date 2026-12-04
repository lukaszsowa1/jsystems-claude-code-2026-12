import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { createNodeResolver, importX } from "eslint-plugin-import-x";

const serverImportPatterns = [
  {
    group: ["@/server", "@/server/**", "**/server", "**/server/**"],
    message: "Client-side modules must not import server modules (ADR-000 section 4).",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    plugins: { "import-x": importX },
    settings: {
      "import-x/extensions": [".ts", ".tsx", ".js", ".jsx", ".mjs"],
      "import-x/resolver-next": [createTypeScriptImportResolver({ project: "./tsconfig.json" }), createNodeResolver({ extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs"] })],
    },
    rules: { "import-x/no-cycle": "error" },
  },
  {
    files: ["src/components/**/*.{ts,tsx}", "src/lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: serverImportPatterns }],
    },
  },
  {
    files: ["src/domain/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!zod($|/)|\\./|\\.\\./).*",
              message: "domain/ imports nothing but zod and relative modules inside domain/ (ADR-000 section 4).",
            },
            {
              regex: "^(\\.\\./){2,}|^\\.\\./(server|app|components|lib)(/|$)",
              message: "domain/ must not import from outside domain/.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "tests/.ledger/**",
  ]),
]);

export default eslintConfig;
