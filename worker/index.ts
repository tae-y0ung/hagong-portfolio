import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { account, fail, type Env } from "./lab-auth";
import { records } from "./lab-records";
import { files } from "./lab-files";

const app = new Hono<Env>().basePath("/api");
app.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  c.header("X-Robots-Tag", "noindex");
  c.header("X-Content-Type-Options", "nosniff");
  if (!["GET", "HEAD"].includes(c.req.method) && c.req.header("X-Tiny-Lab") !== "1") return fail(c, "작업실에서 다시 시도해 주세요.", 403);
  return next();
});
app.use("*", (c, next) => bodyLimit({ maxSize: c.req.path === "/api/lab/upload" ? 10 * 1024 * 1024 + 65536 : 256 * 1024, onError: x => fail(x, "첨부 또는 내용이 너무 커요.", 413) })(c, next));
app.get("/health", c => c.json({ ok: true }));
app.route("/account", account);
app.route("/lab", records);
app.route("/lab", files);
app.notFound(c => fail(c, "요청하신 항목이 없어요.", 404));
app.onError((err, c) => { console.error(JSON.stringify({ message: "Tiny Lab request failed", method: c.req.method, name: err.name })); return c.json({ error: "작업을 완료하지 못했어요. 잠시 뒤 다시 시도해 주세요." }, 500); });
export default app;
