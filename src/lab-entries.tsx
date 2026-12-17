import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, BookOpen, ChevronRight, FileText, Folder, Image, Paperclip, Plus, Search, Star, Trash2 } from "lucide-react";
import { archiveStages, folderOf, isArchive, templateFields, templateSections, templates, variants, type Section } from "./lab-catalog";
import { ideaFields, logFields, sections, stages, kinds, blockTypes, hrefOf, type Attachment, type Block, type Details, type Entry, type Kind, type Snapshot } from "./lab-model";
import { type Protect } from "./lab-account";
import { Badge, Field, Modal, PageHead, dateText, fileUrl, lab, timeText, today, useDraftWarning, values } from "./lab-ui";

export function EntryList({kind,state,onOpen,onNew,protect,reload,canWrite}:{kind:Kind;state:Snapshot;onOpen:(row:Entry)=>void;onNew?:(kind:Kind)=>void;protect:Protect;reload:()=>Promise<void>;canWrite:boolean}) {
  const [search,setSearch]=useState(""), [category,setCategory]=useState(""), [tag,setTag]=useState(""), [project,setProject]=useState(""), [order,setOrder]=useState("new"),[drag,setDrag]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const all=state.records.filter(r=>r.kind===kind), tags=[...new Set(all.flatMap(r=>r.tags.split(", ").filter(Boolean)))];
  const categories=[...new Set(all.map(r=>r.category).filter(Boolean))];
  const options=state.records.filter(r=>r.kind==="project");
  const custom=kind==="project"&&state.display.sort==="custom", allowMove=custom && canWrite && !search && !category && !tag;
  const rows=all.filter(r=>(!search||[r.title,r.body,r.category,r.tags,...Object.values(r.extra)].some(x=>x.toLowerCase().includes(search.trim().toLowerCase()))) && (!category||category===(kind==="project"?r.status:r.category)) && (!tag||r.tags.split(", ").includes(tag)) && (!project||r.project===project)).sort((a,b)=>kind==="project" ? (custom ? a.position-b.position||a.seq-b.seq : a.seq-b.seq) : kind==="log" ? (a.day.localeCompare(b.day)||a.seq-b.seq)*(order==="new"?-1:1) : b.seq-a.seq);
  const move=(id:string,before:string|null)=>void protect(async()=>{setBusy(true);setError("");try{await lab("lab/order","PUT",{id,before});await reload();}catch(e){setError((e as Error).message);}finally{setBusy(false);}});
  return <><PageHead name={`${kind==="idea"?"ideas":kind==="log"?"dev-log":"projects"}/`} title={kind==="idea"?"아이디어 보관함":kinds[kind]}>{onNew&&<button className="lab-btn primary" onClick={()=>onNew(kind)}><Plus size={16}/> {kinds[kind]} 작성</button>}</PageHead>
    <div className="lab-filters"><label className="lab-search"><Search size={16}/><input aria-label="키워드 검색" placeholder="제목, 내용, 태그 검색" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      {kind!=="log"&&<select aria-label={kind==="project"?"상태":"카테고리"} value={category} onChange={e=>setCategory(e.target.value)}><option value="">{kind==="project"?"모든 상태":"모든 카테고리"}</option>{(kind==="project"?Object.entries(stages):categories.map(x=>[x,x])).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>}
      {kind==="log"&&<select aria-label="관련 프로젝트" value={project} onChange={e=>setProject(e.target.value)}><option value="">모든 프로젝트</option>{options.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select>}
      <select aria-label="태그" value={tag} onChange={e=>setTag(e.target.value)}><option value="">모든 태그</option>{tags.map(t=><option key={t}>{t}</option>)}</select>
      {kind==="log"&&<select aria-label="일지 정렬" value={order} onChange={e=>setOrder(e.target.value)}><option value="new">최신순</option><option value="old">오래된 순</option></select>}
      {kind==="project"&&canWrite&&<select aria-label="프로젝트 순서" value={state.display.sort} onChange={async e=>{try{await lab("lab/display","PUT",{...state.display,sort:e.target.value});await reload();}catch(err){setError((err as Error).message);}}}><option value="created">최초 등록순</option><option value="custom">사용자 지정 순서</option></select>}
    </div>
    {allowMove&&<p className="lab-muted">카드를 끌어 대상 앞에 놓거나 위·아래 버튼으로 순서를 바꿀 수 있어요.</p>}{error&&<p role="alert" className="lab-error">{error}</p>}
    {rows.length===0?<p className="lab-empty">{all.length?"조건에 맞는 기록이 없어요.":"아직 작성한 기록이 없어요."}</p>:<div className={`lab-entries ${kind==="project"&&state.display.mode==="cards"?"cards":""}`}>{rows.map((r,i)=>{const cover=state.files.find(f=>f.record===r.id&&f.cover);return <article key={r.id} className={`lab-entry ${drag===r.id?"dragging":""}`} draggable={allowMove&&!busy} onDragStart={e=>{setDrag(r.id);e.dataTransfer.setData("text/plain",r.id);}} onDragEnd={()=>setDrag("")} onDragOver={e=>{if(allowMove)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(allowMove&&drag&&drag!==r.id)move(drag,r.id);setDrag("");}}>
      <button className="lab-entry-main" onClick={()=>onOpen(r)}>{cover&&<img className="lab-cover" src={fileUrl(cover.id)} alt={cover.caption||`${r.title} 대표 이미지`} loading="lazy"/>}<span className="lab-entry-heading"><strong>{r.title}</strong><Badge row={r}/></span><span className="lab-entry-summary">{r.body||"아직 설명이 없어요."}</span><span className="lab-entry-meta">{r.category && `${r.category}  /  `}{r.kind==="log" ? r.day : `등록 ${dateText(r.created)}  ·  수정 ${dateText(r.updated)}`}</span></button>
      {allowMove&&<div className="lab-actions reorder"><button className="lab-icon" aria-label={`${r.title} 위로`} disabled={!i||busy} onClick={()=>move(r.id,rows[i-1].id)}><ArrowUp size={16}/></button><button className="lab-icon" aria-label={`${r.title} 아래로`} disabled={i===rows.length-1||busy} onClick={()=>move(r.id,rows[i+2]?.id??null)}><ArrowDown size={16}/></button></div>}
    </article>;})}</div>}
  </>;
}

type Assignment={title:string;period:string;body:string;method:string;result:string};
const assignmentLabels={title:"과제명",period:"수행 기간",body:"과제 내용",method:"수행 방법",result:"결과물"};
const emptyAssignment:Assignment={title:"",period:"",body:"",method:"",result:""};
const assignmentsOf=(row?:Entry):Assignment[]=>row?.extra.assignments?JSON.parse(row.extra.assignments) as Assignment[]:[];
export function EntryEditor({kind,row,state,onCancel,onSaved,protect}:{kind:Kind;row?:Entry;state:Snapshot;onCancel:()=>void;onSaved:(id:string)=>Promise<void>;protect:Protect}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[body,setBody]=useState(row?.body??""),[dirty,setDirty]=useState(false);
  const options=variants(kind),[variant,setVariant]=useState(row?.extra.variant||options[0]||""),[subtype,setSubtype]=useState(row?.extra.subtype||""),[assignments,setAssignments]=useState(()=>assignmentsOf(row));
  useDraftWarning(dirty);
  const area=useRef<HTMLTextAreaElement>(null), insert=useRef<HTMLSelectElement>(null);
  const fields=kind==="idea"?ideaFields:kind==="log"?logFields:{};
  const template:typeof templates[keyof typeof templates]|null=isArchive(kind)?templates[kind]:null;
  const metadata=isArchive(kind)?templateFields(kind,variant,subtype):[];
  const available=state.files.filter(f=>f.record===row?.id);
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const v=values(e),draft=(e.nativeEvent as SubmitEvent).submitter?.id==="save-record-draft";
    if(v.end&&(!v.day||String(v.end)<String(v.day))){setError("종료일은 시작일과 같거나 이후여야 해요.");return;}
    const extra={...Object.fromEntries([...Object.keys(fields),...metadata.map(([key])=>key)].map(key=>[key,v[key]])),draft,end:v.end,...(template?{variant,links:v.links}:{}),...(kind==="course"?{assignments}:{})};
    const payload={...v,kind,updated:row?.updated,extra};
    const save=async()=>{setError("");setBusy(true);try{const res=await lab<{id?:string}>(`lab/records${row?`/${row.id}`:""}`,row?"PATCH":"POST",payload);await onSaved(row?.id??res.id!);}catch(err){setError((err as Error).message);}finally{setBusy(false);}};
    if(row)void protect(save);else void save();
  }
  return <><PageHead name={`${folderOf(kind).folder}/`} title={`${kinds[kind]} ${row?"수정":"작성"}`}/><form className="lab-form lab-card" autoComplete="off" onChange={()=>setDirty(true)} onSubmit={submit}>
    {options.length>0&&<Field label="작성 유형"><select value={variant} disabled={!!row} onChange={e=>setVariant(e.target.value)}>{options.map(x=><option key={x}>{x}</option>)}</select></Field>}
    <Field label={`${template?.title??"제목"} *`}><input name="title" required maxLength={120} defaultValue={row?.title} placeholder="기록에 이름을 붙여 주세요…"/></Field>
    <Field label={kind==="log"?"작업 내용":kind==="project"?"간단한 소개":kind==="research"?"연구 개요":kind==="experiment"?"실험 목적":"간단한 메모"}><textarea name="body" ref={area} maxLength={18000} rows={5} value={body} onChange={e=>setBody(e.target.value)}/></Field>
    {available.length>0&&<div className="lab-actions"><select aria-label="본문에 넣을 첨부" ref={insert}>{available.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select><button type="button" className="lab-btn" onClick={()=>{const i=area.current?.selectionStart??body.length;setBody(body.slice(0,i)+`\n[[file:${insert.current?.value}]]\n`+body.slice(i));setDirty(true);area.current?.focus();}}>본문에 첨부 삽입</button></div>}
    <div className="lab-formgrid">{kind!=="log"&&(!template||"category" in template)&&<Field label={template&&"category" in template?String(template.category):"카테고리"}><input name="category" maxLength={60} defaultValue={row?.category}/></Field>}<Field label="태그 (쉼표로 구분)"><input name="tags" maxLength={600} defaultValue={row?.tags}/></Field>
      {kind==="project"&&<Field label="상태"><select name="status" defaultValue={row?.status||"PLANNING"}>{Object.entries(stages).map(([key,label])=><option key={key} value={key}>{key} — {label}</option>)}</select></Field>}
      {kind==="log"&&<><Field label="작성 날짜 *"><input name="day" type="date" defaultValue={row?.day||today()} required/></Field><Field label="연결 프로젝트"><select name="project" defaultValue={row?.project??""}><option value="">연결 안 함</option>{state.records.filter(r=>r.kind==="project").map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></Field></>}
      {!template&&kind!=="log"&&<><Field label="실제 시작일"><input name="day" type="date" defaultValue={row?.day}/></Field><Field label="실제 종료일"><input name="end" type="date" defaultValue={row?.extra.end}/></Field></>}
      {template&&<><Field label="상태"><select name="status" aria-label="상태" defaultValue={row?.status||template.states[0]}>{template.states.map(key=><option key={key} value={key}>{key} — {archiveStages[key]}</option>)}</select></Field>
        <Field label={kind==="award"?(variant==="수상"?"수상 날짜":"취득일"):kind==="experiment"?"실험 날짜":"실제 시작일"}><input name="day" type="date" defaultValue={row?.day}/></Field>
        {kind!=="award"&&<Field label="실제 종료일"><input name="end" type="date" defaultValue={row?.extra.end}/></Field>}
        {metadata.map(([key,label,choices])=><Field key={key} label={label}>{choices?<select name={key} defaultValue={row?.extra[key]||""} onChange={key==="subtype"?e=>setSubtype(e.target.value):undefined}><option value="">선택 안 함</option>{choices.map(x=><option key={x}>{x}</option>)}</select>:<input name={key} type={key==="submitted"||key==="validity"?"date":"text"} maxLength={400} defaultValue={row?.extra[key]}/>}</Field>)}
        {kind==="experiment"&&<Field label="관련 연구 주제"><select name="project" defaultValue={row?.project??""}><option value="">연결 안 함</option>{state.records.filter(r=>r.kind==="research").map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></Field>}
      </>}
    </div>
    {Object.entries(fields).map(([key,label])=><Field key={key} label={String(label)}><textarea name={key} rows={2} maxLength={5000} defaultValue={row?.extra[key]}/></Field>)}
    {template&&<Field label="외부 링크 (줄마다 하나)"><textarea name="links" rows={2} maxLength={5000} defaultValue={row?.extra.links}/></Field>}
    {kind==="course"&&<section className="lab-form"><h2>과제 및 프로젝트</h2>{assignments.map((a,i)=><div className="lab-card lab-form" key={i}>{(Object.keys(assignmentLabels) as (keyof Assignment)[]).map(key=><Field key={key} label={`${i+1}. ${assignmentLabels[key]}`}><textarea rows={key==="title"||key==="period"?1:2} required={key==="title"} maxLength={key==="title"||key==="period"?120:2000} value={a[key]} onChange={e=>setAssignments(prev=>prev.map((v,j)=>j===i?{...v,[key]:e.target.value}:v))}/></Field>)}<button type="button" className="lab-btn" onClick={()=>{setDirty(true);setAssignments(prev=>prev.filter((_,j)=>i!==j));}}>이 과제 제거</button></div>)}<button type="button" className="lab-btn" disabled={assignments.length>=20} onClick={()=>{setDirty(true);setAssignments(prev=>[...prev,{...emptyAssignment}]);}}>과제 추가</button></section>}
    <p className="lab-muted">정식으로 저장하면 누구나 본문과 상세 항목을 읽을 수 있어요. 임시 저장 기록과 첨부는 관리자만 볼 수 있어요.</p>
    {!row&&<p className="lab-muted">첨부와 상세 항목은 기록을 저장한 다음 작성할 수 있어요.</p>}{error&&<p role="alert" className="lab-error">{error}</p>}
    <div className="lab-actions"><button className="lab-btn primary" disabled={busy}>{busy?"저장 중…":"기록 저장"}</button><button className="lab-btn" id="save-record-draft" disabled={busy}>임시 저장</button><button type="button" className="lab-btn" onClick={onCancel}>취소</button></div>
  </form></>;
}

function PreviewFile({file,zoom,caption}:{file:Attachment;zoom:(f:Attachment)=>void;caption?:string}) {
  if(!file.mime.startsWith("image/"))return <a className="lab-link" href={`${fileUrl(file.id)}?download=1`} download><Paperclip size={15}/> {caption||file.name}</a>;
  return <figure className="lab-figure"><button type="button" aria-label={`${file.name} 확대`} onClick={()=>zoom(file)}><img src={fileUrl(file.id)} alt={caption||file.caption||file.name} loading="lazy"/></button>{(caption||file.caption)&&<figcaption>{caption||file.caption}</figcaption>}</figure>;
}
function Body({text,files,zoom}:{text:string;files:Attachment[];zoom:(f:Attachment)=>void}) {
  return <div className="lab-prose">{text.split(/(\[\[file:[a-f0-9-]{36}\]\])/).map((part,i)=>{const entry=part.startsWith("[[file:")&&part.endsWith("]]")?files.find(f=>f.id===part.slice(7,-2)):null;return entry?<PreviewFile key={i} file={entry} zoom={zoom}/>:part.startsWith("[[file:")&&part.endsWith("]]")?<span key={i} className="lab-muted">[삭제된 첨부]</span>:<span key={i}>{part}</span>;})}</div>;
}
function BlockView({b,files,zoom}:{b:Block;files:Attachment[];zoom:(f:Attachment)=>void}) {
  if(b.type==="heading")return <h3>{b.text}</h3>;
  if(b.type==="subheading")return <h4>{b.text}</h4>;
  if(b.type==="list"||b.type==="checklist")return <ul className="lab-block-list">{b.text.split("\n").filter(Boolean).map((x,i)=><li key={i}>{b.type==="checklist"?<><input type="checkbox" checked={/^\[x\]/i.test(x)} disabled aria-label={x.replace(/^\[[ x]\]\s*/i,"")}/> {x.replace(/^\[[ x]\]\s*/i,"")}</>:x}</li>)}</ul>;
  if(b.type==="link")return <a className="lab-link" href={hrefOf(b.text)} target="_blank" rel="noreferrer">{b.label||b.text}<ArrowUpRight size={14}/></a>;
  if(b.type==="file"||b.type==="image"){const f=files.find(x=>x.id===b.file);return f?<PreviewFile file={f} zoom={zoom} caption={b.text}/>:null;}
  return <Body text={b.text} files={files} zoom={zoom}/>;
}

function SectionEditor({index,section,initial,files,id,onClose,onSaved,protect}:{index:number;section:Section;initial:Block[];files:Attachment[];id:string;onClose:()=>void;onSaved:()=>Promise<void>;protect:Protect}) {
  const [blocks,setBlocks]=useState(initial),[type,setType]=useState<Block["type"]>("text"),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  useDraftWarning(blocks!==initial);
  const update=(i:number,p:Partial<Block>)=>setBlocks(blocks.map((x,j)=>i===j?{...x,...p}:x));
  const swap=(i:number,j:number)=>{const next=[...blocks];[next[i],next[j]]=[next[j],next[i]];setBlocks(next);};
  return <Modal title={`${section[0]} 편집`} onClose={onClose}><form className="lab-form" onSubmit={e=>{e.preventDefault();const {milestone}=values(e);void protect(async()=>{setError("");setBusy(true);try{await lab(`lab/section/${id}/${index}`,"PUT",{blocks,milestone});await onSaved();onClose();}catch(err){setError((err as Error).message);}finally{setBusy(false);}});}}>
    <p className="lab-muted">{section[2]}</p>
    {blocks.map((b,i)=><div className="lab-card lab-form" key={i}><div className="lab-actions"><b>{blockTypes[b.type]}</b><button type="button" className="lab-icon" aria-label="블록 위로 이동" disabled={!i} onClick={()=>swap(i,i-1)}><ArrowUp size={15}/></button><button type="button" className="lab-icon" aria-label="블록 아래로 이동" disabled={i===blocks.length-1} onClick={()=>swap(i,i+1)}><ArrowDown size={15}/></button><button type="button" className="lab-icon" aria-label="블록 제거" onClick={()=>setBlocks(blocks.filter((_,j)=>i!==j))}><Trash2 size={15}/></button></div>
      {b.type==="link"?<><Field label="링크 주소"><input type="url" required value={b.text} onChange={e=>update(i,{text:e.target.value})}/></Field><Field label="링크 이름"><input value={b.label||""} onChange={e=>update(i,{label:e.target.value})}/></Field></>:b.type==="image"||b.type==="file"?<><Field label="올려둔 첨부 선택"><select value={b.file||""} required onChange={e=>update(i,{file:e.target.value})}><option value="">파일 선택</option>{files.filter(f=>b.type!=="image"||f.mime.startsWith("image/")).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></Field><Field label="캡션 또는 표시 이름"><input value={b.text} onChange={e=>update(i,{text:e.target.value})}/></Field></>:<Field label={b.type==="checklist"?"줄마다 한 항목 ([x] 완료, [ ] 미완료)":b.type==="list"?"줄마다 한 항목":"내용"}><textarea rows={3} maxLength={12000} value={b.text} onChange={e=>update(i,{text:e.target.value})}/></Field>}
    </div>)}
    <Field label="타임라인에 남길 주요 변경 (선택)"><input name="milestone" maxLength={240}/></Field>{error&&<p className="lab-error" role="alert">{error}</p>}
    <div className="lab-actions"><select aria-label="추가할 블록 종류" value={type} onChange={e=>setType(e.target.value as Block["type"])}>{Object.entries(blockTypes).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><button type="button" className="lab-btn" disabled={blocks.length>=40} onClick={()=>setBlocks([...blocks,{type,text:""}])}><Plus size={16}/> 블록 추가</button><button className="lab-btn primary" disabled={busy}>항목 저장</button></div>
  </form></Modal>;
}

function Attachments({row,files,zoom,protect,storage,reload,canWrite}:{row:Entry;files:Attachment[];zoom:(f:Attachment)=>void;protect:Protect;storage:boolean;reload:()=>Promise<void>;canWrite:boolean}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[ask,setAsk]=useState<Attachment|null>(null);
  const work=(f:()=>Promise<void>)=>void protect(async()=>{setBusy(true);setError("");try{await f();}catch(err){setError((err as Error).message);}finally{setBusy(false);}});
  const patch=(f:Attachment,b:object)=>work(async()=>{await lab(`lab/attachment/${row.id}/${f.id}`,"PATCH",b);await reload();});
  return <section className="lab-card lab-attachments"><div className="lab-split"><h2><Image size={18}/> 이미지 및 첨부</h2>{canWrite&&storage&&<label className="lab-btn lab-upload"><Paperclip size={15}/> 파일 올리기<input aria-label="첨부 파일 선택" type="file" multiple disabled={busy} accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.docx,.xlsx,.pptx,.txt,.md,.csv,.json" onChange={e=>{const selected=Array.from(e.target.files??[]);e.target.value="";if(!selected.length)return;work(async()=>{const errors:string[]=[];for(const f of selected){const b=new FormData();b.set("record",row.id);b.set("file",f);try{await lab("lab/upload","POST",b);}catch(err){errors.push(`${f.name}: ${(err as Error).message}`);}}await reload();if(errors.length)throw new Error(errors.join("\n"));});}}/></label>}</div>
    {canWrite&&!storage&&<p className="lab-muted">비공개 파일 보관함 연결 후 첨부를 올릴 수 있어요.</p>}{busy&&<p role="status">첨부 작업 중…</p>}{error&&<p className="lab-error lab-prose" role="alert">{error}</p>}
    {files.length?<div className="lab-gallery">{files.map((f,i)=><div className="lab-asset" key={f.id}><PreviewFile file={f} zoom={zoom}/><small>{f.name} · {Math.max(1,Math.round(f.size/1024))} KB</small>
      {canWrite&&<><form className="lab-actions" key={f.caption} onSubmit={e=>{e.preventDefault();patch(f,{caption:values(e).caption});}}><input aria-label={`${f.name} 캡션`} name="caption" maxLength={280} defaultValue={f.caption} placeholder="캡션"/><button className="lab-btn" disabled={busy}>캡션 저장</button></form><div className="lab-actions"><button className="lab-icon" aria-label={`${f.name} 앞으로`} disabled={!i||busy} onClick={()=>patch(f,{move:"up"})}><ArrowUp size={15}/></button><button className="lab-icon" aria-label={`${f.name} 뒤로`} disabled={i===files.length-1||busy} onClick={()=>patch(f,{move:"down"})}><ArrowDown size={15}/></button>{f.mime.startsWith("image/")&&<button className="lab-btn" aria-pressed={!!f.cover} disabled={busy} onClick={()=>patch(f,{cover:!f.cover})}><Star size={15}/> {f.cover?"대표 이미지 해제":"대표 이미지로"}</button>}<button className="lab-icon danger" aria-label={`${f.name} 삭제`} onClick={()=>setAsk(f)}><Trash2 size={15}/></button></div></>}
    </div>)}</div>:<p className="lab-muted">아직 첨부가 없어요.{canWrite&&storage?" 파일당 최대 10MB까지 올릴 수 있어요.":""}</p>}
    {ask&&<Modal title="첨부 삭제" onClose={()=>setAsk(null)}><p>‘{ask.name}’을 이 기록에서 제거할까요? 다른 기록에 함께 쓰이는 파일은 보존해요.</p><div className="lab-actions"><button className="lab-btn danger" onClick={()=>{const f=ask;setAsk(null);work(async()=>{const r=await lab(`lab/attachment/${row.id}/${f.id}`,"DELETE");await reload();if(r.cleanup===false)throw new Error("첨부를 제거했어요. 원본 파일 정리는 설정에서 다시 시도할 수 있어요.");});}}>첨부 삭제</button><button className="lab-btn" onClick={()=>setAsk(null)}>취소</button></div></Modal>}
  </section>;
}

export function EntryDetail({row,state,canWrite,storage,onOpen,onEdit,onDeleted,onConverted,protect,reload}:{row:Entry;state:Snapshot;canWrite:boolean;storage:boolean;onOpen:(r:Entry)=>void;onEdit:()=>void;onDeleted:()=>Promise<void>;onConverted:(id:string)=>Promise<void>;protect:Protect;reload:()=>Promise<void>}) {
  const [details,setDetails]=useState<Details|null>(null),[editor,setEditor]=useState(0),[zoom,setZoom]=useState<Attachment|null>(null),[ask,setAsk]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false),[showHistory,setShowHistory]=useState(false),[milestone,setMilestone]=useState(false);
  const archive=isArchive(row.kind), layout:readonly Section[]=isArchive(row.kind)?templateSections(row.kind,row.extra.variant??"",row.extra.subtype??""):row.kind==="project"?sections:[];
  const meta=isArchive(row.kind)?Object.fromEntries(templateFields(row.kind,row.extra.variant??"",row.extra.subtype??"").map(([k,label])=>[k,label])):row.kind==="idea"?ideaFields:logFields;
  const detailPath=`lab/${canWrite?"records":"public-records"}/${row.id}`;
  const load=async()=>setDetails(await lab<Details>(detailPath));
  useEffect(()=>{let cancelled=false;void lab<Details>(detailPath).then(x=>{if(!cancelled)setDetails(x);}).catch(err=>{if(!cancelled)setError(err.message);});return()=>{cancelled=true;};},[detailPath,row.updated]);
  const files=state.files.filter(f=>f.record===row.id), source=state.records.find(r=>r.id===(row.source||row.project)), derivative=state.records.find(r=>r.source===row.id), related=state.records.filter(r=>r.project===row.id).sort((a,b)=>b.day.localeCompare(a.day));
  const act=(fn:()=>Promise<void>)=>void protect(async()=>{setBusy(true);setError("");try{await fn();}catch(err){setError((err as Error).message);}finally{setBusy(false);}});
  const cover=files.find(f=>f.cover);
  return <><PageHead name={`${folderOf(row.kind).folder} / ${row.extra.variant||kinds[row.kind]}`} title={row.title}>{canWrite&&<><button className="lab-btn" onClick={()=>void protect(onEdit)}>기록 수정</button><button className="lab-btn" onClick={()=>void protect(()=>setMilestone(true))}>주요 이력 추가</button><button className="lab-btn danger" disabled={busy} onClick={()=>setAsk(true)}>삭제</button></>}</PageHead>
    <div className="lab-actions lab-detail-meta"><Badge row={row}/>{row.category&&<span>{row.category}</span>}<time dateTime={row.created}>등록 {dateText(row.created)}</time><time dateTime={row.updated}>수정 {dateText(row.updated)}</time>{row.day&&<span>{row.kind==="log"?"일지":"실제 기간"} <time dateTime={row.day}>{row.day}</time>{row.extra.end&&<> ~ <time dateTime={row.extra.end}>{row.extra.end}</time></>}</span>}</div>
    {row.tags&&<p className="lab-muted">{row.tags.split(", ").map(s=>`#${s}`).join("  ")}</p>}
    {source&&<p><button className="lab-text" onClick={()=>onOpen(source)}><Folder size={15}/> {row.source?"원본 아이디어":row.kind==="experiment"?"관련 연구 주제":"연결 프로젝트"}: {source.title}</button>{row.source&&<small className="lab-muted"> (최초 작성 {dateText(source.created)})</small>}</p>}
    {derivative?<p><button className="lab-text" onClick={()=>onOpen(derivative)}>이어진 프로젝트: {derivative.title} <ChevronRight size={15}/></button></p>:canWrite&&row.kind==="idea"&&!row.extra.draft&&<button className="lab-btn spaced" disabled={busy} onClick={()=>act(async()=>{const r=await lab<{id:string}>(`lab/convert/${row.id}`,"POST");await onConverted(r.id);})}><Folder size={16}/> 프로젝트로 전환</button>}
    {error&&<p className="lab-error" role="alert">{error}</p>}
    <div className="lab-card lab-detail-body">{cover&&<PreviewFile file={cover} zoom={setZoom}/>} {row.body?<Body text={row.body} files={files} zoom={setZoom}/>:<p className="lab-muted">아직 메모가 없어요.</p>}{Object.entries(row.extra).filter(([key,v])=>v&&(key==="links"||Object.hasOwn(meta,key))).map(([key,value])=><section key={key}><h3>{Object.entries(meta).find(([field])=>field===key)?.[1]||"외부 링크"}</h3>{key==="links"||key==="doi"?value.split("\n").map((v,i)=>hrefOf(v)?<p key={i}><a className="lab-link" href={hrefOf(v)} target="_blank" rel="noreferrer">{v}</a></p>:<p key={i}>{v}</p>):<Body text={value} files={files} zoom={setZoom}/>}</section>)}</div>
    {row.kind==="research"&&related.length>0&&<section className="lab-card spaced"><h2>연결된 실험 기록</h2>{related.map(r=><button key={r.id} className="lab-related" onClick={()=>onOpen(r)}><FileText size={15}/><span>{r.title}</span><time dateTime={r.day}>{r.day}</time></button>)}</section>}
    {layout.length>0&&<><div className="lab-split spaced"><h2>{archive?"상세 항목":"프로젝트 노트"}</h2><button className="lab-btn" aria-expanded={showHistory} onClick={()=>setShowHistory(!showHistory)}>{showHistory?"변경 이력 닫기":"변경 이력 보기"}</button></div>
      {showHistory&&<section className="lab-card"><h2>변경 이력</h2>{details?.history.length?<ol className="lab-history">{details.history.map(h=><li key={h.seq}><time dateTime={h.at}>{timeText(h.at)}</time><span>{h.note}</span></li>)}</ol>:<p className="lab-muted">{!details&&!error?"이력을 불러오는 중이에요.":"표시할 변경 이력이 없어요."}</p>}</section>}
      <div className="lab-sections">{layout.map(([label,en,hint],i)=>{const blocks=details?.sections.find(s=>s.section===i+1)?.blocks??[];return <details key={i} className="lab-section" open={blocks.length||i===0?true:undefined}><summary><span className="lab-section-number">{String(i+1).padStart(2,"0")}</span><strong>{label}</strong> {en&&<small>{en}</small>}</summary><div className="lab-section-content">{blocks.length?blocks.map((b,j)=><BlockView key={j} b={b} files={files} zoom={setZoom}/>):<p className="lab-muted">{hint}</p>}{row.kind==="course"&&i===3&&assignmentsOf(row).map((a,j)=><div className="lab-card" key={j}><h3>{a.title}</h3>{a.period&&<small>{a.period}</small>}{(["body","method","result"] as const).map(k=>a[k]&&<p key={k} className="lab-prose">{assignmentLabels[k]}: {a[k]}</p>)}</div>)}{row.kind==="project"&&i===5&&related.length>0&&<div><h3><BookOpen size={16}/> 연결된 개발 일지</h3>{related.map(r=><button key={r.id} className="lab-related" onClick={()=>onOpen(r)}><FileText size={15}/><span>{r.title}</span><time dateTime={r.day}>{r.day}</time></button>)}</div>}{canWrite&&<button className="lab-btn" disabled={!details} onClick={()=>void protect(()=>setEditor(i+1))}>항목 편집</button>}</div></details>;})}</div>
    </>}
    {canWrite&&<Attachments row={row} files={files} zoom={setZoom} protect={protect} storage={storage} reload={async()=>{await reload();await load();}} canWrite={canWrite}/>}
    {editor>0&&layout[editor-1]&&<SectionEditor index={editor} section={layout[editor-1]} id={row.id} initial={details?.sections.find(s=>s.section===editor)?.blocks??[]} files={files} onClose={()=>setEditor(0)} onSaved={async()=>{await reload();await load();}} protect={protect}/>}
    {milestone&&<Modal title="주요 이력 추가" onClose={()=>setMilestone(false)}><form className="lab-form" onSubmit={e=>{e.preventDefault();const body=values(e);act(async()=>{await lab(`lab/milestone/${row.id}`,"POST",body);await reload();await load();setMilestone(false);});}}><Field label="실제 날짜"><input name="day" type="date" defaultValue={today()}/></Field><Field label="주요 변경 내용 *"><input name="note" required maxLength={240} placeholder="예: 결과 분석을 마쳤어요…"/></Field>{error&&<p className="lab-error" role="alert">{error}</p>}<button className="lab-btn primary" disabled={busy}>이력 저장</button></form></Modal>}
    {zoom&&<Modal title={zoom.name} onClose={()=>setZoom(null)}><img className="lab-zoom" src={fileUrl(zoom.id)} alt={zoom.caption||zoom.name}/>{zoom.caption&&<p>{zoom.caption}</p>}<a className="lab-link" href={`${fileUrl(zoom.id)}?download=1`} download>원본 내려받기</a></Modal>}
    {ask&&<Modal title="기록 삭제" onClose={()=>setAsk(false)}><p>‘{row.title}’을 삭제하면 되돌릴 수 없어요. 이 기록의 이력과 단독 첨부도 제거돼요.{row.kind==="project"?" 연결된 개발 일지는 남지만 프로젝트 연결은 해제돼요.":row.kind==="research"?" 연결된 실험 기록은 남지만 연구 연결은 해제돼요.":""}</p><div className="lab-actions"><button className="lab-btn danger" onClick={()=>{setAsk(false);act(async()=>{await lab(`lab/records/${row.id}`,"DELETE");await onDeleted();});}}>기록 삭제</button><button className="lab-btn" onClick={()=>setAsk(false)}>취소</button></div></Modal>}
  </>;
}
