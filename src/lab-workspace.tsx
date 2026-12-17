import { useDeferredValue, useMemo, useState } from "react";
import { ArrowUpRight, BookOpen, Clock3, FileText, FlaskConical, GitBranch, Monitor, Plus, Search, Sprout } from "lucide-react";
import { allKinds, areaKeys, folderOf, labOf, labPath, labs, type Kind, type Lab } from "./lab-catalog";
import { kinds, statusLabels, type Entry, type Snapshot } from "./lab-model";
import { Badge, Field, PageHead, dateText, fileUrl, lab, values } from "./lab-ui";
import type { Protect } from "./lab-account";

type Open = (entry:Entry)=>void;
type Go = (path:string)=>void;
export const labIcons = {deve:Monitor,envi:FlaskConical,acti:Sprout};
export const active = (row:Entry) => !row.extra.draft && ["PLANNING","BUILDING","IMPROVING","IN PROGRESS"].includes(row.status);
export const recent = (rows:Entry[]) => [...rows].sort((a,b)=>Date.parse(b.updated)-Date.parse(a.updated)||b.seq-a.seq);
export const dayOf = (r:Entry) => r.day || dateText(r.created);
export const period = (r:Entry) => r.extra.end && r.extra.end!==dayOf(r) ? `${dayOf(r)} ~ ${r.extra.end}` : dayOf(r);
export const typeLabel = (r:Entry) => r.extra.variant || kinds[r.kind];

const keywordsOf = (state:Snapshot,area:Lab) => state.keywords?.[area] ?? labs[area].focus.split(" · ");
function LabKeywords({items}:{items:string[]}) {return items.length>0&&<ul className="archive-keywords" aria-label="LAB 키워드">{items.map(word=><li key={word}>{word}</li>)}</ul>;}
function Stats({items}:{items:[string,number][]}) {return <section className="lab-stats archive-stats" aria-label="기록 집계">{items.map(([name,n],i)=><div key={name} className="lab-stat"><span data-tone={(["yellow","blue","green","pink"] as const)[i%4]}><FileText size={17} aria-hidden="true"/></span><span><small>{name}</small><b>{n}</b></span></div>)}</section>;}
function RecordRows({rows,open}:{rows:Entry[];open:Open}) {return rows.length?<ul className="archive-rows">{rows.map(r=><li key={r.id}><button type="button" onClick={()=>open(r)}><FileText size={16} aria-hidden="true"/><span><strong>{r.title}</strong><small>{labs[labOf(r.kind)].name} · {typeLabel(r)}{r.extra.institution?` · ${r.extra.institution}`:""}{r.tags?` · ${r.tags}`:""}</small></span><span className="archive-dates"><span>{period(r)}</span><small>수정 {dateText(r.updated)}</small></span></button></li>)}</ul>:<p className="lab-muted">아직 표시할 기록이 없어요.</p>;}

const quick:Kind[] = ["idea","project","research","paper","report","experiment","activity","education"];
export function Welcome({state,open,go,onNew}:{state:Snapshot;open:Open;go:Go;onNew?:(k:Kind)=>void}) {
  const rows=state.records, last=recent(rows), count=(k:Kind)=>rows.filter(r=>r.kind===k).length;
  return <>
    <section className="lab-hero archive-hero"><div lang="en" translate="no"><h1>HAGONG's <span>TINY LAB</span></h1><p className="archive-brandline"><Sprout size={16} aria-hidden="true"/> HALF ENGINEER</p></div></section>
    <Stats items={[["전체 기록",rows.length],["개발 프로젝트",count("project")],["연구 및 보고서",count("research")+count("report")],["전체 활동",rows.filter(r=>labOf(r.kind)==="acti").length]]}/>
    <section aria-labelledby="archive-labs"><h2 id="archive-labs" className="lab-dashboard-title">작업 공간</h2><div className="lab-dashboard-grid">{areaKeys.map(area=>{const members=last.filter(r=>labOf(r.kind)===area);return <section key={area} className="lab-card archive-room" data-room={area}><h3>{labs[area].name}</h3><LabKeywords items={keywordsOf(state,area)}/><div className="archive-room-meta"><span>전체 <b>{members.length}</b></span><span>진행 중 <b>{members.filter(active).length}</b></span></div><p className="archive-room-recent">최근 {members[0]?<button className="lab-text" type="button" onClick={()=>open(members[0])}>{members[0].title}</button>:<span className="lab-muted">기록 없음</span>}</p><button className="lab-btn" type="button" onClick={()=>go(labPath(area))}>{labs[area].name} 열기 <ArrowUpRight size={14} aria-hidden="true"/></button></section>;})}</div></section>
    {onNew&&<div className="lab-quick"><span><Plus size={17} aria-hidden="true"/> 빠른 기록</span>{quick.map(k=><button key={k} type="button" className="lab-btn" onClick={()=>onNew(k)}>새 {k==="idea"||k==="project"?`개발 ${kinds[k]}`:kinds[k]}</button>)}</div>}
    <section className="lab-card spaced"><h2><Clock3 size={17} aria-hidden="true"/> 통합 최근 기록</h2><RecordRows rows={last.slice(0,8)} open={open}/></section>
  </>;
}

