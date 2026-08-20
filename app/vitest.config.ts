import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "src/domain/**/*.test.ts",
      "src/application/**/*.test.ts",
      "src/features/**/*.test.ts",
      "src/infrastructure/**/*.test.ts",
      "src/recommendation/**/*.test.ts",
      "src/sync/**/*.test.ts",
      "src/**/*.test.tsx",
    ],
  },
});
