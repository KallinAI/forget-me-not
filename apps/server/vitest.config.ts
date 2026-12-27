import { defineConfig } from "vitest/config";

// Some tests make a whole database of their own. With all files running side by side that alone can take more than the usual five seconds.
export default defineConfig({ test: { testTimeout: 20_000, hookTimeout: 30_000 } });
