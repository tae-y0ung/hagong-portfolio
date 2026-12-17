import { useEffect, useRef, type ReactNode, type FormEvent } from "react";
import { X } from "lucide-react";
import { displayDefaults, kinds, statusLabels, type Entry, type Snapshot } from "./lab-model";
import { kindPath } from "./lab-catalog";

export class LabError extends Error { constructor(message:string, public status:number) { super(message); } }
export async function lab<T = {ok:boolean;cleanup?:boolean}>(path:string, method="GET", body?: object): Promise<T> {
  const data = body instanceof FormData ? body : body ? JSON.stringify(body) : undefined;
  const res = await fetch(`/api/${path}`, { method, credentials:"same-origin", headers: { "X-Tiny-Lab":"1", ...(data && typeof data==="string" ? {"Content-Type":"application/json"} : {}) }, body:data });
  const result = await res.json().catch(()=>({}));
  if (!res.ok) throw new LabError(result.error || "연결을 확인하고 다시 시도해 주세요.",res.status);
  return result as T;
}
export const values = (e: FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget));
const localDate = new Intl.DateTimeFormat("sv-SE");
export const dateText = (s:string) => s.includes("T") ? localDate.format(new Date(s)) : s;
export const today = () => new Intl.DateTimeFormat("sv-SE").format(new Date());
export const fileUrl = (id:string) => `/api/lab/file/${id}`;
export const entryPath = (row:Entry) => `${kindPath(row.kind)}/${row.id}`;
export const timeText = (s:string) => new Intl.DateTimeFormat("ko-KR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(s));
export const empty: Snapshot = { records:[], files:[], profile:[], profilePublished:false, display:displayDefaults, pending:0,readmes:{},milestones:[] };

export function Badge({row}:{row:Entry}) {return <span className="lab-badge" data-stage={row.extra.draft?"draft":row.status || row.kind}>{row.extra.draft?"임시 저장":row.status ? statusLabels[row.status] : kinds[row.kind]}</span>;}
export function PageHead({name,title,children}:{name:string;title:string;children?:ReactNode}) {return <header className="lab-page-head"><div><p className="lab-filelabel">{name}</p><h1>{title}</h1></div>{children && <div className="lab-actions">{children}</div>}</header>;}
export function Field({label,children}:{label:string;children:ReactNode}) {return <label className="lab-field"><span>{label}</span>{children}</label>;}
export function Notice({children}:{children:ReactNode}) {return <p className="lab-notice">{children}</p>;}
export function useDraftWarning(dirty:boolean) {
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
}
export function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current; d?.showModal(); return ()=>d?.close();},[]);
  return <dialog className="lab-modal" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}}><header><h2>{title}</h2><button type="button" className="lab-icon" aria-label="닫기" onClick={onClose}><X size={19}/></button></header>{children}</dialog>;
}