export function Timeline({area,state,open,go,full=false,focus}:{area:Lab;state:Snapshot;open:Open;go:Go;full?:boolean;focus?:string}) {
  const [limit,setLimit]=useState(30);
  const source=state.records.filter(r=>labOf(r.kind)===area&&!r.extra.draft&&(!focus||r.id===focus));
  const records=new Map(source.map(r=>[r.id,r]));
  const items=[...source.map(r=>({key:r.id,r,at:dayOf(r),note:r.body,span:period(r),status:r.status})),...state.milestones.flatMap(h=>{const r=records.get(h.project);if(!r)return [];const status=h.note.startsWith("상태 변경:")?h.note.split(" → ").at(-1)??"":"";return [{key:`h${h.seq}`,r,at:h.at,note:h.note,span:dateText(h.at),status}];})].sort((a,b)=>b.at.localeCompare(a.at)||b.r.seq-a.r.seq);
  return <section className="lab-card archive-timeline"><div className="lab-split"><h2><GitBranch size={17} aria-hidden="true"/> {focus?"이 기록의 타임라인":"타임라인"}</h2>{!full&&<button className="lab-btn" type="button" onClick={()=>go(`${labPath(area)}/timeline`)}>전체 보기</button>}</div>
    {items.length?<ol>{items.slice(0,full?limit:5).map(({key,r,note,span,status})=><li key={key}><span className="archive-timeline-date">{span}</span><div><button className="lab-text" type="button" onClick={()=>open(r)}>{r.title}</button><small> {typeLabel(r)}{status ? ` · ${statusLabels[status as keyof typeof statusLabels]??status}` : ""}</small>{note&&<p>{note}</p>}</div></li>)}</ol>:<p className="lab-muted">기록이나 주요 변경이 생기면 여기에 표시돼요.</p>}
    {full&&items.length>limit&&<button type="button" className="lab-btn" onClick={()=>setLimit(n=>n+30)}>더 보기</button>}</section>;
}

