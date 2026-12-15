// bun shims undici but not good enough
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
Object.assign(require("undici"), require(require.resolve("undici/index.js")));
