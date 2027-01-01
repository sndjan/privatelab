import { defineConfig } from "vite";

// The build goes into the APK as its assets (see android/app/build.gradle.kts).
// JSX for Preact comes from tsconfig.json.
export default defineConfig({
  build: { target: "chrome87", assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
