import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 20_000,
    hookTimeout: 40_000,
    coverage: { provider: "v8", include: ["src/**/*.ts"], exclude: ["src/generated/**", "src/main.ts", "src/contract.ts"], reporter: ["text-summary", "text"] },
  },
});