export function Readme({area,state,open,go,canWrite,protect,reload}:{area:Lab;state:Snapshot;open:Open;go:Go;canWrite:boolean;protect:Protect;reload:()=>Promise<void>}) {
  const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const rows=recent(state.records.filter(r=>labOf(r.kind)===area)), count=(k:Kind)=>rows.filter(r=>r.kind===k).length;
  const stats:[string,number][]=area==="deve"?[["전체 아이디어",count("idea")],["전체 프로젝트",count("project")],["진행 중인 프로젝트",rows.filter(active).length],["완료한 프로젝트",rows.filter(r=>r.kind==="project"&&r.status==="COMPLETED"&&!r.extra.draft).length]]:area==="envi"?[["전체 연구 주제",count("research")],["논문 및 리뷰",count("paper")],["보고서",count("report")],["실험 기록",count("experiment")]]:[["전체 교양 수업",count("course")],["전체 대외활동",count("activity")],["교육 및 행사",count("education")],["수상 및 자격증",count("award")]];
  const groups:[string,Entry[]][]=area==="deve"?[["진행 중인 프로젝트",rows.filter(r=>r.kind==="project"&&active(r))],["최근 개발 일지",rows.filter(r=>r.kind==="log").sort((a,b)=>b.day.localeCompare(a.day))],["최근 수정한 프로젝트",rows.filter(r=>r.kind==="project")]]:area==="envi"?[["진행 중인 연구",rows.filter(r=>r.kind==="research"&&active(r))],["최근 논문 및 보고서",rows.filter(r=>r.kind==="paper"||r.kind==="report").sort((a,b)=>Date.parse(b.created)-Date.parse(a.created))],["최근 실험 기록",rows.filter(r=>r.kind==="experiment").sort((a,b)=>dayOf(b).localeCompare(dayOf(a)))]]:[["최근 활동",[...rows].sort((a,b)=>dayOf(b).localeCompare(dayOf(a)))],["진행 중인 활동",rows.filter(active)]];
  const keywords=keywordsOf(state,area);
  return <><section className="lab-hero archive-readme" data-room={area}><div><p className="lab-filelabel">README.md</p><h1 lang="en" translate="no">{labs[area].name}</h1><LabKeywords items={keywords}/><div className="lab-actions"><button type="button" className="lab-btn" onClick={()=>go(`${labPath(area)}/search`)}><Search size={15} aria-hidden="true"/> LAB 기록 검색</button>{canWrite&&!editing&&<button className="lab-btn" type="button" onClick={()=>void protect(()=>setEditing(true))}>키워드 편집</button>}</div></div></section>
    {editing&&<form className="lab-card lab-form spaced" onSubmit={e=>{e.preventDefault();const body=values(e);void protect(async()=>{setBusy(true);setError("");try{await lab(`lab/keywords/${area}`,"PUT",body);await reload();setEditing(false);}catch(err){setError((err as Error).message);}finally{setBusy(false);}});}}><Field label="LAB 키워드 (쉼표로 구분)"><input name="keywords" maxLength={320} defaultValue={keywords.join(", ")} placeholder="예: 수질, 실험, 논문…"/></Field>{error&&<p className="lab-error" role="alert">{error}</p>}<div className="lab-actions"><button className="lab-btn primary" disabled={busy}>키워드 저장</button><button type="button" className="lab-btn" disabled={busy} onClick={()=>setEditing(false)}>취소</button></div></form>}
    <Stats items={stats}/><div className="lab-form archive-readme-groups">{groups.map(([name,entries])=><section className="lab-card" key={name}><h2><BookOpen size={16} aria-hidden="true"/>{name}</h2><RecordRows rows={entries.slice(0,3)} open={open}/></section>)}<Timeline key={area} area={area} state={state} open={open} go={go}/></div>
  </>;
}

