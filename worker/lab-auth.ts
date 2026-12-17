import { Hono, type Context, type MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";

export type Env = { Bindings: { DB: D1Database; LAB_SUPABASE_URL?: string; LAB_SUPABASE_ANON_KEY?: string; LAB_SUPABASE_SERVICE_KEY?: string; LAB_OWNER_ID?: string; LAB_PIN_PEPPER?: string; LAB_RECOVERY_ORIGIN?: string }; Variables: { session: Session } };
type Session = { hash: string; owner: string; email: string; expires: number; unlocked: number };
type Lock = { salt: string; digest: string; attempts: number; cooldown: number };
type AuthResult = { user?: { id: string; email?: string }; access_token?: string };
export type LabContext = Context<Env>;
const enc = new TextEncoder();
const cookie = "__Host-tiny-lab";
const hex = (bytes: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
const hash = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const minute = 60_000;
export const str = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
export const int = (v: unknown, min: number, max: number, fallback: number) => typeof v === "number" && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback;
export const json = async (c: LabContext) => { const b: unknown = await c.req.json().catch(() => null); return b && typeof b === "object" && !Array.isArray(b) ? b as Record<string, unknown> : {}; };
export const fail = (c: LabContext, error: string, status: 400 | 401 | 403 | 404 | 409 | 413 | 423 | 429 | 502 = 400) => c.json({ error }, status);
export const configured = (e: Env["Bindings"]) => Boolean(e.LAB_SUPABASE_URL && /^https:\/\/[a-z\d-]+\.supabase\.co\/?$/i.test(e.LAB_SUPABASE_URL) && e.LAB_SUPABASE_ANON_KEY && e.LAB_OWNER_ID && (e.LAB_PIN_PEPPER?.length ?? 0) >= 32);
const recoveryConfigured = (e: Env["Bindings"]) => configured(e) && Boolean(e.LAB_SUPABASE_SERVICE_KEY && e.LAB_RECOVERY_ORIGIN && /^https:\/\/[a-z\d.-]+$/i.test(e.LAB_RECOVERY_ORIGIN));
export const upstream = (e: Env["Bindings"], path: string, init: RequestInit, storage = false, access?: string) => {
  const key = storage ? e.LAB_SUPABASE_SERVICE_KEY : e.LAB_SUPABASE_ANON_KEY;
  if (!configured(e) || !key) throw new Error("Lab provider is not configured");
  const headers = new Headers(init.headers);
  headers.set("apikey", key);
  if (access || key.startsWith("ey")) headers.set("Authorization", `Bearer ${access ?? key}`);
  return fetch(`${e.LAB_SUPABASE_URL!.replace(/\/$/, "")}${path}`, { ...init, headers, redirect: "manual" });
};
const authPost = (c: LabContext, path: string, body: object) => upstream(c.env, `/auth/v1/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const authResult = async (p: Promise<Response>) => {const r = await p; if (!r.ok) { await r.body?.cancel(); return null; } return await r.json<AuthResult>();};
const pinHash = async (pepper: string, salt: string, pin: string) => {
  const key = await crypto.subtle.importKey("raw", enc.encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${salt}:${pin}`)));
};
const lock = (c: LabContext) => c.env.DB.prepare("SELECT * FROM lab_lock WHERE owner=?").bind(c.get("session").owner).first<Lock>();
const duration = async (c:LabContext) => int(Number(await c.env.DB.prepare("SELECT value FROM lab_preferences WHERE key='pin-duration'").first<string>("value")),0,1440,0);
async function session(c: LabContext) {
  const token = getCookie(c, cookie);
  if (!configured(c.env) || !token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return c.env.DB.prepare("SELECT * FROM lab_session WHERE hash=? AND owner=? AND expires>?").bind(await hash(token), c.env.LAB_OWNER_ID, Date.now()).first<Session>();
}
export const owner: MiddlewareHandler<Env> = async (c, next) => {
  const s = await session(c);
  if (!s) return fail(c, "관리자로 로그인해 주세요.", 401);
  c.set("session", s);
  return next();
};
export const unlocked: MiddlewareHandler<Env> = async (c, next) => {
  if (Date.now() >= c.get("session").unlocked) return fail(c, "설정에서 편집 코드를 만들거나 잠금을 다시 해제해 주세요.", 423);
  return next();
};
async function consume(c: LabContext, key: string, max: number, window: number) {
  const now = Date.now();
  const result = await c.env.DB.prepare(`INSERT INTO lab_throttle VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET
    used=CASE WHEN until_ms<=? THEN 1 ELSE used+1 END,
    until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END
    WHERE until_ms<=? OR used<? RETURNING used`).bind(key, now + window, now, now, now, max).first();
  return Boolean(result);
}
const pass = (v: unknown) => typeof v === "string" && v.length <= 256 ? v : "";
const pinValue = (v: unknown) => typeof v === "string" && /^\d{4}$/.test(v) ? v : "";
const validOwner = (c: LabContext, a: AuthResult | null) => Boolean(a?.access_token && a.user?.id === c.env.LAB_OWNER_ID);
const login = (c: LabContext, email: string, password: string) => authResult(authPost(c, "token?grant_type=password", { email, password }));
async function updatePassword(c: LabContext, access: string, password: string) {
  const r = await upstream(c.env, "/auth/v1/user", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) }, false, access);
  await r.body?.cancel();
  if (!r.ok) return fail(c, "비밀번호를 바꾸지 못했어요. 이전과 다른 비밀번호로 다시 시도해 주세요.");
  await c.env.DB.prepare("DELETE FROM lab_session WHERE owner=?").bind(c.env.LAB_OWNER_ID).run();
  setCookie(c, cookie, "", { secure: true, httpOnly: true, sameSite: "Strict", path: "/", maxAge: 0 });
  return c.json({ ok: true });
}

