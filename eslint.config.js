import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["dist/**", "artifacts/**"] },
  js.configs.recommended,
  {
    files: ["src/background.js", "src/store-options.js", "src/store-filter.js"],
    languageOptions: {
      globals: { slmeStores: "readonly", importScripts: "readonly" },
    },
  },
  {
    files: ["src/content.js"],
    languageOptions: { globals: { slmeFilter: "readonly" } },
  },
  {
    files: ["src/stores.js", "src/store-filter.js"],
    rules: {
      "no-unused-vars": [
        "error",
        { varsIgnorePattern: "^slme(Stores|Filter)$" },
      ],
    },
  },

  {
    files: ["src/*.js"],
    languageOptions: {
      sourceType: "script",
      globals: {
        ...globals.browser,
        chrome: "readonly",
      },
    },
  },
  {
    files: ["src/content.js", "src/options.js"],
    languageOptions: { globals: { slMarketplaceDefaults: "readonly" } },
  },
  {
    files: ["src/settings.js"],
    rules: {
      "no-unused-vars": [
        "error",
        { varsIgnorePattern: "^slMarketplaceDefaults$" },
      ],
    },
  },
  {
    files: ["scripts/*.js", "tests/*.js", "*.config.js"],
    languageOptions: { globals: globals.node },
  },
];
