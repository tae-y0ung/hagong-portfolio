import { useEffect, useState, type FormEvent } from "react";
import { Download, KeyRound, LockKeyhole, LogOut, ShieldCheck } from "lucide-react";
import { areaKeys, labOf, labs } from "./lab-catalog";
import { type Account, type Display, type Entry, type ProfileItem, type Snapshot } from "./lab-model";
import { Field, Modal, Notice, PageHead, entryPath, fileUrl, lab, values } from "./lab-ui";

type Work = () => Promise<void> | void;
export type Protect = (work:Work)=>Promise<void>;
export function SignIn({account,recovery,dropRecovery,onClose,onSuccess}:{account:Account|null;recovery:string;dropRecovery:()=>void;onClose:()=>void;onSuccess:()=>Promise<void>}) {
  const [mode,setMode]=useState(recovery ? "reset" : "login"), [busy,setBusy]=useState(false), [message,setMessage]=useState(""),[error,setError]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); const v=values(e); setBusy(true);setError("");setMessage("");
    try {
      if(mode==="reset" && v.password!==v.confirm) throw new Error("새 비밀번호와 확인 값이 달라요.");
      await lab(`account/${mode}`,"POST", mode==="reset" ? {...v,token:recovery}:v);
      if(mode==="recover") setMessage("등록된 관리자 이메일이라면 재설정 링크를 보냈어요. 받은편지함을 확인해 주세요.");
      else if(mode==="reset") {dropRecovery();setMode("login");setMessage("비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.");}
      else await onSuccess();
    } catch (err) {setError((err as Error).message);} finally {setBusy(false);}
  }
  return <Modal title={mode==="login"?"관리자 로그인":mode==="recover"?"비밀번호 재설정 요청":"새 비밀번호 설정"} onClose={onClose}>
    {mode==="login" && <p className="lab-muted">기록을 작성하거나 수정하고, 임시 저장 기록과 첨부를 보려면 로그인해 주세요.</p>}
    {account && !account.configured && <Notice>관리자 연결 전이에요. 정식 저장한 기록은 로그인 없이 볼 수 있어요.</Notice>}
    <form key={mode} className="lab-form" onSubmit={submit}>
      {mode!=="reset" && <Field label="이메일"><input name="email" type="email" autoComplete="username" spellCheck={false} required maxLength={254}/></Field>}
      {mode!=="recover" && <Field label={mode==="reset"?"새 비밀번호 (12자 이상)":"비밀번호"}><input name="password" type="password" autoComplete={mode==="reset"?"new-password":"current-password"} minLength={mode==="reset"?12:undefined} maxLength={256} required /></Field>}
      {mode==="reset" && <Field label="새 비밀번호 확인"><input name="confirm" type="password" autoComplete="new-password" minLength={12} required/></Field>}
      {error && <p className="lab-error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
      <button className="lab-btn primary" disabled={busy || !account?.configured || (mode!=="login" && !account.recovery)}>{busy ? "처리 중…" : mode==="login" ? "로그인" : mode==="recover" ? "재설정 링크 요청" : "새 비밀번호 저장"}</button>
      {mode==="login" ? account?.recovery ? <button className="lab-text" type="button" onClick={()=>{setMode("recover");setError("");setMessage("");}}>비밀번호를 잊었어요</button> : <small>재설정 메일은 보내지 않아요. 비밀번호를 잊었다면 Supabase에서 관리자 계정을 복구해 주세요.</small> : <button className="lab-text" type="button" onClick={()=>{dropRecovery();setMode("login");setError("");setMessage("");}}>로그인으로 돌아가기</button>}
      {mode!=="login" && account && !account.recovery && <small>이 작업실에서는 재설정 메일을 사용하지 않아요.</small>}
    </form>
  </Modal>;
}
export function clearRecovery() {const url=new URL(location.href);url.searchParams.delete("recovery");if(url.hash.startsWith("#recovery=")) url.hash="";history.replaceState(history.state,"",url);}
export function Unlock({onClose,onUnlocked}:{onClose:()=>void;onUnlocked:(until:number)=>Promise<void>}) {
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);
  return <Modal title="편집 잠금 해제" onClose={onClose}><p className="lab-muted">기존 기록을 바꾸려면 편집 코드를 입력해 주세요.</p><form className="lab-form" onSubmit={async e=>{
    e.preventDefault();const v=values(e);setBusy(true);setError("");
    try {const r=await lab<{until:number}>("account/unlock","POST",v);await onUnlocked(r.until);}catch(err){setError((err as Error).message);} finally{setBusy(false);}
  }}><Field label="4자리 편집 코드"><input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" autoFocus required/></Field>{error && <p className="lab-error" role="alert">{error}</p>}<button className="lab-btn primary" disabled={busy}><KeyRound size={16}/> {busy?"확인 중…":"잠금 해제"}</button></form></Modal>;
}

