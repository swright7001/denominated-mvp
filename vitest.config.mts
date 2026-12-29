import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { environment: "edge-runtime", include: ["convex/**/*.test.ts", "activity-runtime/convex/**/*.test.ts"] },
});
