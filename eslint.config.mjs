import js from "@eslint/js";
import reactPlugin from "eslint-plugin-react";
import tseslint from "typescript-eslint";

// i18n ratchet glob (PRD §7 / §8): jsx-no-literals enforced across the whole apps/web tsx surface —
// "complete separation" acceptance signal. Every user-facing page now routes UI chrome through t().
// (Tests are excluded below; they legitimately assert literal UI strings.)
const i18nRatchetFiles = ["apps/web/**/*.tsx"];

export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      ".pnpm-store/**",
      ".claude/**",
      ".codex/**",
      "dist/**",
      "build/**",
      "coverage/**",
      ".next/**",
      "**/.next/**",
      ".turbo/**",
      "**/.turbo/**",
      "docs/**",
      "docs_archived/**",
      "**/*.d.ts"
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["apps/**/*.{ts,tsx}", "packages/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          "argsIgnorePattern": "^_",
          "varsIgnorePattern": "^_"
        }
      ]
    }
  },
  {
    files: i18nRatchetFiles,
    // Tests legitimately assert on literal UI strings; the ratchet governs production UI code only.
    ignores: ["**/*.test.ts", "**/*.test.tsx", "**/__tests__/**"],
    plugins: { react: reactPlugin },
    rules: {
      // noStrings flags bare AND expression-container string children; ignoreProps keeps attribute
      // strings (variant="text", role, etc.) out of scope. "/" is an allowed layout separator.
      "react/jsx-no-literals": [
        "error",
        {
          "noStrings": true,
          "ignoreProps": true,
          // Layout separators + the brand avatar-initials fallback glyph ("PM"), which is a decorative
          // placeholder (like a logo), not translatable copy.
          "allowedStrings": ["/", "·", "•", "—", ":", "PM"]
        }
      ]
    }
  }
);
