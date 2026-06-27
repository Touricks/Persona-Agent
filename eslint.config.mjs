import tseslint from "typescript-eslint";

export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "**/dist/**",
      "build/**",
      "**/build/**",
      "coverage/**",
      "**/coverage/**",
      "test-results/**",
      "**/test-results/**",
      ".next/**",
      "**/.next/**",
      "*.min.js",
      "**/src/**/*.js",
      "**/src/**/*.d.ts",
      "**/next-env.d.ts"
    ]
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: {
      "no-console": "off"
    }
  }
];
