// Runs against an isolated D1 instance and a test-only identity/storage provider.
// LAB_BROWSER=1 also drives the workbench in the running Vite preview.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { createRequire } from "node:module";

const who = {id:"00000000-0000-4000-8000-000000000001",email:"owner@example.test"};
const other = {id:"00000000-0000-4000-8000-000000000002",email:"other@example.test"};
const initial = "fixture-password-123", reset = "fixture-reset-password-123";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yRHUAAAAASUVORK5CYII=","base64");
const objects = new Map();
let password = initial, mailCount = 0;
const out = await build({entryPoints:["worker/index.ts"],bundle:true,write:false,format:"esm",platform:"browser"});
const mf = new Miniflare(convertV4MiniflareOptions({ logRequests:false,workers:[{name:"tiny-lab-test",modules:true,script:out.outputFiles[0].text,compatibilityDate:"2025-10-01",d1Databases:["DB"],
  bindings:{LAB_SUPABASE_URL:"https://fixture.supabase.co",LAB_SUPABASE_ANON_KEY:"fixture-public",LAB_SUPABASE_SERVICE_KEY:"fixture-secret",LAB_OWNER_ID:who.id,LAB_PIN_PEPPER:"fixture-pepper-at-least-32-characters"},
  outboundService:async req=>{
    const u=new URL(req.url);
    assert.equal(u.origin,"https://fixture.supabase.co");
    if(u.pathname==="/auth/v1/token"){
      const b=await req.json();
      if(b.email===other.email&&b.password===initial)return Response.json({user:other,access_token:"fixture-other"});
      return b.email===who.email&&b.password===password?Response.json({user:who,access_token:"fixture-owner"}):Response.json({},{status:400});
    }
    if(u.pathname===`/auth/v1/admin/users/${who.id}`)return Response.json(who);
    if(u.pathname==="/auth/v1/recover"){mailCount++;return Response.json({});}
    if(u.pathname==="/auth/v1/user"&&req.method==="PUT"){
      assert.equal(req.headers.get("Authorization"),"Bearer fixture-owner");password=(await req.json()).password;return Response.json(who);
    }
    if(req.method==="DELETE"&&u.pathname==="/storage/v1/object/tiny-lab-private"){
      assert.equal(req.headers.get("apikey"),"fixture-secret");for(const key of (await req.json()).prefixes)objects.delete(key);return Response.json([]);
    }
    const match=u.pathname.match(/^\/storage\/v1\/object\/(?:authenticated\/)?tiny-lab-private\/(lab\/[a-z\d-]+)$/);
    if(match){assert.equal(req.headers.get("apikey"),"fixture-secret");if(req.method==="POST"){objects.set(match[1],await req.arrayBuffer());return Response.json({});}if(objects.has(match[1]))return new Response(objects.get(match[1]));}
    return new Response(null,{status:404});
  }}]
}));
const db=await mf.getD1Database("DB");
let sid="";
async function req(path,{method="GET",body,expected=200,cookie=sid,csrf=true}={}){
  const url=`http://localhost/api/${path}`;
  const outgoing=new Request(url,{method,headers:{...(csrf?{"X-Tiny-Lab":"1"}:{}),...(cookie?{Cookie:cookie}:{}),...(body&&!(body instanceof FormData)?{"Content-Type":"application/json"}:{})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined});
  const r=await mf.dispatchFetch(url,{method,headers:Object.fromEntries(outgoing.headers),body:body?await outgoing.arrayBuffer():undefined});
  assert.equal(r.status,expected,`${method} ${path} returned ${r.status}${r.status===expected?"":`: ${await r.text()}`}`);
  return r;
}
const action=async(path,method,body,expected=200)=>(await req(path,{method,body,expected})).json();
const snap=async()=>(await req("lab/snapshot")).json();
const publicRead=async(path="public-snapshot")=>(await req(`lab/${path}`,{cookie:""})).json();
const upload=(record,file=new File([png],"테스트.png",{type:"image/png"}))=>{const f=new FormData();f.set("record",record);f.set("file",file);return f;};

try {
  const schema = (await readFile("schema.sql","utf8")).replace(/^\s*--.*$/gm,"");
  const statements=schema.split(/;\s*(?=CREATE|$)/i).filter(x=>x.trim());
  const legacyStatements=statements.filter(sql=>!sql.includes("lab_record_types")&&!sql.includes("lab_archive_sections"));
  for(const sql of legacyStatements)await db.prepare(sql.trim()).run();
  const legacyAt="2025-04-02T08:00:00.000Z", legacyFile="10000000-0000-4000-8000-000000000001";
  await db.batch([
    db.prepare("INSERT INTO lab_records(id,kind,title,body,position,created,updated) VALUES('old-idea','idea','기존 메모','원본',4,?,?)").bind(legacyAt,legacyAt),
    db.prepare("INSERT INTO lab_records(id,kind,title,body,source,status,position,created,updated) VALUES('old-project','project','이전 프로젝트','이전 개요','old-idea','BUILDING',7,?,?)").bind(legacyAt,legacyAt),
    db.prepare("INSERT INTO lab_records(id,kind,title,body,project,day,created,updated) VALUES('old-log','log','기존 일지','이전 작업','old-project','2025-04-02',?,?)").bind(legacyAt,legacyAt),
    db.prepare("INSERT INTO lab_sections VALUES('old-project',1,?)").bind(JSON.stringify([{type:"text",text:"이전 섹션"}])),
    db.prepare("INSERT INTO lab_history(project,note,at) VALUES('old-project','주요 이력: 기존 버전 보존',?)").bind(legacyAt),
    db.prepare("INSERT INTO lab_files VALUES(?,?,?, 'image/png',?,?,0)").bind(legacyFile,`lab/${legacyFile}`,"이전.png",png.length,legacyAt),
    db.prepare("INSERT INTO lab_links VALUES('old-project',?,'기존 캡션',1,1)").bind(legacyFile),
  ]);
  objects.set(`lab/${legacyFile}`,png);
  for(let round=0;round<2;round++)for(const sql of statements)await db.prepare(sql.trim()).run();
  await req("lab/snapshot",{expected:401});
  await req("lab/records",{method:"POST",expected:401,body:{kind:"idea",title:"차단"}});
  await req("lab/records",{method:"POST",expected:403,csrf:false,body:{kind:"idea",title:"차단"}});
  await action("account/login","POST",{email:other.email,password:initial},401);
  const signed=await req("account/login",{method:"POST",body:{email:who.email,password}});
  const setCookie=signed.headers.get("set-cookie");assert.match(setCookie,/HttpOnly/i);assert.match(setCookie,/Secure/i);assert.match(setCookie,/SameSite=Strict/i);sid=setCookie.split(";")[0];
  const preserved=await snap();assert.equal(preserved.records.length,3);assert.equal(preserved.records.find(r=>r.id==="old-log").project,"old-project");assert.equal(preserved.records.find(r=>r.id==="old-project").position,7);assert.equal(preserved.records.find(r=>r.id==="old-project").source,"old-idea");assert.equal(preserved.records.find(r=>r.id==="old-idea").created,legacyAt);assert.equal(preserved.files[0].caption,"기존 캡션");assert.equal(preserved.milestones[0].note,"주요 이력: 기존 버전 보존");assert.equal((await action("lab/records/old-project","GET")).sections[0].blocks[0].text,"이전 섹션");assert.deepEqual(Buffer.from(await (await req(`lab/file/${legacyFile}`)).arrayBuffer()),png);
  const {id:idea}=await action("lab/records","POST",{kind:"idea",title:"새 아이디어",body:"기존 메모",extra:{reason:"첫 계기"},category:"환경",tags:"물, 디자인, 물"},201);
  let snapshot=await snap();assert.equal(snapshot.records.find(r=>r.id===idea).tags,"물, 디자인");
  const before=snapshot.records.find(r=>r.id===idea);
  await action(`lab/records/${idea}`,"PATCH",{title:"잠금 확인",updated:before.updated},423);
  await action("account/pin","POST",{pin:"0521",current:initial,attempts:3,minutes:0,cooldown:5});
  const lock=await db.prepare("SELECT digest,salt FROM lab_lock").first();assert.equal(lock.digest.length,64);assert.notEqual(lock.digest,"0521");
  for(let i=0;i<3;i++)await action("account/unlock","POST",{pin:"9000"},400);
  await action("account/unlock","POST",{pin:"0521"},429);
  await db.prepare("UPDATE lab_throttle SET until_ms=0 WHERE key='pin'").run();
  const {until}=await action("account/unlock","POST",{pin:"0521"});
  const sessionData=await db.prepare("SELECT expires,unlocked FROM lab_session").first();
  assert.equal(until,sessionData.expires);assert.equal(sessionData.unlocked,sessionData.expires);
  await action(`lab/records/${idea}`,"PATCH",{...before,title:"수정한 아이디어"});
  await action(`lab/records/${idea}`,"PATCH",{...before,title:"오래된 편집"},409);
  assert.notEqual((await snap()).records.find(r=>r.id===idea).updated,before.updated);
  await action("lab/upload","POST",upload(idea,new File(["<svg>"],"거부.svg",{type:"image/svg+xml"})),400);
  const {id:file}=await action("lab/upload","POST",upload(idea),201);assert.equal(objects.size,2);
  assert.equal((await req(`lab/file/${file}`)).headers.get("content-type"),"image/png");
  await req(`lab/file/${file}`,{expected:401,cookie:""});
  const {id:proj}=await action(`lab/convert/${idea}`,"POST",{},201);
  assert.equal((await action(`lab/convert/${idea}`,"POST",{})).id,proj);
  snapshot=await snap();assert.equal(snapshot.files.filter(f=>f.id===file).length,2);assert.equal(snapshot.records.find(r=>r.id===idea).created,before.created);
  const p=await (await req(`lab/records/${proj}`)).json();assert.equal(p.sections.length,8);assert.equal(p.sections[0].blocks[0].text,"기존 메모");
  await action(`lab/section/${proj}/4`,"PUT",{blocks:[{type:"heading",text:"기능 A"},{type:"checklist",text:"[x] 첫 작업"},{type:"image",text:"캡션",file}]});
  await action(`lab/section/${proj}/4`,"PUT",{blocks:[{type:"link",text:"javascript:void(0)"}]},400);
  const {id:second}=await action("lab/records","POST",{kind:"project",title:"두 번째 프로젝트",status:"BUILDING"},201);
  await action("lab/order","PUT",{id:second,before:proj});
  snapshot=await snap();assert.deepEqual(snapshot.records.filter(r=>r.kind==="project").map(r=>r.id),["old-project",proj,second]);assert.equal(snapshot.records.find(r=>r.id===second).position,2);
  const {id:log}=await action("lab/records","POST",{kind:"log",title:"연결 일지",day:"2026-12-17",project:proj,extra:{solution:"처음부터 하나씩"}},201);
  assert.equal((await snap()).records.find(r=>r.id===log).project,proj);
  await action("lab/profile","PUT",{profile:[{label:"주전공",value:"환경공학"}]});
  assert.deepEqual(await (await req("lab/public-profile",{cookie:""})).json(),{items:[]});
  const profile=[{label:"주전공",value:"환경공학"},{label:"닉네임",value:"하공 테스트",public:true},{label:"이메일",value:"private@example.test",public:false}];
  await action("lab/profile","PUT",{profile});
  assert.deepEqual(await (await req("lab/public-profile",{cookie:""})).json(),{items:[]});
  await action("lab/profile","PUT",{profile,published:true});
  assert.deepEqual(await (await req("lab/public-profile",{cookie:""})).json(),{items:[{label:"닉네임",value:"하공 테스트"}]});
  await req("lab/profile",{method:"PUT",body:{profile,published:false},cookie:"",expected:401});
  await action("lab/profile","PUT",{profile,published:false});
  assert.deepEqual(await (await req("lab/public-profile",{cookie:""})).json(),{items:[]});
  await action("lab/display","PUT",{theme:"night",font:18,sort:"custom"});
  assert.equal((await snap()).profile[0].public,false);assert.equal((await snap()).display.theme,"night");
  await action(`lab/attachment/${proj}/${file}`,"PATCH",{cover:true,caption:"그림"});
  const visible=await publicRead();
  assert.deepEqual(Object.keys(visible).sort(),["keywords","milestones","records"]);
  assert.equal(visible.records.find(r=>r.id==="old-project").body,"이전 개요");
  assert.ok(visible.milestones.some(h=>h.note==="주요 이력: 기존 버전 보존"));
  assert.ok(!JSON.stringify(visible).includes("private@example.test"));
  const publicProject=await publicRead(`public-records/${proj}`);
  assert.deepEqual(publicProject.sections[3].blocks.map(b=>b.type),["heading","checklist"]);
  assert.ok(!JSON.stringify(publicProject).includes(file));
  await req("lab/records/old-project",{cookie:"",expected:401});
  await req("lab/records/old-project",{method:"PATCH",body:{title:"차단"},cookie:"",expected:401});
  await req("lab/records/old-project",{method:"DELETE",cookie:"",expected:401});
  await req("lab/section/old-project/1",{method:"PUT",body:{blocks:[]},cookie:"",expected:401});
  await action(`lab/attachment/${proj}/${file}`,"DELETE");assert.equal(objects.size,2);
  assert.equal((await (await req(`lab/records/${proj}`)).json()).sections[3].blocks.length,2);
  await action(`lab/records/${idea}`,"DELETE",undefined,409);
  await action(`lab/records/${proj}`,"DELETE");assert.equal((await snap()).records.find(r=>r.id===log).project,null);
  await action(`lab/records/${idea}`,"DELETE");assert.equal(objects.size,1);
  const make=(kind,title,rest={})=>action("lab/records","POST",{kind,title,status:"COMPLETED",...rest},201);
  const {id:research}=await make("research","연구 비공개 원본",{day:"2025-03-10",status:"IN PROGRESS",extra:{end:"2025-07-10",institution:"모래 연구원"}});
  const {id:experiment}=await make("experiment","반복 실험 1",{project:research});await make("experiment","반복 실험 2",{project:research});
  const {id:paper}=await make("paper","논문 정리",{extra:{variant:"논문 리뷰",author:"작성자"}});await make("paper","논문 초안",{extra:{variant:"논문 작성",englishTitle:"Paper"}});
  const {id:report}=await make("report","현장 보고서",{extra:{subtype:"현장실습 보고서",duties:"관찰"}});
  const {id:course}=await make("course","교양 기록",{extra:{assignments:[{title:"첫 과제"},{title:"두 번째 과제"}]}});
  for(const [kind,title] of [["study","전공 공부"],["activity","공공 활동"],["education","워크숍"],["award","수료 기록"],["volunteer","봉사 경험"]])await make(kind,title);
  await action("lab/records","POST",{kind:"activity",title:"날짜 오류",status:"PLANNED",day:"2025-02-28",extra:{end:"2025-02-27"}},400);
  await action("lab/records","POST",{kind:"experiment",title:"연결 오류",status:"PLANNED",project:report},400);
  await action(`lab/convert/${research}`,"POST",{},404);
  const {id:archiveFile}=await action("lab/upload","POST",upload(paper,new File(["%PDF-1.7\n"],"원문.pdf",{type:"application/pdf"})),201);
  await action(`lab/section/${paper}/10`,"PUT",{blocks:[{type:"file",text:"원문",file:archiveFile}],milestone:"논문 리뷰에서 원문 정리"});
  assert.equal((await action(`lab/records/${paper}`,"GET")).sections[0].section,10);
  await req(`lab/file/${archiveFile}`,{cookie:"",expected:401});
  await action(`lab/attachment/${paper}/${archiveFile}`,"DELETE");
  assert.deepEqual((await action(`lab/records/${paper}`,"GET")).sections[0].blocks,[]);
  await action("lab/readme/envi","PUT",{text:"검증용 LAB 소개"});
  await action(`lab/milestone/${experiment}`,"POST",{day:"2025-06-05",note:"결과 분석 완료"},201);
  const {id:privateDraft}=await action("lab/records","POST",{kind:"idea",title:"비공개 임시 메모",body:"공개하면 안 되는 임시 본문",extra:{draft:true}},201);
  await action(`lab/milestone/${privateDraft}`,"POST",{note:"임시 글의 변경"},201);
  await action(`lab/convert/${privateDraft}`,"POST",{},409);
  const draftView=await publicRead();assert.ok(!JSON.stringify(draftView).includes(privateDraft));
  await req(`lab/public-records/${privateDraft}`,{cookie:"",expected:404});
  const draftRecord=(await snap()).records.find(r=>r.id===privateDraft);
  await action(`lab/records/${privateDraft}`,"PATCH",{...draftRecord,extra:{}});assert.ok((await publicRead()).records.some(r=>r.id===privateDraft));
  const publishedDraft=(await snap()).records.find(r=>r.id===privateDraft);
  await action(`lab/records/${privateDraft}`,"PATCH",{...publishedDraft,extra:{draft:true}});
  await req(`lab/public-records/${privateDraft}`,{cookie:"",expected:404});
  let extension=await snap();const researchEntry=extension.records.find(r=>r.id===research);
  await action(`lab/records/${research}`,"PATCH",{...researchEntry,status:"COMPLETED"});
  extension=await snap();assert.equal(extension.records.find(r=>r.id===research).day,"2025-03-10");assert.equal(extension.records.find(r=>r.id===research).extra.end,"2025-07-10");assert.notEqual(researchEntry.created.slice(0,10),researchEntry.day);assert.equal(JSON.parse(extension.records.find(r=>r.id===course).extra.assignments).length,2);assert.equal(extension.readmes.envi,"검증용 LAB 소개");assert.ok(extension.milestones.some(h=>h.note==="상태 변경: IN PROGRESS → COMPLETED"));assert.ok(extension.milestones.some(h=>h.at.startsWith("2025-06-05")));
  await action("lab/profile","PUT",{profile:[{label:"공개 소개",value:"공개 승인한 요약",public:true,record:research}],published:true});
  assert.deepEqual(await (await req("lab/public-profile",{cookie:""})).json(),{items:[{label:"공개 소개",value:"공개 승인한 요약"}]});
  await action("lab/profile","PUT",{profile,published:false});
  await action(`lab/records/${research}`,"DELETE");assert.equal((await snap()).records.find(r=>r.id===experiment).project,null);
  const backup=await (await req("lab/export")).json();assert.equal(backup.version,2);assert.ok(!JSON.stringify(backup).includes(lock.digest));
  await action("account/pin","POST",{pin:"0521",current:initial,attempts:3,minutes:1,cooldown:5});
  const short=await action("account/unlock","POST",{pin:"0521"});assert.ok(short.until>Date.now()&&short.until-Date.now()<=60000);
  await action("account/pin","POST",{pin:"0521",current:initial,attempts:3,minutes:0,cooldown:5});
  await db.prepare("UPDATE lab_session SET unlocked=0").run();await action(`lab/records/${log}`,"DELETE",undefined,423);
  const previous=sid;await action("account/logout","POST");await req("lab/snapshot",{expected:401,cookie:previous});sid="";
  assert.equal((await (await req("account/session")).json()).recovery,false);
  await action("account/recover","POST",{email:who.email},409);assert.equal(mailCount,0);
  await action("account/reset","POST",{password:reset,token:"recovery-fixture"},409);
  sid=(await req("account/login",{method:"POST",body:{email:who.email,password:initial}})).headers.get("set-cookie").split(";")[0];
  await action("account/password","POST",{current:initial,password:reset});
  await req("lab/snapshot",{expected:401});
  await action("account/login","POST",{email:who.email,password:initial},401);
  sid=(await req("account/login",{method:"POST",body:{email:who.email,password:reset}})).headers.get("set-cookie").split(";")[0];
  assert.ok((await snap()).records.some(r=>r.id===log));
  assert.equal((await (await req("account/session")).json()).unlocked,0);
  console.log("PASS: additive legacy preservation, all record types, milestones, attachments, privacy, PIN duration and no-mail password change");

  if(process.env.LAB_BROWSER==="1"){
    const require=createRequire(import.meta.url);const {chromium}=require("/usr/local/lib/node_modules/playwright");
    const browser=await chromium.launch({args:["--no-sandbox"]});
    try{
      const context=await browser.newContext();const page=await context.newPage();page.setDefaultTimeout(8000);
      const useFixture=async page=>page.route("**/api/**",async route=>{
        const request=route.request(), url=new URL(request.url());
        const response=await mf.dispatchFetch(`http://localhost${url.pathname}${url.search}`,{method:request.method(),headers:await request.allHeaders(),body:request.postDataBuffer()??undefined});
        await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
      });
      await useFixture(page);
      const publicURL="**/api/lab/public-snapshot";
      const showEmpty=route=>route.fulfill({json:{records:[],keywords:{},milestones:[]}});
      await page.route(publicURL,showEmpty);
      await page.goto("http://localhost:5173/");
      await page.getByText("아직 표시할 기록이 없어요.",{exact:true}).waitFor();
      assert.deepEqual(await page.locator(".lab-stat b").allTextContents(),["0","0","0","0"]);
      assert.equal(await page.getByText("예시 데이터",{exact:true}).count(),0);
      await page.unroute(publicURL,showEmpty);
      const showError=route=>route.fulfill({status:500,json:{}});
      await page.route(publicURL,showError);
      await page.reload();await page.getByRole("heading",{name:"기록을 불러오지 못했어요"}).waitFor();
      assert.equal(await page.getByText("아직 표시할 기록이 없어요.",{exact:true}).count(),0);
      await page.unroute(publicURL,showError);
      await page.getByRole("button",{name:"다시 불러오기"}).click();
      await page.getByRole("heading",{name:"HAGONG's TINY LAB",exact:true}).waitFor();
      assert.ok(Number(await page.locator(".lab-stat b").first().textContent())>0);
      assert.equal(await page.getByText("비공개 임시 메모",{exact:true}).count(),0);
      assert.equal(await page.getByRole("button",{name:"새 개발 아이디어"}).count(),0);
      await page.goto(`http://localhost:5173/deve-lab/ideas/${privateDraft}`);
      await page.getByRole("heading",{name:"기록을 찾을 수 없어요"}).waitFor();
      await page.goto("http://localhost:5173/search");
      await page.getByRole("textbox",{name:"제목, 키워드 검색"}).fill("이전 개요");
      await page.getByRole("main").getByRole("button",{name:/이전 프로젝트/}).click();
      await page.getByText("이전 섹션",{exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"기록 수정"}).count(),0);
      assert.equal(await page.getByRole("heading",{name:"이미지 및 첨부"}).count(),0);
      await page.getByRole("button",{name:"전체 보기"}).click();
      await page.getByRole("heading",{name:"DEVE-LAB 타임라인"}).waitFor();
      await page.getByText("주요 이력: 기존 버전 보존",{exact:true}).waitFor();
      await page.goto("http://localhost:5173/");
      await page.getByRole("heading",{name:"HAGONG's TINY LAB",exact:true}).waitFor();
      assert.equal(await page.getByText(/작은 실험실에 오신|작게 시작해도|아이디어부터 다음 작업까지|미완성도|둘러보기/).count(),0);
      const logo=page.locator(".archive-header-logo");await logo.waitFor();assert.ok(await logo.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
      assert.equal(await page.locator(".lab-hero img").count(),0);
      assert.deepEqual(await page.locator(".lab-rail button").evaluateAll(items=>items.map(el=>el.title)),["TINY-LAB","DEVE-LAB","ENVI-LAB","ACTI-LAB","SEARCH","SETTING","PROFILE"]);
      await page.getByRole("button",{name:"관리자 로그인",exact:true}).click();
      const dialog=page.getByRole("dialog",{name:"관리자 로그인"});assert.equal(await dialog.getByRole("button",{name:"비밀번호를 잊었어요"}).count(),0);await dialog.getByLabel("이메일").fill(who.email);await dialog.getByLabel("비밀번호",{exact:true}).fill(reset);await dialog.getByRole("button",{name:"로그인",exact:true}).click();
      await page.getByRole("button",{name:"관리자 설정"}).waitFor();
      await page.setViewportSize({width:1241,height:881});
      await page.getByRole("button",{name:"관리자 설정"}).click();
      await page.getByRole("heading",{name:"작업실 설정"}).waitFor();
      const settingsCards=page.locator(".lab-settings-grid > section");
      const bottoms=()=>settingsCards.evaluateAll(cards=>cards.map(card=>card.getBoundingClientRect().bottom));
      const [a,b,c,d]=await bottoms();assert.equal(a,b);assert.equal(c,d);
      assert.equal(await page.locator(".lab-edit-security").getByRole("button",{name:"로그아웃"}).count(),1);
      assert.equal(await page.getByLabel("편집 인증 만료 (분)").inputValue(),"0");
      const displaySaved=page.waitForResponse(r=>r.url().endsWith("/api/lab/display")&&r.request().method()==="PUT");
      await page.getByRole("button",{name:"화면 설정 저장"}).click();assert.ok((await displaySaved).ok());
      await page.getByRole("button",{name:"화면 설정 저장"}).and(page.locator(":enabled")).waitFor();
      assert.equal(await page.getByText("화면 설정을 저장했어요.",{exact:true}).count(),0);
      if(process.env.LAB_SHOTS){await page.screenshot({path:`${process.env.LAB_SHOTS}/settings-desktop.png`});await page.setViewportSize({width:390,height:844});await page.screenshot({path:`${process.env.LAB_SHOTS}/settings-mobile.png`});await page.setViewportSize({width:1241,height:881});}
      await page.getByRole("navigation",{name:"작업실 메뉴"}).getByRole("button",{name:"홈",exact:true}).click();
      await page.getByRole("button",{name:"새 개발 아이디어",exact:true}).click();await page.getByLabel("제목 *").fill("브라우저 저장 확인");await page.getByLabel("간단한 메모").fill("새로고침 뒤에도 남는 기록");await page.getByRole("button",{name:"기록 저장"}).click();
      await page.getByRole("heading",{name:"브라우저 저장 확인",exact:true}).waitFor();await page.reload();await page.getByRole("heading",{name:"브라우저 저장 확인",exact:true}).waitFor();
      await page.getByRole("button",{name:"기록 수정"}).click();const pin=page.getByRole("dialog",{name:"편집 잠금 해제"});await pin.getByLabel("4자리 편집 코드").fill("0521");await pin.getByRole("button",{name:"잠금 해제"}).click();
      await page.clock.install();await page.clock.fastForward(90*60*1000);
      await page.getByLabel("제목 *").fill("브라우저 수정 확인");await page.getByRole("button",{name:"기록 저장"}).click();await page.getByRole("heading",{name:"브라우저 수정 확인",exact:true}).waitFor();
      await page.getByRole("button",{name:"프로젝트로 전환"}).click();await page.getByRole("heading",{name:"프로젝트 노트"}).waitFor();await page.getByRole("button",{name:"변경 이력 보기"}).click();await page.locator(".lab-history").getByText("아이디어를 프로젝트로 전환",{exact:true}).waitFor();
      await page.getByLabel("첨부 파일 선택").setInputFiles({name:"브라우저.png",mimeType:"image/png",buffer:png});
      await page.getByRole("button",{name:"브라우저.png 확대"}).click();await page.getByRole("dialog",{name:"브라우저.png"}).getByRole("link",{name:"원본 내려받기"}).waitFor();await page.getByRole("dialog",{name:"브라우저.png"}).getByRole("button",{name:"닫기"}).click();
      await page.getByRole("button",{name:"브라우저.png 삭제"}).click();await page.getByRole("dialog",{name:"첨부 삭제"}).getByRole("button",{name:"첨부 삭제"}).click();await page.getByText("아직 첨부가 없어요.",{exact:false}).waitFor();
      await page.goto("http://localhost:5173/projects/old-project");await page.waitForURL("**/deve-lab/projects/old-project");await page.getByRole("heading",{name:"이전 프로젝트",exact:true}).waitFor();
      await page.goto("http://localhost:5173/");await page.getByRole("button",{name:"새 대외활동",exact:true}).click();await page.getByLabel("활동명 *").fill("브라우저 활동 확인");await page.getByLabel("주관 기관").fill("해변 기관");await page.getByLabel("실제 시작일").fill("2024-10-05");await page.getByLabel("실제 종료일").fill("2024-10-08");await page.getByRole("button",{name:"임시 저장",exact:true}).click();
      await page.getByRole("heading",{name:"브라우저 활동 확인",exact:true}).waitFor();await page.getByText("임시 저장",{exact:true}).first().waitFor();await page.getByRole("button",{name:"기록 수정",exact:true}).click();await page.getByRole("heading",{name:"대외활동 수정",exact:true}).waitFor();await page.getByLabel("상태",{exact:true}).selectOption("COMPLETED");await page.getByRole("button",{name:"기록 저장",exact:true}).click();
      await page.getByRole("heading",{name:"브라우저 활동 확인",exact:true}).waitFor();await page.getByRole("button",{name:"주요 이력 추가",exact:true}).click();await page.getByLabel("주요 변경 내용").fill("브라우저 주요 변경");await page.getByRole("button",{name:"이력 저장",exact:true}).click();await page.getByText("주요 이력: 브라우저 주요 변경",{exact:true}).waitFor();
      await page.getByRole("button",{name:"통합 검색",exact:true}).click();await page.getByLabel("기관명",{exact:true}).fill("해변 기관");await page.getByLabel("활동 연도",{exact:true}).selectOption("2024");await page.getByRole("main").getByRole("button",{name:/브라우저 활동 확인/}).click();await page.getByRole("heading",{name:"브라우저 활동 확인",exact:true}).waitFor();
      await page.goto("http://localhost:5173/envi-lab");assert.equal(await page.locator(".lab-hero img").count(),0);await page.getByRole("button",{name:"키워드 편집"}).click();await page.getByRole("textbox",{name:"LAB 키워드 (쉼표로 구분)"}).fill("수질 분석, 물순환, 수질 분석");await page.getByRole("button",{name:"키워드 저장"}).click();await page.getByText("수질 분석",{exact:true}).waitFor();await page.reload();await page.getByText("수질 분석",{exact:true}).waitFor();assert.equal(await page.getByText("검증용 LAB 소개",{exact:true}).count(),0);await page.goto("http://localhost:5173/");await page.locator('.archive-room[data-room="envi"]').getByText("수질 분석",{exact:true}).waitFor();
      await page.goto("http://localhost:5173/envi-lab/research/new");await page.getByLabel("연구 제목 *").fill("브라우저 연구 확인");await page.getByLabel("소속 기관",{exact:true}).fill("해변 기관");await page.getByRole("button",{name:"기록 저장",exact:true}).click();await page.getByRole("heading",{name:"브라우저 연구 확인",exact:true}).waitFor();
      await page.goto("http://localhost:5173/envi-lab/experiments/new");await page.getByLabel("실험명 *").fill("브라우저 반복 실험");await page.locator('select[name="project"]').selectOption({label:"브라우저 연구 확인"});await page.getByRole("button",{name:"기록 저장",exact:true}).click();await page.getByRole("heading",{name:"브라우저 반복 실험",exact:true}).waitFor();
      await page.getByLabel("첨부 파일 선택").setInputFiles([{name:"측정.png",mimeType:"image/png",buffer:png},{name:"결과.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.7\n")}]);await page.getByRole("button",{name:"측정.png 확대"}).waitFor();await page.getByRole("link",{name:"결과.pdf",exact:true}).waitFor();
      await page.locator("details").filter({hasText:"실험 결과"}).first().locator("summary").click();await page.locator("details").filter({hasText:"실험 결과"}).first().getByRole("button",{name:"항목 편집"}).click();
      const section=page.getByRole("dialog",{name:"실험 결과 편집"});await section.getByLabel("추가할 블록 종류").selectOption("image");await section.getByRole("button",{name:"블록 추가"}).click();await section.locator("select").first().selectOption({label:"측정.png"});await section.getByRole("button",{name:"항목 저장"}).click();await section.waitFor({state:"hidden"});await page.reload();
      await page.getByRole("heading",{name:"브라우저 반복 실험",exact:true}).waitFor();await page.locator("details").filter({hasText:"실험 결과"}).first().getByRole("button",{name:"측정.png 확대"}).waitFor();
      await page.getByRole("button",{name:/관련 연구 주제: 브라우저 연구 확인/}).click();await page.getByRole("heading",{name:"연결된 실험 기록"}).waitFor();
      await page.getByRole("navigation",{name:"작업실 메뉴"}).getByRole("button",{name:"프로필"}).click();
      const editProfile=page.getByRole("button",{name:"프로필 편집"});await editProfile.waitFor();
      assert.equal((await editProfile.boundingBox()).height,(await page.getByRole("link",{name:"외부에 보이는 프로필"}).boundingBox()).height);
      await editProfile.click();await page.getByLabel("공개 프로필 켜기").check();
      const visibility=page.locator(".lab-profile-visibility").first();
      const range=await visibility.getByRole("combobox").boundingBox(), remove=await visibility.getByRole("button",{name:"항목 제거"}).boundingBox();
      assert.equal(range.height,remove.height);assert.equal(range.y,remove.y);
      if(process.env.LAB_SHOTS){await visibility.scrollIntoViewIfNeeded();await page.screenshot({path:`${process.env.LAB_SHOTS}/profile-desktop.png`});}
      await page.getByLabel("공개 범위 — 주전공").selectOption("public");await page.getByLabel("공개 범위 — 닉네임").selectOption("private");await page.getByRole("button",{name:"프로필 저장"}).click();await page.getByText("공개 프로필을 켰어요",{exact:false}).waitFor();
      await page.goto("http://localhost:5173/about");await page.getByText("환경공학",{exact:true}).waitFor();assert.equal(await page.getByText("하공 테스트",{exact:true}).count(),0);assert.equal(await page.getByText("private@example.test",{exact:true}).count(),0);
      await page.goto("http://localhost:5173/settings");
      await page.getByRole("button",{name:"로그아웃"}).click();await page.getByRole("banner").getByRole("button",{name:"관리자 로그인",exact:true}).waitFor();await page.waitForURL("http://localhost:5173/");
      await page.getByRole("main").getByRole("button",{name:/브라우저 반복 실험/}).first().waitFor();
      await page.getByRole("banner").getByRole("button",{name:"관리자 로그인",exact:true}).click();
      await dialog.getByLabel("이메일").fill(who.email);await dialog.getByLabel("비밀번호",{exact:true}).fill(reset);await dialog.getByRole("button",{name:"로그인",exact:true}).click();
      await page.getByRole("button",{name:"관리자 설정"}).waitFor();
      const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      await useFixture(mobile);
      await mobile.goto("http://localhost:5173/");await mobile.getByRole("button",{name:"탐색기 열기"}).click();await mobile.getByRole("navigation",{name:"파일과 폴더"}).getByRole("button",{name:"MY IDEAS",exact:true}).click();
      await mobile.getByRole("heading",{name:"아이디어 보관함"}).waitFor();await mobile.getByRole("textbox",{name:"키워드 검색"}).fill("기존 메모");
      await mobile.getByRole("main").getByRole("button",{name:/기존 메모/}).click();await mobile.getByRole("heading",{name:"기존 메모"}).waitFor();
      assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await mobile.getByRole("button",{name:"탐색기 열기"}).click();await mobile.getByRole("button",{name:"envi-lab 펼치기",exact:true}).click();await mobile.getByRole("button",{name:"RESEARCH 펼치기",exact:true}).click();await mobile.getByRole("button",{name:"브라우저 연구 확인.md",exact:true}).click();await mobile.getByRole("heading",{name:"브라우저 연구 확인",exact:true}).waitFor();
      console.log("PASS: browser login, legacy URLs, readme save, draft to completed, timeline, search, conversion, gallery and logout");
      console.log("PASS: mobile explorer, search, navigation and viewport fit");
    }finally{await browser.close();}
  }
}finally{await mf.dispose();}
