export const labs = {
  deve: { name:"DEVE-LAB", logo:2, intro:"아이디어를 떠올리고, 직접 기획하고, 만들어 보고, 개선하는 공간.", focus:"바이브코딩 · 개인 아이디어 · 앱과 웹사이트 · 개발 기록" },
  envi: { name:"ENVI-LAB", logo:3, intro:"환경공학을 공부하고 연구하며, 실험과 분석을 통해 얻은 지식을 기록하는 공간.", focus:"환경공학 연구 · 논문과 보고서 · 실험과 분석 · 전공 학습" },
  acti: { name:"ACTI-LAB", logo:4, intro:"학교 안팎에서 경험한 다양한 활동과 배움을 기록하는 공간.", focus:"교양 · 대외활동 · 교육과 행사 · 공모전과 수상 · 봉사" },
} as const;
export type Lab = keyof typeof labs;
export const areaKeys = Object.keys(labs) as Lab[];
export const labPath = (lab:Lab) => `/${lab}-lab`;
export const archiveStages = { PLANNED:"예정", "IN PROGRESS":"진행 중", COMPLETED:"완료", "ON HOLD":"보류", ARCHIVED:"보관" };
export const phases = ["PLANNED", "IN PROGRESS", "COMPLETED", "ON HOLD", "ARCHIVED"] as const;
const simple = ["COMPLETED", "ARCHIVED"] as const;
export type Section = readonly [label:string, english:string, hint:string];
const note = (label:string, hint=label):Section => [label,"",hint];
type Field = readonly [key:string, label:string, choices?:readonly string[]];
type Template = { lab:Exclude<Lab,"deve">; slug:string; folder:string; label:string; title:string; category?:string; fields:readonly Field[]; sections:readonly Section[]; states:readonly (keyof typeof archiveStages)[] };
const org = ["institution","소속 기관"] as const;
const host = ["institution","주관 기관"] as const;
const operator = ["operator","운영 기관"] as const;
const place = ["place","장소"] as const;
const role = ["role","담당 역할"] as const;
const hours = ["hours","참여 시간"] as const;
const advisor = ["advisor","지도교수 또는 담당 연구자"] as const;
export const paperVariants = ["논문 작성","논문 리뷰"] as const;
export const awardVariants = ["수상","자격증·수료"] as const;
export const reportTypes = ["전공 수업 보고서","연구실 보고서","현장실습 보고서","실험 보고서","조사 및 분석 보고서","프로젝트 보고서","기타"] as const;
export const templates = {
  research:{lab:"envi",slug:"research",folder:"RESEARCH",label:"연구 주제",title:"연구 제목",category:"연구 분야",states:phases,
    fields:[org,["department","연구실 또는 부서"],advisor,["collaborators","공동 연구자"],["participation","연구 참여 형태"]],
    sections:[["연구 배경","BACKGROUND","기존 연구·관련 기술, 문제와 연구의 필요성"],["연구 목적","OBJECTIVES","최종 목적, 목표, 연구 질문 및 가설"],["연구 내용","RESEARCH CONTENT","주요 내용, 범위 및 대상"],["연구 방법","METHODOLOGY","실험 및 분석 방법, 장비, 조건, 데이터 수집·처리"],["연구 결과","RESULTS","주요 결과, 그래프·표, 해석"],["결론 및 고찰","CONCLUSION & DISCUSSION","의미, 한계, 개선 사항 및 추후 방향"],["참고 자료","REFERENCES","논문, 보고서와 외부 자료"],["연구 기록","RESEARCH LOG","날짜별 진행 내용, 회의, 피드백과 다음 계획"]]},
  paper:{lab:"envi",slug:"papers",folder:"PAPERS",label:"논문",title:"논문 제목",category:"연구 분야",states:phases,fields:[],
    sections:[["초록","ABSTRACT","연구 목적, 방법과 주요 결과"],["서론","INTRODUCTION","문제와 연구의 필요성"],["이론적 배경","THEORETICAL BACKGROUND","관련 이론과 선행 연구"],["연구 방법","MATERIALS & METHODS","재료와 연구 방법"],["결과","RESULTS","관찰과 분석 결과"],["고찰","DISCUSSION","해석과 한계"],["결론","CONCLUSION","주요 결론"],["참고문헌","REFERENCES","인용한 문헌"],["첨부 자료","APPENDIX","추가 자료 및 논문 원문"]]},
  report:{lab:"envi",slug:"reports",folder:"REPORTS",label:"보고서",title:"보고서 제목",states:phases,
    fields:[["subtype","보고서 유형",reportTypes],org,["department","관련 과목 또는 연구실"],advisor,["collaborators","공동 작성자"],["destination","제출 대상"],["submitted","제출일"]],
    sections:[note("작성 배경 및 목적"),note("조사 및 연구 내용"),note("수행 방법"),note("결과 및 분석"),note("결론 및 제언"),note("참고문헌 및 자료"),note("작성 후기 및 회고")]},
  experiment:{lab:"envi",slug:"experiments",folder:"EXPERIMENTS",label:"실험 기록",title:"실험명",states:phases,
    fields:[org,place,["collaborators","담당자 및 공동 실험자"]],
    sections:[note("실험 목적"),note("실험 원리 및 이론적 배경"),note("사용 시약 및 재료","시약명, 화학식, 농도, 제조사, CAS No.(선택)"),note("사용 장비 및 기기"),note("실험 조건","온도, pH, 농도, 반응 시간, 전압·전류 등 필요한 조건"),note("실험 과정"),note("실험 결과","측정값, 표·그래프, 사진 및 원본 데이터"),note("결과 해석 및 고찰"),note("오차 및 개선 사항"),note("다음 실험 계획")]},
  study:{lab:"envi",slug:"study-log",folder:"STUDY LOG",label:"전공 학습",title:"과목명 또는 학습 주제",category:"관련 분야",states:simple,
    fields:[["subtype","학습 유형"],["resources","참고 교재 및 자료"]],sections:[note("학습 목표"),note("핵심 개념"),note("주요 이론 및 공식"),note("개념별 설명 및 정리"),note("계산 문제 및 풀이"),note("헷갈리는 내용 및 질문"),note("추가로 공부할 내용"),note("학습 후기")]},
  course:{lab:"acti",slug:"courses",folder:"COURSES",label:"교양 수업",title:"과목명",states:phases,
    fields:[["subtype","과목 유형"],["term","수강 학기"],org,["teacher","담당 교수"],["credits","학점 (선택)"],["format","수업 방식"]],
    sections:[note("수업 소개 및 목적"),note("주요 학습 내용"),note("기억에 남는 강의 및 주제"),note("과제 및 프로젝트","과제별 이름, 기간, 내용, 수행 방법과 결과물"),note("수업을 통해 배운 점"),note("개인적인 생각 및 회고"),note("첨부 자료")]},
  activity:{lab:"acti",slug:"external-activities",folder:"EXTERNAL ACTIVITIES",label:"대외활동",title:"활동명",states:phases,
    fields:[["subtype","활동 유형"],host,operator,place,["participation","참여 형태"],["team","소속 팀 또는 조직"],role,hours,["format","운영 방식"]],
    sections:[note("활동 소개","목적, 참여 계기와 주관 기관·배경"),note("활동 기간 및 운영 정보","활동 기간, 횟수·시간과 운영 방식"),note("주요 활동 내용","수행 업무·프로젝트와 담당 역할"),note("주요 결과 및 성과","결과물, 평가 또는 수상, 정량적 성과"),note("활동을 통해 배운 점","지식, 기술, 느낀 점 및 성장"),note("증빙 및 첨부 자료","수료증, 활동 확인서, 보고서, 발표 자료, 사진과 링크"),note("회고","좋았던 점, 아쉬웠던 점, 개선 및 활용 가능성")]},
  education:{lab:"acti",slug:"education",folder:"EDUCATION",label:"교육 및 행사",title:"프로그램명",states:phases,
    fields:[["subtype","교육 및 행사 유형",["전문 교육","온라인 강의","특강","포럼","학술대회","세미나","워크숍","컨퍼런스","기타"]],host,operator,place,hours,["format","교육 방식"],["speaker","강연자 또는 담당자 (선택)"]],
    sections:[note("프로그램 소개"),note("참여 목적"),note("주요 교육 및 강연 내용"),note("기억에 남는 내용"),note("새롭게 알게 된 지식"),note("개인적인 생각 및 느낀 점"),note("첨부 자료")]},
  award:{lab:"acti",slug:"awards-certificates",folder:"AWARDS & CERTIFICATES",label:"수상 및 자격증",title:"수상명 또는 자격명",states:simple,fields:[],sections:[note("관련 증빙 자료")]},
  volunteer:{lab:"acti",slug:"volunteering",folder:"VOLUNTEERING",label:"봉사활동",title:"활동명",states:phases,
    fields:[host,place,hours,role,["subtype","봉사 유형"]],sections:[note("참여 목적"),note("주요 활동 내용"),note("수행 업무"),note("활동 결과"),note("느낀 점"),note("봉사활동 인증 자료")]},
} satisfies Record<string,Template>;
export type ArchiveKind = keyof typeof templates;
export type LegacyKind = "idea"|"project"|"log";
export type Kind = LegacyKind | ArchiveKind;
export const isArchive = (kind:string):kind is ArchiveKind => Object.hasOwn(templates,kind);
export const labOf = (kind:Kind):Lab => isArchive(kind) ? templates[kind].lab : "deve";
export const legacyFolders = { idea:{slug:"ideas",folder:"MY IDEAS",label:"아이디어"}, project:{slug:"projects",folder:"PROJECTS",label:"프로젝트"}, log:{slug:"dev-log",folder:"DEV LOG",label:"개발 일지"} };
export const folderOf = (kind:Kind) => isArchive(kind)?templates[kind]:legacyFolders[kind];
export const kindPath = (kind:Kind) => `${labPath(labOf(kind))}/${folderOf(kind).slug}`;
export const allKinds:Kind[] = [...Object.keys(legacyFolders) as LegacyKind[],...Object.keys(templates) as ArchiveKind[]];
export const kindsOf = (lab:Lab) => allKinds.filter(k=>labOf(k)===lab);
export const variants = (kind:Kind):readonly string[] => kind==="paper"?paperVariants:kind==="award"?awardVariants:[];
export function templateFields(kind:ArchiveKind, variant:string, subtype=""):readonly Field[] {
  if(kind==="paper") return variant===paperVariants[1]
    ? [["author","저자"],["year","출판 연도"],["journal","학술지명"],["doi","DOI 또는 논문 링크"],org]
    : [["englishTitle","영문 제목"],["subtype","논문 유형"],org,["department","학과 및 연구실"],advisor,["collaborators","공동 저자"],["journal","학술지 또는 제출처"],["submitted","제출일"],["publication","발표 및 게재 여부"]];
  if(kind==="award") return variant===awardVariants[1]
    ? [["institution","발급 기관"],["validity","유효기간"],["certificate","자격번호 (선택)"],["field","관련 분야"]]
    : [["institution","수여 기관"],["activity","참여 프로젝트 또는 활동"],["rank","수상 등급"],["achievement","수상 내용"]];
  if(kind==="report"&&subtype===reportTypes[2]) return [...templates.report.fields,["placement","실습 기관"],["placementPeriod","실습 기간"],["duties","담당 업무"],["practice","실습 내용"],["comparison","실습 전후 차이점"],["career","향후 진로계획"],["reflection","소감 및 건의사항"]];
  return templates[kind].fields;
}
export function templateSections(kind:ArchiveKind, variant:string, subtype:string):readonly Section[] {
  if(kind==="paper"&&variant===paperVariants[1]) return [note("연구 배경 및 목적"),note("해결하고자 하는 문제"),note("이론 및 핵심 개념"),note("연구 방법"),note("주요 결과"),note("연구의 의의"),note("연구의 한계"),note("개인적인 이해 및 생각"),note("내 연구에 적용할 부분"),note("논문 원문 및 참고 자료","원문 PDF, 그림과 표는 개인 리뷰와 별도로 첨부해요.")];
  if(kind==="report"&&subtype===reportTypes[2]) return [...templates.report.sections,note("현장실습 추가 항목","실습 기관·기간, 담당 업무, 실습 내용, 실습 전후 차이, 진로계획, 소감과 건의")];
  return templates[kind].sections;
}
