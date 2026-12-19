import { getPlatformProxy } from "wrangler";

if (process.env.INTENTOS_ALLOW_REMOTE_AI !== "1") throw new Error("Set INTENTOS_ALLOW_REMOTE_AI=1 to call Workers AI.");

const { env, dispose } = await getPlatformProxy({ configPath: new URL("./wrangler.tools.jsonc", import.meta.url).pathname, remoteBindings: true });
const describe = (r) => ({
  keys: Object.keys(r ?? {}),
  shape: r?.shape,
  pooling: r?.pooling,
  dataLen: Array.isArray(r?.data) ? r.data.length : null,
  dims: Array.isArray(r?.data?.[0]) ? r.data[0].length : null,
  first3: Array.isArray(r?.data?.[0]) ? r.data[0].slice(0, 3) : null,
  rest: Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => k !== "data")),
});
try {
  const t0 = Date.now();
  const a = await env.AI.run("@cf/baai/bge-m3", { text: ["save button", "I can't find save"] });
  console.log("text form", Date.now() - t0, "ms", JSON.stringify(describe(a)));
  const b = await env.AI.run("@cf/baai/bge-m3", { contexts: [{ text: "save button" }, { text: "I can't find save" }] });
  console.log("contexts form", JSON.stringify(describe(b)));
} catch (e) {
  console.log("error", e?.name, e?.message);
} finally {
  await dispose();
}
