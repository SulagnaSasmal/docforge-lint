import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const yamlLicense = readFileSync("node_modules/yaml/LICENSE", "utf8").trim();

// Builds one script that adds `dochealth.checkMarkdown()` to a web page
export default defineConfig({
  build: {
    outDir: "dist-browser",
    lib: {
      entry: "src/browser.ts",
      formats: ["iife"],
      name: "dochealth",
      fileName: () => "dochealth.js"
    },
    rollupOptions: {
      output: {
        postBanner: `/*!\ndochealth: https://github.com/SulagnaSasmal/docforge-lint (MIT, Sulagna Sasmal)\n\nIncludes yaml (https://eemeli.org/yaml/):\n${yamlLicense}\n*/`
      }
    }
  }
});