export const account = new Hono<Env>()
  .get("/session", async c => {
    const s = await session(c);
    if (s) c.set("session", s);
    const [pin,minutes] = s ? await Promise.all([lock(c),duration(c)]) : [null,0];
    return c.json({ configured: configured(c.env), recovery: recoveryConfigured(c.env), storage: Boolean(c.env.LAB_SUPABASE_SERVICE_KEY), email: s?.email ?? "", unlocked: s?.unlocked ?? 0, pin: { set: !!pin, attempts: pin?.attempts ?? 5, cooldown: pin?.cooldown ?? 15,minutes } });
  })
  .post("/login", async c => {
    if (!configured(c.env)) return fail(c, "관리자 계정 연결이 아직 준비되지 않았어요.", 409);
    if (!await consume(c, "login", 12, 5 * minute)) return fail(c, "로그인 시도가 너무 많아요. 잠시 뒤 다시 시도해 주세요.", 429);
    const b = await json(c);
    const email = str(b.email, 254); const password = pass(b.password);
    if (!email || !password) return fail(c, "이메일과 비밀번호를 입력해 주세요.");
    const a = await login(c, email, password);
    if (!validOwner(c, a)) return fail(c, "이메일 또는 비밀번호가 맞지 않아요.", 401);
    const previous = await session(c);
    if (previous) await c.env.DB.prepare("DELETE FROM lab_session WHERE hash=?").bind(previous.hash).run();
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const ttl = 7 * 24 * 60 * 60;
    await c.env.DB.batch([c.env.DB.prepare("DELETE FROM lab_session WHERE expires<=?").bind(Date.now()), c.env.DB.prepare("INSERT INTO lab_session(hash,owner,email,expires) VALUES(?,?,?,?)").bind(await hash(token), a!.user!.id, a!.user!.email ?? email, Date.now() + ttl * 1000)]);
    setCookie(c, cookie, token, { secure: true, httpOnly: true, sameSite: "Strict", path: "/", maxAge: ttl });
    return c.json({ ok: true });
  })
  .post("/logout", owner, async c => {
    await c.env.DB.prepare("DELETE FROM lab_session WHERE hash=?").bind(c.get("session").hash).run();
    setCookie(c, cookie, "", { secure: true, httpOnly: true, sameSite: "Strict", path: "/", maxAge: 0 });
    return c.json({ ok: true });
  })
  .post("/recover", async c => {
    if (!recoveryConfigured(c.env) || !c.env.LAB_SUPABASE_SERVICE_KEY) return fail(c, "재설정 이메일 연결이 아직 준비되지 않았어요.", 409);
    if (!await consume(c, "recovery-mail", 3, 15 * minute)) return fail(c, "잠시 뒤 다시 요청해 주세요.", 429);
    const email = str((await json(c)).email, 254);
    if (!email.includes("@")) return fail(c, "이메일 주소를 입력해 주세요.");
    const who = await upstream(c.env, `/auth/v1/admin/users/${encodeURIComponent(c.env.LAB_OWNER_ID!)}`, {}, true);
    if (!who.ok) { await who.body?.cancel(); return fail(c, "이메일 연결을 확인한 뒤 다시 시도해 주세요.", 502); }
    const target = await who.json<{email?: string}>();
    if (target.email?.toLowerCase() === email.toLowerCase()) {
      const sent = await authPost(c, `recover?redirect_to=${encodeURIComponent(c.env.LAB_RECOVERY_ORIGIN!)}`, { email: target.email });
      await sent.body?.cancel();
      if (!sent.ok) return fail(c, "지금은 재설정 메일을 보낼 수 없어요. 잠시 뒤 다시 시도해 주세요.", 502);
    }
    return c.json({ ok: true });
  })
  .post("/reset", async c => {
    if (!recoveryConfigured(c.env)) return fail(c, "비밀번호 재설정이 아직 준비되지 않았어요.", 409);
    if (!await consume(c, "reset", 12, 15 * minute)) return fail(c, "잠시 뒤 다시 시도해 주세요.", 429);
    const b = await json(c); const password = pass(b.password); const token_hash = str(b.token, 256);
    if (!token_hash || password.length < 12) return fail(c, "재설정 링크와 12자 이상의 새 비밀번호를 확인해 주세요.");
    const a = await authResult(authPost(c, "verify", { type: "recovery", token_hash }));
    if (!validOwner(c, a)) return fail(c, "재설정 링크가 만료되었거나 이미 사용됐어요. 새 링크를 요청해 주세요.");
    return updatePassword(c, a!.access_token!, password);
  })
  .post("/password", owner, async c => {
    if (!await consume(c, "reauth", 8, 15 * minute)) return fail(c, "잠시 뒤 다시 시도해 주세요.", 429);
    const b = await json(c); const password = pass(b.password);
    if (password.length < 12) return fail(c, "새 비밀번호는 12자 이상으로 정해 주세요.");
    const a = await login(c, c.get("session").email, pass(b.current));
    if (!validOwner(c, a)) return fail(c, "현재 비밀번호를 다시 확인해 주세요.");
    return updatePassword(c, a!.access_token!, password);
  })
  .post("/pin", owner, async c => {
    const b = await json(c); const pin = pinValue(b.pin);
    if (!pin) return fail(c, "새 편집 코드는 숫자 4자리로 정해 주세요.");
    if (!await consume(c, "reauth", 8, 15 * minute)) return fail(c, "잠시 뒤 다시 시도해 주세요.", 429);
    const a = await login(c, c.get("session").email, pass(b.current));
    if (!validOwner(c, a)) return fail(c, "현재 비밀번호를 다시 확인해 주세요.");
    const salt = crypto.randomUUID(); const who = c.get("session").owner;
    const attempts = int(b.attempts, 3, 8, 5), cooldown = int(b.cooldown, 5, 60, 15), minutes=int(b.minutes,0,1440,0);
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO lab_lock(owner,salt,digest,minutes,attempts,cooldown) VALUES(?,?,?,0,?,?) ON CONFLICT(owner) DO UPDATE SET salt=excluded.salt,digest=excluded.digest,minutes=0,attempts=excluded.attempts,cooldown=excluded.cooldown").bind(who, salt, await pinHash(c.env.LAB_PIN_PEPPER!, salt, pin), attempts, cooldown),
      c.env.DB.prepare("UPDATE lab_session SET unlocked=0 WHERE owner=?").bind(who),
      c.env.DB.prepare("INSERT INTO lab_preferences VALUES('pin-duration',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(minutes)),
      c.env.DB.prepare("DELETE FROM lab_throttle WHERE key='pin'")
    ]);
    return c.json({ ok: true });
  })
  .post("/unlock", owner, async c => {
    const b = await json(c); const pin = pinValue(b.pin); const p = await lock(c);
    if (!p) return fail(c, "설정에서 먼저 편집 코드를 만들어 주세요.", 409);
    if (!pin) return fail(c, "숫자 4자리를 입력해 주세요.");
    if (!await consume(c, "pin", p.attempts, p.cooldown * minute)) return fail(c, "코드를 여러 번 틀렸어요. 잠시 뒤 다시 시도해 주세요.", 429);
    const digest = await pinHash(c.env.LAB_PIN_PEPPER!, p.salt, pin);
    if (!crypto.subtle.timingSafeEqual(enc.encode(digest), enc.encode(p.digest))) return fail(c, "편집 코드가 맞지 않아요.");
    const minutes=await duration(c), expires=c.get("session").expires;
    const until = minutes?Math.min(expires,Date.now()+minutes*minute):expires;
    const [result] = await c.env.DB.batch([
      c.env.DB.prepare("UPDATE lab_session SET unlocked=? WHERE hash=? AND EXISTS(SELECT 1 FROM lab_lock WHERE owner=? AND digest=?)").bind(until, c.get("session").hash, c.get("session").owner, p.digest),
      c.env.DB.prepare("DELETE FROM lab_throttle WHERE key='pin' AND EXISTS(SELECT 1 FROM lab_lock WHERE owner=? AND digest=?)").bind(c.get("session").owner, p.digest)
    ]);
    return result.meta.changes ? c.json({ until }) : fail(c, "편집 코드가 변경됐어요. 다시 확인해 주세요.", 409);
  });