export function RecordSearch({state,open,onNew,kind,area,canWrite}:{state:Snapshot;open:Open;onNew?:(kind:Kind)=>void;kind?:Kind;area?:Lab;canWrite:boolean}) {
  const [query,setQuery]=useState(""),[scope,setScope]=useState<Lab|"">(area??""),[type,setType]=useState<Kind|"">(kind??""),[status,setStatus]=useState(""),[tag,setTag]=useState(""),[year,setYear]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[org,setOrg]=useState(""),[field,setField]=useState(""),[activity,setActivity]=useState(""),[limit,setLimit]=useState(40);
  const deferred=useDeferredValue(query);
  const base=useMemo(()=>recent(state.records.filter(r=>(!scope||labOf(r.kind)===scope)&&(!type||r.kind===type))),[state.records,scope,type]);
  const {tags,years}=useMemo(()=>({tags:[...new Set(base.flatMap(r=>r.tags.split(", ").filter(Boolean)))].sort(),years:[...new Set(base.flatMap(r=>{const start=Number(dayOf(r).slice(0,4)),end=Number(r.extra.end?.slice(0,4)||start);return end>=start&&end-start<=120?Array.from({length:end-start+1},(_,i)=>String(start+i)):[String(start)];}))].sort().reverse()}),[base]);
  const rows=useMemo(()=>{
    const test=(a:string|undefined,b:string)=>!b.trim()||String(a??"").toLowerCase().includes(b.trim().toLowerCase());
    return base.filter(r=>{const d=dayOf(r),end=r.extra.end||d;return test([r.title,r.body,r.tags,r.category,...Object.values(r.extra)].join(" "),deferred)&&test(`${r.extra.institution??""} ${r.extra.operator??""}`,org)&&test(r.category||r.extra.field,field)&&test(`${r.extra.subtype??""} ${r.extra.variant??""}`,activity)&&(!status||(status==="draft"?!!r.extra.draft:r.status===status&&!r.extra.draft))&&(!tag||r.tags.split(", ").includes(tag))&&(!year||(d.slice(0,4)<=year&&end.slice(0,4)>=year))&&(!from||end>=from)&&(!to||d<=to);});
  },[base,deferred,org,field,activity,status,tag,year,from,to]);
  return <><PageHead name={kind?`${folderOf(kind).folder}/`:"search"} title={kind?kinds[kind]:area?`${labs[area].name} 검색`:"통합 검색"}>{kind&&onNew&&<button type="button" className="lab-btn primary" onClick={()=>onNew(kind)}><Plus size={16} aria-hidden="true"/> {kinds[kind]} 작성</button>}</PageHead>
    <div className="lab-card lab-form"><label className="lab-search"><Search size={17} aria-hidden="true"/><input aria-label="제목, 키워드 검색" placeholder="제목, 내용, 기관 또는 키워드…" value={query} onChange={e=>{setQuery(e.target.value);setLimit(40);}}/></label><div className="lab-formgrid">
      {!area&&!kind&&<Field label="소속 LAB"><select value={scope} onChange={e=>{setScope(e.target.value as Lab|"");setType("");}}><option value="">전체 LAB</option>{areaKeys.map(a=><option key={a} value={a}>{labs[a].name}</option>)}</select></Field>}
      {!kind&&<Field label="기록 유형"><select value={type} onChange={e=>setType(e.target.value as Kind|"")}><option value="">전체 유형</option>{allKinds.filter(k=>!scope||labOf(k)===scope).map(k=><option key={k} value={k}>{kinds[k]}</option>)}</select></Field>}
      <Field label="기관명"><input value={org} onChange={e=>setOrg(e.target.value)}/></Field><Field label="연구·학습 분야"><input value={field} onChange={e=>setField(e.target.value)}/></Field><Field label="활동·자료 유형"><input value={activity} onChange={e=>setActivity(e.target.value)}/></Field>
      <Field label="상태"><select value={status} onChange={e=>setStatus(e.target.value)}><option value="">전체 상태</option>{canWrite&&<option value="draft">임시 저장</option>}{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="태그"><select value={tag} onChange={e=>setTag(e.target.value)}><option value="">전체 태그</option>{tags.map(t=><option key={t}>{t}</option>)}</select></Field><Field label="활동 연도"><select aria-label="활동 연도" value={year} onChange={e=>setYear(e.target.value)}><option value="">전체 연도</option>{years.map(y=><option key={y}>{y}</option>)}</select></Field>
      <Field label="조회 시작일"><input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></Field><Field label="조회 종료일"><input type="date" min={from||undefined} value={to} onChange={e=>setTo(e.target.value)}/></Field>
    </div></div><p className="lab-muted spaced" role="status">{rows.length}개 기록</p>{!rows.length?<p className="lab-empty">{base.length?"조건에 맞는 기록이 없어요.":"아직 작성한 기록이 없어요."}</p>:kind?<div className={`lab-entries ${state.display.mode==="cards"?"cards":""}`}>{rows.slice(0,limit).map(r=>{const cover=state.files.find(f=>f.record===r.id&&f.cover);return <article className="lab-entry" key={r.id}><button className="lab-entry-main" type="button" onClick={()=>open(r)}>{cover&&<img className="lab-cover" src={fileUrl(cover.id)} alt={cover.caption||""} loading="lazy"/>}<span className="lab-entry-heading"><strong>{r.title}</strong><Badge row={r}/></span><span className="lab-entry-summary">{r.body}</span><span className="lab-entry-meta">{[typeLabel(r),r.extra.institution,period(r),r.tags].filter(Boolean).join(" · ")}</span></button></article>;})}</div>:<div className="lab-card"><RecordRows rows={rows.slice(0,limit)} open={open}/></div>}{rows.length>limit&&<button className="lab-btn spaced" type="button" onClick={()=>setLimit(n=>n+40)}>더 보기</button>}
  </>;
}
