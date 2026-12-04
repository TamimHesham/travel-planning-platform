import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Client components load data in effects (fetch → setState in the promise callback). The rule also flags the
      // synchronous "reset to loading" setState that precedes each fetch, which is intentional here.
      "react-hooks/set-state-in-effect": "warn",
      // Images are user uploads served by the API (JPG/PNG ≤ 5 MB, already size-limited) with images.unoptimized,
      // so next/image adds nothing; plain <img> with alt text is used deliberately.
      "@next/next/no-img-element": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