const profileLabels=["이름 또는 닉네임","학교","주전공","복수전공","이메일","자기소개","학력 및 교육 이력","관심 분야","기술 및 사용 도구","연구 경험","논문 및 보고서","대외활동","수상 및 자격증","개인 프로젝트","외부 링크"];
export function Profile({items,published,records,protect,reload}:{items:ProfileItem[];published:boolean;records:Entry[];protect:Protect;reload:()=>Promise<void>}) {
  const [draft,setDraft]=useState<ProfileItem[]|null>(null), [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [publishChoice,setPublishChoice]=useState(published);
  return <><PageHead name="profile.md" title="프로필">{!draft&&<div className="lab-actions lab-profile-head-actions"><a className="lab-btn" href="/about" target="_blank" rel="noreferrer">외부에 보이는 프로필</a><button type="button" className="lab-btn primary" onClick={()=>void protect(()=>{setError("");setPublishChoice(published);setDraft([...items.map(x=>({...x})),...profileLabels.filter(label=>!items.some(x=>x.label===label)).slice(0,Math.max(0,35-items.length)).map(label=>({label,value:"",public:false}))]);})}>프로필 편집</button></div>}</PageHead>
    <Notice>{published?"공개 프로필을 켰어요. ‘공개’로 저장한 항목만 외부에 보여요.":"현재 프로필 전체가 비공개예요. 공개할 항목을 고른 뒤 ‘공개 프로필 켜기’를 선택하고 저장해 주세요."}</Notice>
    {draft ? <form className="lab-form" onSubmit={e=>{e.preventDefault();void protect(async()=>{setBusy(true);setError("");try{await lab("lab/profile","PUT",{profile:draft,published:publishChoice});await reload();setDraft(null);}catch(err){setError((err as Error).message);}finally{setBusy(false);}});}}>
      <label className="lab-card lab-check"><input type="checkbox" checked={publishChoice} onChange={e=>setPublishChoice(e.target.checked)}/> 공개 프로필 켜기</label>
       <p className="lab-muted">프로필에는 아래에 직접 입력하고 공개로 선택한 내용만 보여요. 정식 저장한 기록은 프로필과 별개로 작업실에서 누구나 볼 수 있어요. 첨부는 비공개예요.</p>
      {draft.map((item,i)=><div className="lab-card lab-form" key={i}>
        <Field label={`항목 이름 ${i+1}`}><input value={item.label} required maxLength={60} onChange={e=>setDraft(draft.map((p,j)=>i===j?{...p,label:e.target.value}:p))}/></Field>
        <Field label="내용 또는 공개용 요약"><textarea rows={2} maxLength={3000} value={item.value} onChange={e=>setDraft(draft.map((p,j)=>i===j?{...p,value:e.target.value}:p))}/></Field>
        <Field label={`연결할 기록 — ${item.label || `항목 ${i+1}`}`}><select value={item.record??""} onChange={e=>{const record=e.target.value;setDraft(draft.map((p,j)=>i===j?{...p,record:record||undefined}:p));}}><option value="">연결 안 함</option>{areaKeys.map(a=><optgroup key={a} label={labs[a].name}>{records.filter(r=>labOf(r.kind)===a).map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</optgroup>)}</select></Field>
         <div className="lab-profile-visibility"><Field label={`공개 범위 — ${item.label || `항목 ${i+1}`}`}><select value={item.public?"public":"private"} onChange={e=>setDraft(draft.map((p,j)=>i===j?{...p,public:e.target.value==="public"}:p))}><option value="private">비공개 · 나만 보기</option><option value="public">공개 · 프로필 방문자에게 표시</option></select></Field><button type="button" className="lab-btn" onClick={()=>setDraft(draft.filter((_,j)=>i!==j))}>항목 제거</button></div>
      </div>)}<div className="lab-actions"><button type="button" className="lab-btn" disabled={draft.length>=35} onClick={()=>setDraft([...draft,{label:"",value:"",public:false}])}>항목 추가</button><button type="button" className="lab-btn" onClick={()=>setDraft(null)}>취소</button><button className="lab-btn primary" disabled={busy}>프로필 저장</button></div>
      {error&&<p role="alert" className="lab-error">{error}</p>}
    </form>: items.some(x=>x.value||x.record) ? <dl className="lab-form">{items.filter(x=>x.value||x.record).map((item,i)=>{const record=records.find(r=>r.id===item.record);return <div className="lab-card" key={i}><dt><strong>{item.label}</strong> <small className="lab-badge">{item.public ? published?"공개":"공개로 선택됨" : "비공개"}</small></dt><dd className="lab-prose">{item.value}{record&&<p><a className="lab-link" href={entryPath(record)}>{record.title}</a></p>}</dd></div>;})}</dl>:<p className="lab-empty">아직 작성한 프로필이 없어요.</p>}
  </>;
}

export function PublicProfile() {
  const [items,setItems]=useState<Pick<ProfileItem,"label"|"value">[]|null>(null),[error,setError]=useState("");
  useEffect(()=>{let active=true;void lab<{items:Pick<ProfileItem,"label"|"value">[]}>("lab/public-profile").then(data=>{if(active)setItems(data.items);}).catch(()=>{if(active)setError("프로필을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.");});return()=>{active=false;};},[]);
  return <><PageHead name="about.md" title="하공의 공개 프로필"/>{error?<p className="lab-error" role="alert">{error}</p>:!items?<p role="status">프로필을 불러오는 중이에요…</p>:items.length===0?<p className="lab-empty">공개한 프로필 항목이 없어요.</p>:<dl className="lab-form">{items.map((item,i)=><div className="lab-card" key={i}><dt><strong>{item.label}</strong></dt><dd className="lab-prose">{item.value}</dd></div>)}</dl>}</>;
}

export function SettingsPage({account,state,protect,reload,refreshAccount,onLogout}:{account:Account;state:Snapshot;protect:Protect;reload:()=>Promise<void>;refreshAccount:()=>Promise<void>;onLogout:()=>Promise<void>}) {
  const [message,setMessage]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  async function work(fn:Work,done:string){setError("");setMessage("");setBusy(true);try{await fn();setMessage(done);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  const prefs=state.display;
  return <><PageHead name="settings.json" title="작업실 설정"/>
    <div className="lab-feedback" aria-live="polite">{error&&<p className="lab-error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}</div>
    <div className="lab-settings-grid">
      <section className="lab-card"><h2><ShieldCheck size={18}/> 계정</h2><p className="lab-muted">관리자: {account.email}</p>
        <form className="lab-form" onSubmit={e=>{e.preventDefault();const b=values(e);if(b.password!==b.confirm){setError("새 비밀번호 확인이 일치하지 않아요.");return;}void work(async()=>{await lab("account/password","POST",b);await onLogout();},"비밀번호를 바꿨어요.");}}>
          <Field label="현재 비밀번호"><input name="current" type="password" autoComplete="current-password" required/></Field><Field label="새 비밀번호 (12자 이상)"><input name="password" type="password" autoComplete="new-password" required minLength={12}/></Field><Field label="새 비밀번호 확인"><input name="confirm" type="password" autoComplete="new-password" required minLength={12}/></Field><button className="lab-btn" disabled={busy}>비밀번호 변경</button>
        </form>
      </section>
      <section className="lab-card lab-edit-security"><h2><LockKeyhole size={18}/> 편집 보안</h2><p className="lab-muted">기본은 로그인 세션이 끝날 때까지 잠금이 풀려요. 분 단위로 시간을 제한할 수도 있어요. 로그아웃하거나 코드를 변경하면 다시 잠겨요.</p>
        <form className="lab-form" onSubmit={e=>{e.preventDefault();const b=values(e);void work(async()=>{await lab("account/pin","POST",{...b,attempts:Number(b.attempts),cooldown:Number(b.cooldown),minutes:Number(b.minutes)});await refreshAccount();},"편집 보안을 저장했어요.");}}>
          <Field label="현재 로그인 비밀번호"><input name="current" type="password" autoComplete="current-password" required/></Field><Field label="새 4자리 편집 코드"><input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" required/></Field>
          <div className="lab-edit-duration"><Field label="편집 인증 만료 (분)"><input name="minutes" type="number" min={0} max={1440} defaultValue={account.pin.minutes??0} aria-describedby="lab-edit-duration-hint" required/></Field><small id="lab-edit-duration-hint" className="lab-muted">0분이면 로그인 중 유지돼요.</small></div>
          <div className="lab-formgrid"><Field label="실패 제한 (회)"><input name="attempts" type="number" min={3} max={8} defaultValue={account.pin.attempts} required/></Field><Field label="반복 실패 시 대기 (분)"><input name="cooldown" type="number" min={5} max={60} defaultValue={account.pin.cooldown} required/></Field></div>
          <button className="lab-btn primary" disabled={busy}>편집 보안 저장</button>
        </form>
        <div className="lab-security-footer"><button type="button" className="lab-btn lab-logout" onClick={()=>void work(async()=>{await lab("account/logout","POST");await onLogout();},"")} disabled={busy}><LogOut size={15} aria-hidden="true"/> 로그아웃</button></div>
      </section>
      <section className="lab-card"><h2>화면</h2><form className="lab-form" onSubmit={e=>{e.preventDefault();const v=values(e);const d={...prefs,...v,font:Number(v.font),width:Number(v.width),spacing:Number(v.spacing)} as Display;void work(async()=>{await lab("lab/display","PUT",d);await reload();},"");}}>
        <div className="lab-formgrid"><Field label="글자 크기"><input name="font" type="number" min={13} max={21} defaultValue={prefs.font} required/></Field><Field label="본문 최대 너비"><input name="width" type="number" min={760} max={1440} step={1} defaultValue={prefs.width} required/></Field><Field label="화면 여백"><input name="spacing" type="number" min={16} max={48} defaultValue={prefs.spacing} required/></Field></div>
        <Field label="테마와 색상"><select name="theme" defaultValue={prefs.theme}><option value="paper">크림 종이</option><option value="sage">세이지 노트</option><option value="night">차콜 야간 작업실</option></select></Field>
        <Field label="프로젝트 및 기록 보기"><select name="mode" defaultValue={prefs.mode}><option value="cards">카드형</option><option value="list">목록형</option></select></Field><button className="lab-btn primary" disabled={busy}>화면 설정 저장</button>
      </form></section>
      <section className="lab-card"><h2>데이터와 첨부</h2><p>저장된 기록 {state.records.length}개 · 첨부 원본 {new Set(state.files.map(f=>f.id)).size}개</p><p className="lab-muted">{account.storage?"비공개 파일 보관함 설정됨":"첨부 보관함 연결 전"}{state.pending>0?` · 정리 대기 ${state.pending}개`:""}</p>
        <div className="lab-actions"><a className="lab-btn" href="/api/lab/export" download><Download size={16}/> 기록 내보내기</a>{state.pending>0&&<button className="lab-btn" disabled={busy} onClick={()=>void protect(()=>work(async()=>{await lab("lab/cleanup","POST");await reload();},"사용하지 않는 파일을 정리했어요."))}>대기 파일 정리</button>}</div>
        <p className="lab-muted">기록 내보내기에는 첨부 목록만 포함돼요. 파일은 아래에서 따로 내려받을 수 있어요.</p>
        {[...new Map(state.files.map(f=>[f.id,f])).values()].map(f=><p key={f.id}><a className="lab-link" href={`${fileUrl(f.id)}?download=1`} download>{f.name}</a></p>)}
      </section>
    </div>
  </>;
}
