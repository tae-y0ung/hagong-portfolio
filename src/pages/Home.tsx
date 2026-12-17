import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronRight, Code2, FileText, Folder, GitBranch, House, LockKeyhole, Menu, Plus, Search, Settings, UserRound, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { areaKeys, folderOf, isArchive, kindPath, kindsOf, labOf, labPath, labs } from "../lab-catalog";
import { kinds, type Account, type Entry, type Kind, type Snapshot } from "../lab-model";
import { clearRecovery, Profile, SettingsPage, SignIn, Unlock, type Protect } from "../lab-account";
import { EntryDetail, EntryEditor, EntryList } from "../lab-entries";
import { Badge, LabError, Notice, PageHead, dateText, empty, entryPath, lab } from "../lab-ui";
import { labIcons, Readme, RecordSearch, Timeline, Welcome } from "../lab-workspace";
import "../lab.css";

const initialRecovery=()=>new URLSearchParams(location.hash.slice(1)).get("recovery")||new URLSearchParams(location.search).get("recovery")||"";
const fetchPublic = async ():Promise<Snapshot>=>({...empty,...await lab<Pick<Snapshot,"records"|"keywords"|"milestones">>("lab/public-snapshot")});
function place(path:string){
  const [,a,b,id]=path.split("/");
  const area=areaKeys.find(l=>`${l}-lab`===a);
  const kind=area?kindsOf(area).find(k=>folderOf(k).slug===b):undefined;
  return {area,kind,id,sub:b};
}
const shortcuts=[{path:"/",name:"홈",tip:"TINY-LAB",icon:House},...areaKeys.map(a=>({path:labPath(a),name:labs[a].name,tip:labs[a].name,icon:labIcons[a]})),{path:"/search",name:"통합 검색",tip:"SEARCH",icon:Search},{path:"/settings",name:"설정",tip:"SETTING",icon:Settings},{path:"/profile",name:"프로필",tip:"PROFILE",icon:UserRound}];

