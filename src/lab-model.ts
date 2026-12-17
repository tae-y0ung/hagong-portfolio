export const stages = { IDEA: "아이디어", PLANNING: "기획", BUILDING: "개발 중", COMPLETED: "완료", IMPROVING: "개선 중", "ON HOLD": "보류" };
export const sections = [
  ["프로젝트 소개", "OVERVIEW", "목적, 핵심 내용, 한 문장 소개"],
  ["제작 동기", "WHY", "프로젝트를 시작하게 된 계기와 해결하고 싶은 문제"],
  ["아이디어 및 기획", "IDEA & PLAN", "초기 구상, 서비스 구조, 설계와 기획 변경"],
  ["주요 기능", "FEATURES", "주요 기능과 구현 상태, 앞으로 추가할 기능"],
  ["디자인 및 UI/UX", "DESIGN", "화면 구성, 디자인 시안과 변경 과정"],
  ["개발 과정", "BUILD LOG", "사용한 도구, 구현 과정, 오류와 해결 방법"],
  ["결과물", "RESULT", "최종 화면, 실행 주소, GitHub와 시연 자료"],
  ["회고 및 개선 사항", "RETROSPECTIVE", "배운 점, 아쉬웠던 점과 다음 방향"],
] as const;
export const ideaFields = { reason: "떠올린 계기", problem: "해결하고 싶은 문제", features: "예상 기능", links: "참고 자료 및 링크" };
export const logFields = { process: "작업 과정", problem: "발생한 문제", solution: "해결 방법", next: "느낀 점 및 다음 계획" };
import { allKinds, archiveStages, folderOf, type Kind, type Lab } from "./lab-catalog";
export type { Kind } from "./lab-catalog";
export const kinds = Object.fromEntries(allKinds.map(k=>[k,folderOf(k).label])) as Record<Kind,string>;
export const statusLabels = {...stages,...archiveStages};
export type Entry = { seq: number; id: string; kind: Kind; title: string; body: string; category: string; tags: string; extra: Record<string, string>; status: keyof typeof statusLabels | ""; day: string; source: string | null; project: string | null; position: number; created: string; updated: string };
export const blockTypes = { text: "본문", heading: "제목", subheading: "소제목", list: "목록", checklist: "체크리스트", link: "외부 링크", image: "이미지", file: "첨부 파일" };
export type Block = { type: keyof typeof blockTypes; text: string; label?: string; file?: string };
export type Attachment = { id: string; record: string; name: string; mime: string; size: number; caption: string; position: number; cover: number };
export type History = { seq: number; project: string; at: string; note: string };
export type ProfileItem = { label: string; value: string; public: boolean; record?:string };
export type Display = { font: number; width: number; spacing: number; mode: "cards" | "list"; theme: "paper" | "sage" | "night"; sort: "created" | "custom" };
export const displayDefaults: Display = { font: 15, width: 1180, spacing: 32, mode: "cards", theme: "paper", sort: "created" };
export type Snapshot = { records: Entry[]; files: Attachment[]; profile: ProfileItem[]; profilePublished: boolean; display: Display; pending: number; readmes:Partial<Record<Lab,string>>; keywords?:Partial<Record<Lab,string[]>>; milestones:History[] };
export type Details = { sections: { section: number; blocks: Block[] }[]; history: History[] };
export type Account = { configured: boolean; recovery: boolean; storage: boolean; email: string; unlocked: number; pin: { set: boolean; attempts: number; cooldown: number; minutes:number } };
export function hrefOf(text: string) { try { const u = new URL(text); return ["https:", "http:"].includes(u.protocol) ? u.href : undefined; } catch { return undefined; } }
