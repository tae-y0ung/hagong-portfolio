import { Hono } from "hono";
import { fail, json, owner, str, unlocked, upstream, type Env } from "./lab-auth";
import { find, history, stamp, touch } from "./lab-records";
import { bucket, objectPath, purge } from "./lab-storage";

const mount = new Hono<Env>();
const imageTypes = new Set(["image/png","image/jpeg","image/webp","image/gif"]);
async function mime(file: File) {
  const a = new Uint8Array(await file.slice(0,16).arrayBuffer());
  const ascii = String.fromCharCode(...a);
  if (a[0]===137 && ascii.slice(1,8)==="PNG\r\n\x1a\n") return "image/png";
  if (a[0]===255 && a[1]===216 && a[2]===255) return "image/jpeg";
  if (ascii.startsWith("RIFF") && ascii.slice(8,12)==="WEBP") return "image/webp";
  if (ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a")) return "image/gif";
  if (ascii.startsWith("%PDF-") && /\.pdf$/i.test(file.name)) return "application/pdf";
  if (/\.(zip|docx|xlsx|pptx)$/i.test(file.name) && /^PK(?:\x03\x04|\x05\x06)/.test(ascii)) return "application/zip";
  if (/\.(txt|md|csv|json)$/i.test(file.name) && file.size<=1024*1024) {
    try { if (!new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(await file.arrayBuffer()).includes("\x00")) return "text/plain"; } catch { return ""; }
  }
  return "";
}
const safeName = (s: string) => Array.from(s.replace(/[\u0000-\u001f\u007f/\\]/g,"_")).slice(0,180).join("") || "첨부";

export const files = mount
  .post("/upload", owner, unlocked, async c => {
    if (!c.env.LAB_SUPABASE_SERVICE_KEY) return fail(c,"비공개 파일 보관함이 아직 연결되지 않았어요.",409);
    if (Number(c.req.header("Content-Length")) > 11*1024*1024) return fail(c,"파일당 10MB 이하로 올려 주세요.",413);
    const form = await c.req.formData().catch(()=>null);
    if (!form) return fail(c,"올릴 파일을 다시 선택해 주세요.");
    const record = str(form.get("record"),40), file = form.get("file");
    const row = await find(c,record);
    if (!row) return fail(c,"먼저 기록을 저장해 주세요.",404);
    if (!(file instanceof File) || file.size<1 || file.size>10*1024*1024) return fail(c,"파일당 10MB 이하로 올려 주세요.",413);
    const format = await mime(file);
    if (!format) return fail(c,"PNG·JPG·WebP·GIF, PDF, ZIP, Office 문서 또는 UTF-8 텍스트 파일을 올려 주세요.");
    const count = await c.env.DB.prepare("SELECT count(*) AS n FROM lab_links WHERE record=?").bind(record).first<{n:number}>();
    if ((count?.n ?? 0)>=40) return fail(c,"기록마다 첨부를 40개까지 보관할 수 있어요.");
    const id = crypto.randomUUID(), path = `lab/${id}`, at = stamp();
    await c.env.DB.prepare("INSERT INTO lab_files VALUES(?,?,?,?,?,?,2)").bind(id,path,safeName(file.name),format,file.size,at).run();
    try {
      const res = await upstream(c.env, `${objectPath}/${path}`, { method:"POST", headers:{"Content-Type":format,"x-upsert":"false"},body:file },true);
      await res.body?.cancel();
      if (!res.ok) throw new Error("Upload failed");
      await c.env.DB.batch([
        c.env.DB.prepare("INSERT INTO lab_links(record,file,position) VALUES(?,?,COALESCE((SELECT max(position) FROM lab_links WHERE record=?),0)+1)").bind(record,id,record),
        c.env.DB.prepare("UPDATE lab_files SET pending=0 WHERE id=?").bind(id), touch(c,record,at),
        ...(row.kind === "project" ? [history(c,record,`${imageTypes.has(format) ? "이미지" : "파일"} 추가: ${safeName(file.name)}`,at)] : [])
      ]);
      return c.json({id},201);
    } catch {
      await c.env.DB.prepare("UPDATE lab_files SET pending=1 WHERE id=? AND pending=2").bind(id).run();
      await purge(c);
      return fail(c,"파일을 올리지 못했어요. 보관함을 확인한 뒤 다시 시도해 주세요.",502);
    }
  })
  .get("/file/:id", owner, async c => {
    const file = await c.env.DB.prepare(`SELECT path,name,mime FROM lab_files WHERE id=? AND pending=0 AND EXISTS(SELECT 1 FROM lab_links WHERE file=lab_files.id)`).bind(c.req.param("id")).first<{path:string;name:string;mime:string}>();
    if (!file) return fail(c,"첨부 파일이 없어요.",404);
    if (!c.env.LAB_SUPABASE_SERVICE_KEY) return fail(c,"비공개 파일 보관함이 아직 연결되지 않았어요.",409);
    const res = await upstream(c.env,`/storage/v1/object/authenticated/${bucket}/${file.path}`, {},true);
    if (!res.ok) { await res.body?.cancel(); return fail(c,"파일을 열 수 없어요. 잠시 뒤 다시 시도해 주세요.",502); }
    const mode = imageTypes.has(file.mime) && c.req.query("download") !== "1" ? "inline" : "attachment";
    return new Response(res.body,{ headers:{ "Content-Type":file.mime,"Content-Disposition":`${mode}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g,s=>`%${s.charCodeAt(0).toString(16)}`)}`,"Content-Security-Policy":"default-src 'none'; sandbox" } });
  })
  .patch("/attachment/:record/:id", owner, unlocked, async c => {
    const {record,id} = c.req.param(); const b = await json(c); const at=stamp();
    const row = await find(c,record);
    const item = await c.env.DB.prepare("SELECT l.position,f.mime FROM lab_links l JOIN lab_files f ON f.id=l.file WHERE l.record=? AND l.file=?").bind(record,id).first<{position:number;mime:string}>();
    if (!item || !row) return fail(c,"첨부 파일이 없어요.",404);
    const operations: D1PreparedStatement[] = [];
    if (typeof b.caption === "string") operations.push(c.env.DB.prepare("UPDATE lab_links SET caption=? WHERE record=? AND file=?").bind(str(b.caption,280),record,id));
    if (b.cover === true && imageTypes.has(item.mime)) operations.push(c.env.DB.prepare("UPDATE lab_links SET cover=0 WHERE record=? AND cover=1").bind(record),c.env.DB.prepare("UPDATE lab_links SET cover=1 WHERE record=? AND file=?").bind(record,id));
    if (b.cover === false) operations.push(c.env.DB.prepare("UPDATE lab_links SET cover=0 WHERE record=? AND file=?").bind(record,id));
    if (b.move === "up" || b.move === "down") {
      const neighbor = await c.env.DB.prepare(b.move === "up" ? "SELECT file,position FROM lab_links WHERE record=? AND position<? ORDER BY position DESC LIMIT 1" : "SELECT file,position FROM lab_links WHERE record=? AND position>? ORDER BY position LIMIT 1").bind(record,item.position).first<{file:string;position:number}>();
      if (neighbor) operations.push(c.env.DB.prepare("UPDATE lab_links SET position=CASE WHEN file=? THEN ? ELSE ? END WHERE record=? AND file IN (?,?)").bind(id,neighbor.position,item.position,record,id,neighbor.file));
    }
    if (operations.length) await c.env.DB.batch([...operations,touch(c,record,at),...(row.kind==="project" ? [history(c,record,"첨부 정보 변경",at)] : [])]);
    return c.json({ok:true});
  })
  .delete("/attachment/:record/:id", owner, unlocked, async c => {
    const {record,id} = c.req.param(); const at=stamp(); const row=await find(c,record);
    const attachment=await c.env.DB.prepare("SELECT f.name,f.mime FROM lab_links l JOIN lab_files f ON f.id=l.file WHERE l.record=? AND l.file=?").bind(record,id).first<{name:string;mime:string}>();
    if (!row || !attachment) return fail(c,"삭제할 첨부가 없어요.",404);
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM lab_links WHERE record=? AND file=?").bind(record,id),
      c.env.DB.prepare(`UPDATE lab_sections SET blocks=(SELECT json_group_array(json(j.value)) FROM json_each(lab_sections.blocks) j WHERE COALESCE(json_extract(j.value,'$.file'),'')<>?) WHERE project=?`).bind(id,record),
      c.env.DB.prepare(`UPDATE lab_archive_sections SET blocks=(SELECT json_group_array(json(j.value)) FROM json_each(lab_archive_sections.blocks) j WHERE COALESCE(json_extract(j.value,'$.file'),'')<>?) WHERE record=?`).bind(id,record),
      touch(c,record,at), ...(row.kind==="project" ? [history(c,record,`${imageTypes.has(attachment.mime) ? "이미지" : "파일"} 삭제: ${attachment.name}`,at)] : [])
    ]);
    return c.json({ok:true,cleanup:await purge(c)});
  })
  .post("/cleanup",owner,unlocked,async c => (await purge(c)) ? c.json({ok:true}) : fail(c,"파일 정리를 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.",502));