export default function Home() {
  const {pathname:current}=useLocation(), navigate=useNavigate();
  const [account,setAccount]=useState<Account|null>(null),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[publicData,setPublicData]=useState<Snapshot|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const [launch,setLaunch]=useState(false),[recovery,setRecovery]=useState(initialRecovery),[tree,setTree]=useState(false),[tabs,setTabs]=useState(["/"]);
  const [expanded,setExpanded]=useState<Set<string>>(()=>new Set([place(current).area??"deve",place(current).kind??""]));
  const [folderLimits,setFolderLimits]=useState<Partial<Record<Kind,number>>>({});
  const [needPin,setNeedPin]=useState(false),[edit,setEdit]=useState<string|null>(null);
  const next=useRef<(()=>void|Promise<void>)|null>(null), main=useRef<HTMLElement>(null);
  const ready=!!account?.email,data=ready?snapshot:publicData,state=data??empty;
  const {area,kind,id,sub}=place(current);
  const byId=useMemo(()=>new Map(state.records.map(r=>[r.id,r])),[state.records]);
  const filesByKind=useMemo(()=>{const map=new Map<Kind,Entry[]>();for(const r of state.records){const list=map.get(r.kind)??[];list.push(r);map.set(r.kind,list);}return map;},[state.records]);
  const found=id?byId.get(id):undefined,row=found?.kind===kind?found:undefined;
  const label=(p:string)=>{
    if(p==="/")return "welcome.md";if(p==="/search")return "검색";if(p==="/settings")return "settings";if(p==="/profile")return "profile.md";
    const t=place(p), r=t.id?byId.get(t.id):null;
    if(r&&r.kind===t.kind)return `${r.title}.md`;
    if(t.kind)return t.id==="new"?`새 ${kinds[t.kind]}.md`:t.id?"기록.md":`${folderOf(t.kind).folder}/`;
    if(t.area)return !t.sub?`${t.area}-lab/README.md`:t.sub==="search"?`${t.area}-lab 검색`:`${t.area}-lab 타임라인`;
    return "작업 공간";
  };
  const expand=(key:string)=>setExpanded(prev=>new Set([...prev,key]));
  const toggle=(key:string)=>setExpanded(prev=>{const n=new Set(prev);if(n.has(key))n.delete(key);else n.add(key);return n;});
  useEffect(()=>{setTabs(p=>{if(p.includes(current))return p;const others=[...p.filter(x=>x!=="/"),current].slice(-15);return current==="/"?["/",...p.filter(x=>x!=="/")]:["/",...others];});setEdit(null);setTree(false);main.current?.scrollTo(0,0);if(area)setExpanded(prev=>new Set([...prev,area,...(kind?[kind]:[])]));},[current,area,kind]);
  useEffect(()=>{if(recovery){setLaunch(true);clearRecovery();}},[recovery]);
  useEffect(()=>{let ignore=false;
    void (async()=>{try{
      let a=await lab<Account>("account/session").catch(()=>null);
      let s:Snapshot|null=null;
      if(a?.email){try{s=await lab<Snapshot>("lab/snapshot");}catch(err){if(!(err instanceof LabError&&err.status===401))throw err;a=null;}}
      if(!ignore&&!a?.email)setAccount(a);
      const p=s?null:await fetchPublic();
      if(!ignore){setAccount(a);setSnapshot(s);setPublicData(p);}
    }catch{ /* A failed load is shown separately from an empty archive. */ }
    finally{if(!ignore)setLoading(false);}})();
    return()=>{ignore=true;};},[]);
  const refreshAccount=async()=>setAccount(await lab<Account>("account/session"));
  const switchToPublic=async()=>{setAccount(null);setSnapshot(null);setPublicData(null);setLoading(true);next.current=null;setNeedPin(false);setEdit(null);
    const [visitor,archive]=await Promise.allSettled([lab<Account>("account/session"),fetchPublic()]);
    if(visitor.status==="fulfilled"&&!visitor.value.email)setAccount(visitor.value);
    if(archive.status==="fulfilled")setPublicData(archive.value);
    setLoading(false);};
  const refresh=async()=>{try{const s=await lab<Snapshot>("lab/snapshot");setSnapshot(s);return s;}catch(err){if(err instanceof LabError&&err.status===401){await switchToPublic();setLaunch(true);}throw err;}};
  const reload=async()=>{await refresh();};
  const go=(p:string)=>{if(p===current){setTree(false);return;}void navigate(p);};
  const logout=async()=>{setTabs(["/"]);setError("");go("/");await switchToPublic();};
  const onNew=ready?(k:Kind)=>go(`${kindPath(k)}/new`):undefined;
  const onOpen=(r:Entry)=>go(entryPath(r));
  const protect:Protect=async fn=>{
    if(!ready){setLaunch(true);return;}if(!account.pin.set){setError("기존 기록을 바꾸려면 설정에서 먼저 4자리 편집 코드를 만들어 주세요.");go("/settings");return;}
    if(account.unlocked<=Date.now()){next.current=fn;setNeedPin(true);return;}await fn();
  };
  const saved=async(record:string)=>{const s=await refresh(), r=s.records.find(x=>x.id===record);if(r){setTabs(t=>t.filter(p=>!p.endsWith("/new")));setEdit(null);go(entryPath(r));}};
  const closeTab=(p:string)=>{const i=tabs.indexOf(p), list=tabs.filter(t=>t!==p);setTabs(list);if(current===p)go(list[Math.max(0,i-1)]??"/");};
  const display={"--lab-font":`${state.display.font}px`,"--lab-width":`${state.display.width}px`,"--lab-space":`${state.display.spacing}px`} as CSSProperties;
  const needsLogin=current==="/profile"||current==="/settings"||id==="new";
  const crumbs=[...(area?[{path:labPath(area),label:`${area}-lab`}]:[]),...(kind?[{path:kindPath(kind),label:folderOf(kind).folder}]:[])];
  if(!kind||id)crumbs.push({path:current,label:area&&!sub?"README.md":label(current)});
  const exploreItem=(path:string,text:string,Icon=FileText)=> <button type="button" className="lab-tree-item" data-selected={path===current} aria-current={path===current?"page":undefined} onClick={()=>go(path)}><Icon size={15} aria-hidden="true"/><span>{text}</span></button>;
  return <div className="lab" style={display} data-theme={state.display.theme} data-room={area}>
    <a className="lab-skip" href="#lab-main" onClick={e=>{e.preventDefault();main.current?.focus();}}>본문으로 건너뛰기</a>
    <header className="lab-top archive-top"><button type="button" className="lab-icon lab-mobile" aria-expanded={tree} aria-controls="lab-explorer" aria-label={tree?"탐색기 닫기":"탐색기 열기"} onClick={()=>setTree(!tree)}><Menu size={20} aria-hidden="true"/></button><img className="archive-header-logo" src="/hagong-header-cutout.png" alt="HAGONG" width={48} height={23} translate="no"/><button type="button" className="lab-login lab-btn" onClick={()=>ready?go("/settings"):setLaunch(true)}><LockKeyhole size={14} aria-hidden="true"/> {ready?"관리자 설정":"관리자 로그인"}</button></header>
    <div className="lab-workspace">
      <nav className="lab-rail" aria-label="작업실 메뉴">{shortcuts.map(p=>{const Icon=p.icon,sel=current===p.path||(area&&p.path===labPath(area));return <button type="button" key={p.path} title={p.tip} translate="no" aria-label={p.name} aria-current={sel?"page":undefined} data-selected={!!sel} onClick={()=>go(p.path)}><Icon size={22} strokeWidth={1.65} aria-hidden="true"/></button>;})}</nav>
      <aside className={`lab-tree ${tree?"open":""}`} id="lab-explorer" aria-label="파일 탐색기">
        <div className="lab-tree-title"><strong lang="en" translate="no">Explorer</strong>{kind&&onNew&&<button type="button" className="lab-icon" aria-label={`${kinds[kind]} 새로 작성`} onClick={()=>onNew(kind)}><Plus size={16} aria-hidden="true"/></button>}<button type="button" className="lab-icon lab-mobile" aria-label="탐색기 닫기" onClick={()=>setTree(false)}><X size={18} aria-hidden="true"/></button></div>
        <div className="lab-tree-root" lang="en" translate="no">WORKSPACE</div><div className="archive-tree-pinned">{exploreItem("/","welcome.md")}</div>
        <nav className="lab-tree-links archive-tree" aria-label="파일과 폴더">{areaKeys.map(a=><div key={a} data-room={a} className="archive-tree-lab">
          <div className="archive-tree-branch"><button type="button" className="archive-tree-toggle" aria-label={`${a}-lab ${expanded.has(a)?"접기":"펼치기"}`} aria-expanded={expanded.has(a)} onClick={()=>toggle(a)}>{expanded.has(a)?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button><button type="button" className="lab-tree-item" data-selected={area===a} onClick={()=>{expand(a);go(labPath(a));}}><Folder size={15} aria-hidden="true"/><span>{a}-lab</span></button></div>
          {expanded.has(a)&&<div className="archive-tree-level">{exploreItem(labPath(a),"README.md")}{kindsOf(a).map(k=>{const entries=filesByKind.get(k)??[], max=folderLimits[k]??40, shown=k==="project"?(state.display.sort==="custom"?[...entries].sort((x,y)=>x.position-y.position||x.seq-y.seq):entries):[...entries].reverse();const visible=shown.slice(0,max);if(row?.kind===k&&!visible.some(r=>r.id===row.id))visible.push(row);return <div key={k}>
            <div className="archive-tree-branch"><button type="button" className="archive-tree-toggle" aria-label={`${folderOf(k).folder} ${expanded.has(k)?"접기":"펼치기"}`} aria-expanded={expanded.has(k)} onClick={()=>toggle(k)}>{expanded.has(k)?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button><button type="button" className="lab-tree-item" data-selected={kind===k} onClick={()=>{expand(k);go(kindPath(k));}}><Folder size={14} aria-hidden="true"/><span>{folderOf(k).folder}</span></button></div>
            {expanded.has(k)&&<div className="archive-tree-files">{visible.map(r=><button type="button" className="lab-tree-item" key={r.id} data-selected={r.id===row?.id} aria-current={r.id===row?.id?"page":undefined} title={r.title} onClick={()=>onOpen(r)}><FileText size={13} aria-hidden="true"/><span>{r.title}.md</span></button>)}{shown.length>max&&<button type="button" className="lab-tree-item" onClick={()=>setFolderLimits(p=>({...p,[k]:max+40}))}>더 보기</button>}</div>}
          </div>;})}</div>}
        </div>)}{exploreItem("/search","검색",Search)}{exploreItem("/settings","settings",Settings)}{exploreItem("/profile","profile.md",UserRound)}</nav>
      </aside>
      <div className="lab-editor"><nav className="lab-tabs" aria-label="열린 페이지">{(tabs.includes(current)?tabs:[...tabs,current]).map(p=><div className="lab-tab" key={p} data-selected={current===p}><button type="button" className="lab-tab-name" aria-current={current===p?"page":undefined} onClick={()=>go(p)}><FileText size={14} aria-hidden="true"/><span>{label(p)}</span></button>{p!=="/"&&<button type="button" className="lab-icon" aria-label={`${label(p)} 탭 닫기`} onClick={()=>closeTab(p)}><X size={13} aria-hidden="true"/></button>}</div>)}</nav>
        <main id="lab-main" tabIndex={-1} ref={main} className="lab-main"><div className="lab-content"><nav className="lab-breadcrumb archive-crumb" aria-label="현재 위치"><Code2 size={16} aria-hidden="true"/><button type="button" className="lab-text" onClick={()=>go("/")}>TINY LAB</button>{crumbs.map((p,i)=><span key={`${p.path}-${i}`}><ChevronRight size={13} aria-hidden="true"/>{p.path===current?<span aria-current="page">{p.label}</span>:<button type="button" className="lab-text" onClick={()=>go(p.path)}>{p.label}</button>}</span>)}</nav>
          {error&&<div className="lab-notice lab-split" role="alert"><span>{error}</span><button type="button" className="lab-icon" aria-label="안내 닫기" onClick={()=>setError("")}><X size={16}/></button></div>}
          {loading?<p role="status">작업실을 불러오고 있어요…</p>:
            !ready&&needsLogin?<><PageHead name={label(current)} title={current==="/profile"?"프로필":current==="/settings"?"설정":"새 기록"}/><Notice>개인 작업실에 들어가려면 관리자 계정으로 로그인해 주세요.</Notice><button type="button" className="lab-btn primary" onClick={()=>setLaunch(true)}>관리자 로그인</button></>:
            !data?<><PageHead name={label(current)} title="기록을 불러오지 못했어요"/><button type="button" className="lab-btn" onClick={()=>location.reload()}>다시 불러오기</button></>:
            current==="/"?<Welcome state={state} open={onOpen} go={go} onNew={onNew}/>:
            current==="/search"||area&&sub==="search"?<RecordSearch key={current} area={area} state={state} open={onOpen} canWrite={ready}/>:
            current==="/profile"?<Profile items={state.profile} published={state.profilePublished} records={state.records} protect={protect} reload={reload}/>:
            current==="/settings"&&account?<SettingsPage account={account} state={state} protect={protect} reload={reload} refreshAccount={refreshAccount} onLogout={logout}/>:
            area&&!sub?<Readme key={area} area={area} state={state} open={onOpen} go={go} canWrite={ready} protect={protect} reload={reload}/>:
            area&&sub==="timeline"?<><PageHead name={`${area}-lab`} title={`${labs[area].name} 타임라인`}/><Timeline key={area} area={area} state={state} open={onOpen} go={go} full/></>:
            kind&&(id==="new"||row&&edit===row.id)&&ready?<EntryEditor key={row?.id??current} kind={kind} row={row} state={state} onCancel={()=>row?setEdit(null):go(kindPath(kind))} onSaved={saved} protect={protect}/>:
            row?<><EntryDetail key={`${ready}-${row.id}`} row={row} state={state} canWrite={ready} storage={!!account?.storage} onOpen={onOpen} onEdit={()=>setEdit(row.id)} onDeleted={async()=>{await reload();setTabs(t=>t.filter(p=>p!==current));go(kindPath(row.kind));}} onConverted={saved} protect={protect} reload={reload}/><Timeline key={`timeline-${row.id}`} area={labOf(row.kind)} state={state} open={onOpen} go={go} focus={row.id}/></>:
            kind&&!id?(isArchive(kind)?<RecordSearch key={kind} state={state} kind={kind} onNew={onNew} open={onOpen} canWrite={ready}/>:<EntryList key={kind} kind={kind} state={state} onOpen={onOpen} onNew={onNew} protect={protect} reload={reload} canWrite={ready}/>):
            <><PageHead name="WORKSPACE" title="기록을 찾을 수 없어요"/><button type="button" className="lab-btn" onClick={()=>go(kind?kindPath(kind):area?labPath(area):"/")}>목록으로 돌아가기</button></>}
        </div></main>
      </div>
    </div>
    <footer className="lab-status"><span translate="no"><GitBranch size={14} aria-hidden="true"/> {area?`${area}-lab`:"tiny-lab"}</span><span className="lab-status-right">{row?.status&&<Badge row={row}/>}<span>{row?`수정 ${dateText(row.updated)}`:label(current)}</span><span className="lab-desktop">UTF-8</span></span></footer>
    {launch&&<SignIn account={account} recovery={recovery} dropRecovery={()=>{clearRecovery();setRecovery("");}} onClose={()=>{clearRecovery();setRecovery("");setLaunch(false);}} onSuccess={async()=>{await reload();await refreshAccount();setPublicData(null);setError("");setLaunch(false);setTabs(["/"]);go("/");}}/>}
    {needPin&&<Unlock onClose={()=>{next.current=null;setNeedPin(false);}} onUnlocked={async until=>{const fn=next.current;next.current=null;setAccount(a=>a?{...a,unlocked:until}:a);setNeedPin(false);await fn?.();}}/>}
  </div>;
}
