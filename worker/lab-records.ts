import { Hono } from "hono";
import { blockTypes, displayDefaults, hrefOf, ideaFields, logFields, sections, stages, type Block, type Entry, type History, type Kind } from "../src/lab-model";
import { allKinds, isArchive, labs, templateFields, templateSections, templates, variants, type Lab } from "../src/lab-catalog";
import { configured, fail, int, json, owner, str, unlocked, type Env, type LabContext } from "./lab-auth";
import { purge } from "./lab-storage";

export const stamp = () => new Date().toISOString();
const kinds = new Set<string>(allKinds);
type Row = Omit<Entry, "extra"> & { extra: string; archive_kind?: Kind | null };
const output = ({archive_kind,...r}: Row):Entry => ({ ...r, kind:archive_kind??r.kind, extra: JSON.parse(r.extra) as Entry["extra"] });
const joined = "SELECT r.*,a.kind AS archive_kind FROM lab_records r LEFT JOIN lab_record_types a ON a.record=r.id";
const published = "COALESCE(json_type(r.extra,'$.draft') IN ('null','false') OR json_extract(r.extra,'$.draft') IN ('',0),1)";
const milestoneNotes = "(note LIKE '상태 변경:%' OR note LIKE '주요 이력:%' OR note='아이디어를 프로젝트로 전환')";
const hideFileRefs = (text: string) => text.replace(/\[\[file:[a-f0-9-]{36}\]\]/gi, "[비공개 첨부]");
const readKeywords = (prefs: Record<string, unknown>) => Object.fromEntries(Object.keys(labs).flatMap(k=>{const value=prefs[`keywords:${k}`];return Array.isArray(value)?[[k,value]]:[];}));
export const find = async (c: LabContext, id: string) => {const row=await c.env.DB.prepare(`${joined} WHERE r.id=?`).bind(id).first<Row>();return row?{...row,kind:row.archive_kind??row.kind}:null;};
export const history = (c: LabContext, id: string, note: string, at: string) => c.env.DB.prepare("INSERT INTO lab_history(project,note,at) VALUES(?,?,?)").bind(id, note, at);
export const touch = (c: LabContext, id: string, at: string) => c.env.DB.prepare("UPDATE lab_records SET updated=? WHERE id=?").bind(at, id);
const addSections = (c: LabContext, id: string, initial: Block[][] = []) => sections.map((_, i) => c.env.DB.prepare("INSERT INTO lab_sections VALUES(?,?,?)").bind(id, i + 1, JSON.stringify(initial[i] ?? [])));
const normalizeTags = (v: unknown) => [...new Set(str(v, 600).split(/[,\n]/).map(s => s.trim().replace(/^#/, "").slice(0, 32)).filter(Boolean))].slice(0, 20).join(", ");
const validDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const insert = (c: LabContext, id: string, kind: Kind, body: Pick<Row, "title" | "body" | "category" | "tags" | "extra" | "status" | "day" | "project">, at: string, source: string | null = null) => c.env.DB.prepare(`INSERT INTO lab_records(id,kind,title,body,category,tags,extra,status,day,project,source,position,created,updated)
  VALUES(?,?,?,?,?,?,?,?,?,?,?, COALESCE((SELECT MAX(position) FROM lab_records WHERE kind=?),0)+1,?,?)`).bind(id, kind, body.title, body.body, body.category, body.tags, body.extra, body.status, body.day, body.project, source, kind, at, at);
async function data(c: LabContext, b: Record<string, unknown>, kind: Kind) {
  const title = str(b.title, 120), body = str(b.body, 18_000), category = str(b.category, 60), tags = normalizeTags(b.tags);
  const raw = b.extra && typeof b.extra === "object" ? b.extra as Record<string, unknown> : {};
  const draft=raw.draft===true||raw.draft==="1";
  if(isArchive(kind)){
    const template=templates[kind], list=variants(kind), variant=str(raw.variant,24)||list[0]||"";
    if(list.length&&!list.includes(variant))return null;
    const day=str(b.day,10),end=str(raw.end,10),state=str(b.status,16),parent=kind==="experiment"?str(b.project,40)||null:null;
    if(!title||(day&&!validDay(day))||(end&&(!day||!validDay(end)||end<day))||(parent&&(await find(c,parent))?.kind!=="research")||!template.states.some(s=>s===state))return null;
    const fields=templateFields(kind,variant,str(raw.subtype,100)), info:Record<string,string>={};
    for(const [key,,options] of fields){const value=str(raw[key],key==="resources"||key==="achievement"?3000:400);if(options&&value&&!options.includes(value))return null;if((key==="submitted"||key==="validity")&&value&&!validDay(value))return null;if(value)info[key]=value;}
    const links=str(raw.links,5000);if(links)info.links=links;
    if(kind==="course"&&Array.isArray(raw.assignments)){
      if(raw.assignments.length>20)return null;
      const assignments=raw.assignments.flatMap((a:unknown)=>{if(!a||typeof a!=="object")return [];const v=a as Record<string,unknown>;const title=str(v.title,120);if(!title)return [];return [{title,period:str(v.period,120),body:str(v.body,2000),method:str(v.method,2000),result:str(v.result,2000)}];});
      if(assignments.length)info.assignments=JSON.stringify(assignments);
    }
    return {title,body,category,tags,extra:JSON.stringify({...info,...(variant?{variant}:{}),...(end?{end}:{}),...(draft?{draft:"1"}:{})}), status:state as Row["status"], day,project:parent};
  }
  const fields=Object.fromEntries(Object.keys(kind === "idea" ? ideaFields : kind === "log" ? logFields : {}).map(key => [key, str(raw[key], 5000)]));
  const end=str(raw.end,10), extra = JSON.stringify({...fields,...(draft?{draft:"1"}:{}),...(end?{end}:{})});
  const stage = str(b.status, 16), day = str(b.day, 10), project = kind === "log" ? str(b.project, 40) || null : null;
  if (!title || ((day||kind === "log") && !validDay(day)) || (end&&(!day||!validDay(end)||end<day)) || (kind === "project" && !Object.hasOwn(stages, stage)) || (project && (await find(c, project))?.kind !== "project")) return null;
  return { title, body, category, tags, extra, status: (kind === "project" ? stage : "") as Row["status"], day, project };
}
async function snapshot(c: LabContext) {
  const [r,f,p,q,h] = await c.env.DB.batch<Record<string,unknown>>([
    c.env.DB.prepare(`${joined} ORDER BY r.seq`),
    c.env.DB.prepare("SELECT f.id,f.name,f.mime,f.size,l.record,l.caption,l.position,l.cover FROM lab_links l JOIN lab_files f ON f.id=l.file WHERE f.pending=0 ORDER BY l.position,f.id"),
    c.env.DB.prepare("SELECT key,value FROM lab_preferences"),
    c.env.DB.prepare("SELECT count(*) AS n FROM lab_files WHERE pending=1"),
    c.env.DB.prepare(`SELECT * FROM lab_history WHERE ${milestoneNotes} ORDER BY seq DESC`)
  ]);
  const prefs = Object.fromEntries(p.results.map(row => [String(row.key), JSON.parse(String(row.value))]));
  const readmes=Object.fromEntries(Object.keys(labs).flatMap(k=>{const value=prefs[`readme:${k}`];return typeof value==="string"?[[k,value]]:[];}));
  const keywords=readKeywords(prefs);
  return { records: r.results.map(row=>output(row as Row)), files: f.results, profile: prefs.profile ?? [], profilePublished: prefs["profile-published"] === true, display: { ...displayDefaults, ...prefs.display }, pending: q.results[0]?.n ?? 0,readmes,keywords,milestones:h.results };
}

async function publicSnapshot(c: LabContext) {
  const [r,p,h] = await c.env.DB.batch<Record<string,unknown>>([
    c.env.DB.prepare(`${joined} WHERE ${published} ORDER BY r.seq`),
    c.env.DB.prepare("SELECT key,value FROM lab_preferences WHERE key IN ('keywords:deve','keywords:envi','keywords:acti')"),
    c.env.DB.prepare(`SELECT h.* FROM lab_history h JOIN lab_records r ON r.id=h.project WHERE ${published} AND ${milestoneNotes} ORDER BY h.seq DESC`),
  ]);
  const ids = new Set(r.results.map(row => row.id));
  const records = (r.results as Row[]).map(output).map(entry=>({
    ...entry, body:hideFileRefs(entry.body),
    extra:Object.fromEntries(Object.entries(entry.extra).filter(([key])=>key!=="draft").map(([key,value])=>[key,hideFileRefs(value)])),
    project:ids.has(entry.project)?entry.project:null, source:ids.has(entry.source)?entry.source:null,
  }));
  const keywords = readKeywords(Object.fromEntries(p.results.map(row=>[String(row.key),JSON.parse(String(row.value))])));
  return { records,keywords,milestones:(h.results as History[]).map(item=>({...item,note:hideFileRefs(item.note)})) };
}

async function recordDetails(c: LabContext, publicOnly: boolean) {
  const id = c.req.param("id")!;
  // Read visibility and content in one batch, including when a record is moved back to drafts.
  const [r,legacy,archive,h] = await c.env.DB.batch<Record<string,unknown>>([
    c.env.DB.prepare(`${joined} WHERE r.id=?${publicOnly?` AND ${published}`:""}`).bind(id),
    c.env.DB.prepare("SELECT section,blocks FROM lab_sections WHERE project=? ORDER BY section").bind(id),
    c.env.DB.prepare("SELECT section,blocks FROM lab_archive_sections WHERE record=? ORDER BY section").bind(id),
    c.env.DB.prepare(`SELECT * FROM lab_history WHERE project=?${publicOnly?" AND note NOT LIKE '이미지 추가:%' AND note NOT LIKE '파일 추가:%' AND note NOT LIKE '이미지 삭제:%' AND note NOT LIKE '파일 삭제:%' AND note<>'첨부 정보 변경'":""} ORDER BY seq DESC LIMIT 200`).bind(id),
  ]);
  const row = r.results[0] as Row | undefined;
  if (!row) return fail(c,"기록을 찾을 수 없어요.",404);
  const s = isArchive(row.archive_kind??row.kind)?archive:legacy;
  return c.json({ sections:s.results.map(x=>{
    const blocks=JSON.parse(String(x.blocks)) as Block[];
    return {section:x.section,blocks:publicOnly?blocks.filter(b=>b.type!=="file"&&b.type!=="image").map(({type,text,label})=>({type,text:hideFileRefs(text),...(label?{label:hideFileRefs(label)}:{})})):blocks};
  }),history:publicOnly?(h.results as History[]).map(item=>({...item,note:hideFileRefs(item.note)})):h.results });
}
export const records = new Hono<Env>()
  .get("/public-snapshot", async c => c.json(await publicSnapshot(c)))
  .get("/public-records/:id", c => recordDetails(c,true))
  .get("/public-profile", async c => {
    if (!configured(c.env)) return c.json({ items: [] });
    const raw = await c.env.DB.prepare("SELECT value FROM lab_preferences WHERE key='profile' AND EXISTS(SELECT 1 FROM lab_preferences WHERE key='profile-published' AND value='true')").first<string>("value");
    const profile: unknown = raw ? JSON.parse(raw) : [];
    const items = Array.isArray(profile) ? profile.flatMap((item: unknown) => {
      if (!item || typeof item !== "object" || !("public" in item) || item.public !== true || !("label" in item) || !("value" in item)) return [];
      const label = str(item.label,60), value = str(item.value,3000);
      return label && value ? [{ label, value }] : [];
    }) : [];
    return c.json({ items });
  })
  .get("/snapshot", owner, async c => c.json(await snapshot(c)))
  .get("/export", owner, async c => {
    const [s,h] = await c.env.DB.batch<Record<string,unknown>>([c.env.DB.prepare("SELECT * FROM lab_sections UNION ALL SELECT record,section,blocks FROM lab_archive_sections ORDER BY project,section"), c.env.DB.prepare("SELECT * FROM lab_history ORDER BY seq")]);
    c.header("Content-Disposition", "attachment; filename=tiny-lab-backup.json");
    return c.json({ version: 2, exported: stamp(), ...await snapshot(c), sections: s.results.map(x => ({ ...x, blocks: JSON.parse(String(x.blocks)) })), history: h.results });
  })
  .get("/records/:id", owner, c => recordDetails(c,false))
  .post("/records", owner, async c => {
    const b = await json(c); const kind = str(b.kind, 12) as Kind;
    if (!kinds.has(kind)) return fail(c, "기록 유형을 확인해 주세요.");
    const fields = await data(c,b,kind);
    if (!fields) return fail(c, "제목과 날짜 또는 프로젝트를 확인해 주세요.");
    const id = crypto.randomUUID(), at = stamp();
    await c.env.DB.batch([insert(c,id,isArchive(kind)?"idea":kind,fields,at),...(isArchive(kind)?[c.env.DB.prepare("INSERT INTO lab_record_types(record,kind) VALUES(?,?)").bind(id,kind)]:[]), ...(kind === "project" ? [...addSections(c,id), history(c,id,"프로젝트 생성",at)] : [])]);
    return c.json({ id },201);
  })
  .patch("/records/:id", owner, unlocked, async c => {
    const id = c.req.param("id"), row = await find(c,id);
    if (!row) return fail(c,"수정할 기록을 찾을 수 없어요.",404);
    const b = await json(c), fields = await data(c,b,row.kind);
    if (!fields) return fail(c,"제목, 날짜, 상태 또는 연결할 프로젝트를 확인해 주세요.");
    if (b.updated !== row.updated) return fail(c,"다른 탭에서 수정된 기록이에요. 최신 내용을 다시 열어 주세요.",409);
    const at = stamp();
    const old=output(row).extra, updatedFields=JSON.parse(fields.extra) as Entry["extra"];
    if(old.variant&&old.variant!==updatedFields.variant)return fail(c,"작성한 기록의 하위 유형은 바꿀 수 없어요. 새 유형의 기록을 만들어 주세요.",409);
    const changes = [row.status !== fields.status ? `상태 변경: ${row.status} → ${fields.status}` : "", row.kind==="project"&&row.body !== fields.body ? "프로젝트 소개 수정" : "", row.kind==="project"&&(row.title !== fields.title || row.category !== fields.category || row.tags !== fields.tags) ? "프로젝트 기본 정보 수정" : ""].filter(Boolean);
    const [updated] = await c.env.DB.batch([
      c.env.DB.prepare("UPDATE lab_records SET title=?,body=?,category=?,tags=?,extra=?,status=?,day=?,project=?,updated=? WHERE id=? AND updated=?").bind(fields.title,fields.body,fields.category,fields.tags,fields.extra,fields.status,fields.day,fields.project,at,id,row.updated),
      ...changes.map(note => c.env.DB.prepare("INSERT INTO lab_history(project,note,at) SELECT id,?,? FROM lab_records WHERE id=? AND updated=?").bind(note,at,id,at))
    ]);
    return updated.meta.changes ? c.json({ ok:true }) : fail(c,"기록이 이미 변경됐어요. 최신 내용을 다시 열어 주세요.",409);
  })
  .delete("/records/:id", owner, unlocked, async c => {
    const id = c.req.param("id");
    if (await c.env.DB.prepare("SELECT id FROM lab_records WHERE source=?").bind(id).first()) return fail(c,"이 아이디어를 원본으로 쓰는 프로젝트가 있어요. 원본 보존을 위해 삭제할 수 없어요.",409);
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM lab_records WHERE id=?").bind(id),
      c.env.DB.prepare("UPDATE lab_preferences SET value=(SELECT COALESCE(json_group_array(json(j.value)), '[]') FROM json_each(lab_preferences.value) j WHERE COALESCE(json_extract(j.value,'$.record'),'')<>?) WHERE key='profile'").bind(id)
    ]);
    return r.meta.changes ? c.json({ ok:true, cleanup:await purge(c) }) : fail(c,"삭제할 기록이 없어요.",404);
  })
  .post("/convert/:id", owner, unlocked, async c => {
    const source = c.req.param("id"), row = await find(c,source);
    if (row?.kind !== "idea") return fail(c,"원본 아이디어가 없어요.",404);
    const memo = output(row).extra;
    if (memo.draft) return fail(c,"임시 저장한 아이디어를 먼저 정식으로 저장해 주세요.",409);
    const old = await c.env.DB.prepare("SELECT id FROM lab_records WHERE source=?").bind(source).first<{id: string}>();
    if (old) return c.json({ id: old.id });
    const id = crypto.randomUUID(), at = stamp();
    const text = (value: string) => value ? [{ type: "text" as const, text: value }] : [];
    const initial = [text(row.body), text([memo.reason,memo.problem].filter(Boolean).join("\n\n")), text([memo.features,memo.links].filter(Boolean).join("\n\n")), text(memo.features || "")];
    await c.env.DB.batch([insert(c,id,"project",{ ...row, status:"PLANNING", project:null, extra:"{}" },at,source), ...addSections(c,id,initial),
      c.env.DB.prepare("INSERT INTO lab_links SELECT ?,file,caption,position,cover FROM lab_links WHERE record=?").bind(id,source), history(c,id,"아이디어를 프로젝트로 전환",at)]);
    return c.json({ id },201);
  })
  .put("/section/:id/:section", owner, unlocked, async c => {
    const id = c.req.param("id"), section = Number(c.req.param("section"));
    const row=await find(c,id);
    if(!row)return fail(c,"기록을 찾을 수 없어요.",404);
    const saved=output(row).extra, catalog=isArchive(row.kind)?templateSections(row.kind,saved.variant??"",saved.subtype??""):row.kind==="project"?sections:[];
    if (!Number.isInteger(section) || section < 1 || section > catalog.length) return fail(c,"이 기록에는 해당 항목이 없어요.",404);
    const { blocks, milestone } = await json(c);
    if (!Array.isArray(blocks) || blocks.length > 40) return fail(c,"한 항목에 블록을 최대 40개까지 넣을 수 있어요.");
    const ids = new Set((await c.env.DB.prepare("SELECT file FROM lab_links WHERE record=?").bind(id).all<{file:string}>()).results.map(r => r.file));
    const normalized: Block[] = [];
    for (const b of blocks) {
      if (!b || typeof b !== "object" || !Object.hasOwn(blockTypes,b.type)) return fail(c,"블록 종류를 확인해 주세요.");
      const type = b.type as Block["type"], text = str(b.text,12000), label = str(b.label,160), file = str(b.file,40);
      if (type === "link" && !hrefOf(text)) return fail(c,"외부 링크는 https:// 또는 http://로 시작해야 해요.");
      if ((type === "file" || type === "image") && !ids.has(file)) return fail(c,"이 기록에 올린 파일을 선택해 주세요.");
      normalized.push({type,text,label,file});
    }
    const at = stamp();
    const stmt=isArchive(row.kind)?c.env.DB.prepare("INSERT INTO lab_archive_sections(record,section,blocks) VALUES(?,?,?) ON CONFLICT(record,section) DO UPDATE SET blocks=excluded.blocks").bind(id,section,JSON.stringify(normalized)):c.env.DB.prepare("UPDATE lab_sections SET blocks=? WHERE project=? AND section=?").bind(JSON.stringify(normalized),id,section);
    const note=str(milestone,240);
    await c.env.DB.batch([stmt,touch(c,id,at),...(note?[history(c,id,`주요 이력: ${note}`,at)]:row.kind==="project"?[history(c,id,`${catalog[section-1][0]} 수정`,at)]:[])]);
    return c.json({ok:true});
  })
  .post("/milestone/:id", owner, unlocked, async c=>{
    const id=c.req.param("id"), b=await json(c), note=str(b.note,240), day=str(b.day,10), row=await find(c,id);
    if(!row)return fail(c,"기록을 찾을 수 없어요.",404);
    if(!note||day&&!validDay(day))return fail(c,"주요 변경 내용과 날짜를 확인해 주세요.");
    const at=stamp();
    await c.env.DB.batch([history(c,id,`주요 이력: ${note}`,day?`${day}T12:00:00.000Z`:at),touch(c,id,at)]);
    return c.json({ok:true},201);
  })
  .put("/readme/:area", owner, unlocked, async c=>{
    const area=c.req.param("area"), text=str((await json(c)).text,4000);
    if(!Object.hasOwn(labs,area)||!text)return fail(c,"LAB 소개를 입력해 주세요.");
    await c.env.DB.prepare("INSERT INTO lab_preferences VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(`readme:${area as Lab}`,JSON.stringify(text)).run();
    return c.json({ok:true});
  })
  .put("/keywords/:area", owner, unlocked, async c=>{
    const area=c.req.param("area"), {keywords}=await json(c);
    if(!Object.hasOwn(labs,area)||typeof keywords!=="string"||keywords.length>320)return fail(c,"LAB 키워드를 확인해 주세요.");
    const list=[...new Set(keywords.split(/[,，\n]/).map(word=>word.trim()).filter(Boolean))];
    if(list.length>8||list.some(word=>word.length>30))return fail(c,"키워드는 8개까지, 하나당 30자 이하로 입력해 주세요.");
    await c.env.DB.prepare("INSERT INTO lab_preferences VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(`keywords:${area}`,JSON.stringify(list)).run();
    return c.json({ok:true});
  })
  .put("/order", owner, unlocked, async c => {
    const b = await json(c), id = str(b.id,40), before = str(b.before,40) || null;
    const rows = (await c.env.DB.prepare("SELECT id FROM lab_records WHERE kind='project' ORDER BY position,seq").all<{id:string}>()).results;
    if (before === id || !rows.some(r=>r.id===id) || (before && !rows.some(r=>r.id===before))) return fail(c,"이동할 프로젝트를 확인해 주세요.");
    const at = stamp();
    const order = rows.map(r=>r.id).filter(x=>x!==id);
    order.splice(before ? order.indexOf(before) : order.length, 0, id);
    await c.env.DB.batch([c.env.DB.prepare("UPDATE lab_records SET position=(SELECT CAST(key AS INTEGER)+1 FROM json_each(?) WHERE value=lab_records.id) WHERE kind='project' AND id IN(SELECT value FROM json_each(?))").bind(JSON.stringify(order),JSON.stringify(order)), history(c,id,"프로젝트 순서 변경",at)]);
    return c.json({ok:true});
  })
  .put("/display", owner, async c => {
    const b = await json(c);
    const value = { font:int(b.font,13,21,15), width:int(b.width,760,1440,1180), spacing:int(b.spacing,16,48,32), theme:["paper","sage","night"].includes(String(b.theme)) ? b.theme : "paper", mode:b.mode === "list" ? "list" : "cards", sort:b.sort === "custom" ? "custom" : "created" };
    await c.env.DB.prepare("INSERT INTO lab_preferences VALUES('display',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(value)).run();
    return c.json({ok:true});
  })
  .put("/profile", owner, unlocked, async c => {
    const { profile, published } = await json(c);
    if (!Array.isArray(profile) || profile.length > 35 || profile.some(p => !p || typeof p !== "object" || !str(p.label,60))) return fail(c,"프로필 항목 이름을 확인해 주세요. 최대 35개까지 저장할 수 있어요.");
    const value = profile.map(p=>({label:str(p.label,60),value:str(p.value,3000),public:p.public === true,...(str(p.record,40)?{record:str(p.record,40)}:{})}));
    const linked=new Set(value.flatMap(p=>p.record?[p.record]:[]));
    if(linked.size){const valid=await c.env.DB.prepare("SELECT count(*) AS n FROM lab_records WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify([...linked])).first<number>("n");if(valid!==linked.size)return fail(c,"연결할 기록을 다시 선택해 주세요.");}
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO lab_preferences VALUES('profile',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(value)),
      c.env.DB.prepare("INSERT INTO lab_preferences VALUES('profile-published',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(published === true))
    ]);
    return c.json({ok:true});
  });
