import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    // BUILD_PHASES D29: all interface text goes through messages/hr.json.
    // Literal text in JSX is an error, so nothing bypasses the translation file.
    files: ["app/**/*.tsx", "components/**/*.tsx", "features/**/*.tsx"],
    ignores: ["**/*.test.tsx", "app/dev/**"],
    rules: {
      "react/jsx-no-literals": ["error", { noStrings: false, ignoreProps: true }],
    },
  },
  {
    // BUILD_PHASES Phase 10: the Content Security Policy forbids `eval`. zod is set up not
    // to try it in lib/validation/zod.ts, which is therefore the only file that imports it.
    files: ["app/**", "components/**", "features/**", "lib/**"],
    ignores: ["lib/validation/zod.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "zod",
              message: 'Import { z } from "@/lib/validation/zod".',
              allowTypeImports: true,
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
    "coverage/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
    "supabase/.temp/**",
    // Skills of the coding assistant (design guides with scripts of their own) and what
    // they write while working. Not the application's code.
    ".agents/**",
    ".claude/**",
    ".codex/**",
    ".github/skills/**",
    ".github/agents/**",
    ".github/hooks/**",
    ".impeccable/**",
    ".taste-skill/**",
  ]),
]);

export default eslintConfig;
