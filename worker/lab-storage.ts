import { upstream, type LabContext } from "./lab-auth";

export const bucket = "tiny-lab-private";
export const objectPath = `/storage/v1/object/${bucket}`;
export async function purge(c: LabContext) {
  const { results } = await c.env.DB.prepare(`SELECT id,path FROM lab_files WHERE pending=1 OR (pending=2 AND created<?) LIMIT 40`).bind(new Date(Date.now()-86_400_000).toISOString()).all<{id:string;path:string}>();
  if (!results.length) return true;
  if (!c.env.LAB_SUPABASE_SERVICE_KEY) return false;
  try {
    const resp = await upstream(c.env, objectPath, { method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({prefixes:results.map(r=>r.path)}) },true);
    await resp.body?.cancel();
    if (!resp.ok) return false;
    await c.env.DB.batch(results.map(r=>c.env.DB.prepare("DELETE FROM lab_files WHERE id=? AND pending<>0").bind(r.id)));
    return true;
  } catch { return false; }
}
