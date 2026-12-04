// 인생샷 코치 13 — 진짜 카메라처럼 바로 열리는 구도 코치
//  모드(셀카·인물·카페·풍경) → 구도(아래 줄) → 각도(가운데 수평선·십자) → 위치(노란 표시를 흰 점선에) → 초록이면 직접 찰칵
// 얼굴·몸·음식 인식(MediaPipe)은 휴대폰 안에서만 돌고 사진은 밖으로 나가지 않는다.

import { FilesetResolver, FaceLandmarker, PoseLandmarker, ObjectDetector } from "./vendor/vision_bundle.mjs";
import { createBeauty, PRESETS } from "./beauty.js?v=13";

const $ = (s) => document.querySelector(s);
const video = $("#video"), view = $("#view"), overlay = $("#overlay"), ctx = overlay.getContext("2d");
const engine = createBeauty(view);
video.setAttribute("webkit-playsinline", "");
const TEST = location.search.includes("test");

// ---------- 설정 ----------
const DEF = { voice: false, mirror: false, ratio: "3:4", seenCoach: false, preset: "natural", mode: "people", sel: {}, flips: {},
  guides: true, guideOp: 0.7, example: false };
let opts = { ...DEF };
try { Object.assign(opts, JSON.parse(localStorage.getItem("isc2") || "{}")); } catch {}
// 버전 12에서 넘어온 값
if (opts.comp && !opts.sel.people) opts.sel.people = opts.comp;
if (opts.walk === -1 && opts.flips.walk == null) opts.flips.walk = true;
delete opts.comp; delete opts.walk; delete opts.seenHowto;
if (!["3:4", "4:5", "9:16", "1:1"].includes(opts.ratio)) opts.ratio = "3:4";
const saveOpts = () => { try { localStorage.setItem("isc2", JSON.stringify(opts)); } catch {} };
if (!PRESETS[opts.preset]) opts.preset = "natural";
const beauty = () => PRESETS[opts.preset];

// ---------- 모드 ----------
const MODES = {
  selfie: { label: "셀카", cam: "user" },
  people: { label: "인물", cam: "environment" },
  cafe: { label: "카페", cam: "environment" },
  land: { label: "풍경", cam: "environment" },
};
const MODE_KEYS = Object.keys(MODES);

// ---------- 구도 ----------
// kind: selfie / half / full (기본) · bust / body (친구 16가지) · cafe (물건) · land (풍경)
// angle: [가운데값, 허용폭] = 카메라가 바라보는 높이각(+ 위를 봄, − 아래를 봄). horizon 이 있으면 화각으로 계산
// guides: 화면 보조선(0~1). scene: 예시 그림(썸네일·겹쳐 보기)
const T3 = 1 / 3, T6 = 2 / 3;
const CAFE_TIPS = ["창가 자리에서 빛이 옆으로 들어오게 앉아요", "배경은 한 가지 색으로 정리해요", "격자 교차점에 주인공을 놓아요"];

const SELFIE = [
  { id: "selfie", kind: "selfie", name: "기본 셀카", short: "기본", angle: [15, 8], roll: 7, ai: ["face"],
    scene: [{ k: "bust", x: 0.5, eye: 0.36, w: 0.27 }], guides: [], intro: "팔을 쭉 뻗고 위에서 살짝 내려다봐요" },
];

const PEOPLE = [
  { id: "half", kind: "half", name: "기본 상반신", short: "기본 상반신", angle: [0, 6], roll: 3, ai: ["pose"],
    scene: [{ k: "bust", x: 0.5, eye: 0.24, w: 0.2 }], guides: [], intro: "친구 머리부터 허리까지 담아요" },
  { id: "full", kind: "full", name: "기본 전신", short: "기본 전신", angle: [8, 6], roll: 3, ai: ["pose"],
    scene: [{ k: "body", x: 0.5, top: 0.08, feet: 0.94 }], guides: [], intro: "무릎 높이에서 살짝 올려 찍어요" },
  // 16가지 (place = 카루셀 묶음)
  { id: "eyes", kind: "bust", place: "in", short: "눈 삼분할", name: "눈을 위쪽 삼분할에", angle: [0, 6], cx: 0.5, eye: T3, w: [0.17, 0.24],
    guides: [{ t: "line", x1: 0, y1: T3, x2: 1, y2: T3 }],
    intro: "친구 눈이 위쪽 선에 오게 맞춰요", tips: ["눈이 선에 걸리면 안정감 있어 보여요", "턱을 살짝 당기면 더 갸름해 보여요"] },
  { id: "window", kind: "bust", place: "in", short: "창가 옆모습", name: "창가 옆모습", angle: [0, 6], cx: 0.64, eye: 0.34, w: [0.15, 0.21], profile: 1, flip: 1,
    guides: [{ t: "line", x1: 0.08, y1: 0.04, x2: 0.08, y2: 0.96 }, { t: "line", x1: 0.22, y1: 0.04, x2: 0.22, y2: 0.96 }, { t: "line", x1: 0.08, y1: 0.46, x2: 0.22, y2: 0.46, dash: 1 }],
    scene: [{ k: "window", x: 0.04, y: 0.04, w: 0.22, h: 0.92 }],
    intro: "창문을 친구 옆에 두고 창밖을 보게 해요", tips: ["옆에서 들어오는 빛이 얼굴선을 살려요", "창 쪽으로 고개를 살짝 돌려요"] },
  { id: "above", kind: "bust", place: "in", short: "내려다보기", name: "살짝 내려다보기", angle: [-20, 8], cx: 0.5, eye: 0.4, w: [0.17, 0.24],
    angleSub: ["너무 내려다보고 있어요", "조금 더 내려다봐요"],
    guides: [{ t: "arrow", x1: 0.08, y1: 0.06, x2: 0.3, y2: 0.26 }],
    intro: "친구는 앉고 나는 서서 살짝 내려다봐요", tips: ["친구가 렌즈를 올려다보면 눈이 커 보여요", "턱을 살짝 당겨요"] },
  { id: "hands", kind: "bust", place: "in", short: "얼굴과 손", name: "얼굴과 손 함께", angle: [0, 6], cx: 0.5, eye: 0.36, w: [0.28, 0.36],
    guides: [{ t: "rect", x: 0.58, y: 0.45, w: 0.24, h: 0.15, dash: 1 }],
    scene: [{ k: "mug", x: 0.7, y: 0.525, s: 0.16 }],
    intro: "컵이나 손을 턱 옆에 들어요", tips: ["컵은 턱 높이쯤에 들어요", "손가락은 힘을 빼고 부드럽게"] },
  { id: "glass", kind: "bust", place: "in", short: "유리창 반영", name: "유리창 반영", angle: [0, 6], cx: 0.32, eye: 0.36, w: [0.15, 0.21], profile: 1, flip: 1,
    guides: [{ t: "line", x1: 0.5, y1: 0.03, x2: 0.5, y2: 0.97 }],
    scene: [{ k: "bust", x: 0.72, eye: 0.38, w: 0.15, ghost: 1 }],
    intro: "유리에 비친 얼굴이 옆에 오게 비스듬히 서요", tips: ["비친 얼굴은 선 반대쪽에 오게 해요", "유리에 바짝 붙지 말고 비스듬히"] },
  { id: "margin", kind: "body", place: "road", short: "위아래 여백", name: "전신과 위아래 여백", angle: [2, 6], cx: [0.5], head: [0.1, 0.16], feet: [0.84, 0.9], h: [0.68, 0.8],
    guides: [{ t: "line", x1: 0.06, y1: 0.08, x2: 0.94, y2: 0.08, dash: 1 }, { t: "line", x1: 0.06, y1: 0.92, x2: 0.94, y2: 0.92, dash: 1 }],
    intro: "머리 위와 발 아래를 조금씩 비워요", tips: ["발 아래 여백이 있으면 답답하지 않아요", "한쪽 다리를 살짝 앞으로 내밀어요"] },
  { id: "road", kind: "body", place: "road", short: "나무길", name: "나무길 중앙 배치", angle: [0, 5], cx: [0.5], feet: [0.8, 0.88], h: [0.4, 0.55],
    guides: [{ t: "line", x1: 0, y1: 1, x2: 0.5, y2: 0.5 }, { t: "line", x1: 1, y1: 1, x2: 0.5, y2: 0.5 }, { t: "line", x1: 0.5, y1: 0.04, x2: 0.5, y2: 0.96, dash: 1 }],
    scene: [{ k: "road", vx: 0.5, vy: 0.5 }],
    intro: "길이 화면 가운데로 모이게 서요", tips: ["길 한가운데에 서면 깊이가 살아요", "폰을 똑바로 세우면 길이 가운데로 모여요"] },
  { id: "waist", kind: "body", place: "road", short: "허리 높이", name: "허리 높이 전신", angle: [0, 5], cx: [0.5], feet: [0.9, 0.97], h: [0.62, 0.86],
    angleSub: ["폰을 똑바로 세워요", "폰을 똑바로 세워요"],
    guides: [{ t: "line", x1: 0.04, y1: 0.52, x2: 0.96, y2: 0.52, dash: 1 }],
    intro: "폰을 친구 허리 높이까지 내려요", tips: ["폰을 허리 높이에 두면 몸이 자연스러워요", "발끝이 잘리지 않게 해요"] },
  { id: "walk", kind: "body", place: "road", short: "걷는 여백", name: "걷는 쪽에 여백", angle: [2, 6], cx: [0.34], head: [0.1, 0.2], feet: [0.86, 0.95], h: [0.66, 0.85], flip: 1, flipName: "걷는 방향",
    guides: [{ t: "arrow", x1: 0.5, y1: 0.56, x2: 0.82, y2: 0.56 }],
    intro: "걷는 방향 앞쪽을 비워요", tips: ["걷는 중에 연속으로 여러 장 찍어요", "발이 앞으로 나갈 때가 예뻐요"] },
  { id: "lookback", kind: "bust", place: "road", short: "뒤돌아보기", name: "뒤돌아보는 순간", angle: [0, 6], cx: 0.38, eye: 0.34, w: [0.15, 0.21], flip: 1,
    guides: [{ t: "carrow", x1: 0.62, y1: 0.16, qx: 0.44, qy: 0.06, x2: 0.26, y2: 0.18 }],
    intro: "앞으로 걷다가 고개만 돌려 봐요", tips: ["연속으로 여러 장 찍어요", "어깨는 앞, 얼굴만 이쪽으로"] },
  { id: "seated", kind: "body", place: "road", short: "앉은 삼각형", name: "앉은 삼각형 구도", angle: [0, 6], cx: [0.5], head: [0.18, 0.3], feet: [0.85, 0.95], h: [0.55, 0.75], seated: 1,
    guides: [{ t: "poly", pts: [[0.5, 0.2], [0.22, 0.92], [0.78, 0.92]], dash: 1 }],
    intro: "무릎을 세우고 앉으면 삼각형이 생겨요", tips: ["앉은 친구 가슴 높이에서 찍어요", "손은 무릎 위에 가볍게 올려요"] },
  { id: "leaf", kind: "bust", place: "road", short: "잎사귀 전경", name: "잎사귀를 전경에", angle: [0, 6], cx: 0.62, eye: 0.34, w: [0.16, 0.23], flip: 1,
    guides: [{ t: "curve", x1: 0, y1: 0.6, qx: 0.3, qy: 0.66, x2: 0.36, y2: 1 }, { t: "curve", x1: 0, y1: 0.78, qx: 0.12, qy: 0.82, x2: 0.16, y2: 1, dash: 1 }],
    scene: [{ k: "leaf" }],
    intro: "렌즈 바로 앞에 잎을 살짝 걸쳐요", tips: ["잎은 흐리게, 친구 얼굴은 또렷하게", "잎이 얼굴을 가리지 않게 해요"] },
  { id: "door", kind: "body", place: "bldg", short: "문틀", name: "문틀 속 인물", angle: [0, 5], roll: 2, cx: [0.5], feet: [0.8, 0.9], h: [0.45, 0.6],
    angleSub: ["세로 선이 곧게 서도록", "세로 선이 곧게 서도록"],
    guides: [{ t: "rect", x: 0.19, y: 0.13, w: 0.62, h: 0.74 }],
    scene: [{ k: "door", x: 0.19, y: 0.13, w: 0.62, h: 0.74 }],
    intro: "문이나 창틀 안에 친구를 세워요", tips: ["문틀이 화면 끝과 나란하게 맞춰요", "친구는 문틀 가운데에"] },
  { id: "stairs", kind: "body", place: "bldg", short: "계단 대각선", name: "계단의 대각선", angle: [0, 8], cx: [0.6], feet: [0.76, 0.9], h: [0.35, 0.55], flip: 1,
    // 대각선이 친구 발(가로 0.6, 높이 0.83) 근처를 지나간다
    guides: [{ t: "line", x1: 0.02, y1: 0.994, x2: 0.98, y2: 0.706 }],
    scene: [{ k: "stairs", x1: 0.02, y1: 0.994, x2: 0.98, y2: 0.706 }],
    intro: "계단 선이 대각선으로 지나가게 잡아요", tips: ["대각선 위 한 계단에 세워요", "계단에 걸터앉아도 좋아요"] },
  { id: "scenery", kind: "body", place: "sea", short: "작은 인물", name: "풍경 속 작은 인물", horizon: T6, tol: 5, cx: [0.33, 0.67], feet: [0.7, 0.9], h: [0.12, 0.28], loose: 1,
    guides: [{ t: "line", x1: 0, y1: T6, x2: 1, y2: T6 }],
    scene: [{ k: "sea", y: T6 }, { k: "hills", y: T6 }],
    intro: "풍경을 넓게, 친구는 작게", tips: ["한두 걸음이 아니라 많이 뒤로 가요", "지평선이 기울지 않게 해요"] },
  { id: "sunset", kind: "body", place: "sea", short: "노을", name: "노을 실루엣", horizon: 0.7, tol: 5, cx: [0.5, 0.33, 0.67], cxTol: 0.06, feet: [0.74, 0.92], h: [0.35, 0.6], loose: 1,
    guides: [{ t: "line", x1: 0, y1: 0.7, x2: 1, y2: 0.7 }],
    scene: [{ k: "sea", y: 0.7 }, { k: "sun", x: 0.68, y: 0.62, r: 0.09 }],
    intro: "해를 등진 친구를 어둡게, 하늘을 밝게", tips: ["친구 몸에 해를 살짝 걸쳐 보세요", "옆모습이면 실루엣이 더 또렷해요"] },
];
const PLACES = { in: "카페·실내", road: "길·공원", bldg: "계단·건물", sea: "바다·노을" };
// 카루셀 순서: 기본 2개 → 장소별
PEOPLE.sort((a, b) => (a.place ? Object.keys(PLACES).indexOf(a.place) + 1 : 0) - (b.place ? Object.keys(PLACES).indexOf(b.place) + 1 : 0));
// 원래 번호(1~16) 유지
["eyes", "window", "margin", "road", "waist", "above", "walk", "lookback", "seated", "leaf", "door", "stairs", "scenery", "hands", "sunset", "glass"]
  .forEach((id, i) => (PEOPLE.find((c) => c.id === id).no = i + 1));

// 카페: 사진가들이 공개한 음식·카페 구도 팁을 참고 (그림은 직접 그린 선 그림)
const CAFE = [
  { id: "c-basic", kind: "cafe", short: "기본", name: "주인공 하나", angle: [-50, 6], roll: 4, grid: 1, fit: "nearest",
    pts: [[0.5, 0.5], [T3, T3], [T6, T3], [T3, T6], [T6, T6]], size: [0.15, 0.45], guides: [],
    scene: [{ k: "cup", x: T6, y: T6, s: 0.3 }], intro: "컵이나 디저트를 격자 교차점에 놓아요", tips: CAFE_TIPS },
  { id: "c-center", kind: "cafe", short: "가운데", name: "가운데 1/9", angle: [-50, 6], roll: 4, grid: 1, fit: "points",
    pts: [[0.5, 0.5]], size: [0.22, 0.45], guides: [{ t: "rect", x: T3, y: T3, w: T3, h: T3, dash: 1 }],
    scene: [{ k: "plate", x: 0.5, y: 0.5, s: 0.36 }], intro: "주인공 하나를 가운데 칸에 꽉 차게", tips: ["가운데 칸을 꽉 채우면 주인공이 또렷해요", ...CAFE_TIPS] },
  { id: "c-corner", kind: "cafe", short: "1/3 코너", name: "1/3 코너", angle: [-50, 6], roll: 4, grid: 1, fit: "corner",
    pts: [[T3, T6], [T6, T6]], alt: [[T3, T3], [T6, T3], [T3, T6], [T6, T6]], size: [0.14, 0.34], guides: [],
    scene: [{ k: "cup", x: T3, y: T6, s: 0.24 }, { k: "cake", x: T6, y: T6, s: 0.26 }], intro: "두 가지를 아래 교차점에 하나씩 놓아요",
    tips: ["하나만 있으면 교차점 하나에 놓아요", ...CAFE_TIPS] },
  { id: "c-tri", kind: "cafe", short: "삼각형", name: "삼각형", angle: [-50, 6], roll: 4, fit: "points",
    pts: [[0.5, 0.34], [0.3, 0.68], [0.7, 0.68]], size: [0.12, 0.3], guides: [{ t: "poly", pts: [[0.5, 0.34], [0.3, 0.68], [0.7, 0.68]], dash: 1 }],
    scene: [{ k: "cup", x: 0.5, y: 0.34, s: 0.2 }, { k: "cake", x: 0.3, y: 0.68, s: 0.22 }, { k: "plate", x: 0.7, y: 0.68, s: 0.24 }],
    intro: "세 가지를 삼각형 꼭짓점에 놓아요", tips: ["큰 것은 앞에, 작은 것은 뒤에", ...CAFE_TIPS] },
  { id: "c-l", kind: "cafe", short: "L자", name: "L자", angle: [-50, 6], roll: 4, fit: "points", flip: 1,
    pts: [[0.3, 0.34, "drink"], [0.66, 0.72, "food"]], size: [0.14, 0.36], guides: [{ t: "pl", pts: [[0.3, 0.12], [0.3, 0.72], [0.9, 0.72]], dash: 1 }],
    scene: [{ k: "glass", x: 0.3, y: 0.34, s: 0.2 }, { k: "cake", x: 0.66, y: 0.72, s: 0.26 }],
    intro: "음료는 위, 디저트는 오른쪽 아래로", tips: ["음료와 디저트가 L자 선 위에 오게", ...CAFE_TIPS] },
  { id: "c-rect", kind: "cafe", short: "사각형", name: "사각형", angle: [-50, 6], roll: 4, fit: "rect",
    rect: { x: 0.14, y: 0.24, w: 0.72, h: 0.52 }, guides: [{ t: "rect", x: 0.14, y: 0.24, w: 0.72, h: 0.52, dash: 1 }],
    scene: [{ k: "plate", x: 0.34, y: 0.4, s: 0.26 }, { k: "plate", x: 0.66, y: 0.4, s: 0.26 }, { k: "cup", x: 0.36, y: 0.64, s: 0.2 }, { k: "cake", x: 0.66, y: 0.64, s: 0.22 }],
    intro: "음식들을 가운데 네모 안에 모아요", tips: ["여러 접시는 네모 안에 빈틈없이", ...CAFE_TIPS] },
  { id: "c-foryou", kind: "cafe", short: "포유", name: "포유", angle: [-20, 8], roll: 4, fit: "points", ai: ["object", "pose"],
    pts: [[0.5, 0.76, "food"]], size: [0.26, 0.6], person: { x: 0.5, y: 0.3 },
    guides: [{ t: "ov", x: 0.5, y: 0.3, rx: 0.09, ry: 0.07, dash: 1 }],
    scene: [{ k: "bust", x: 0.5, eye: 0.28, w: 0.13 }, { k: "cake", x: 0.5, y: 0.76, s: 0.4 }],
    intro: "음식은 앞에 크게, 친구는 뒤에 작게", tips: ["친구는 음식 바로 뒤에 앉아요", "음식에 초점을 맞추려면 화면을 눌러요"] },
  { id: "c-edge", kind: "cafe", short: "모서리", name: "테이블 모서리 소실점", angle: [-40, 7], roll: 4, fit: "points", flip: 1,
    pts: [[0.66, 0.38]], size: [0.14, 0.34], guides: [{ t: "line", x1: 0.02, y1: 0.98, x2: 0.6, y2: 0.44 }],
    scene: [{ k: "table" }, { k: "cup", x: 0.66, y: 0.38, s: 0.22 }],
    intro: "테이블 모서리 선 끝에 주인공을 놓아요", tips: ["테이블 모서리가 대각선이 되게 비스듬히 앉아요", ...CAFE_TIPS] },
  { id: "c-top", kind: "cafe", short: "항공샷", name: "항공샷", angle: [-82, 8], roll: 5, grid: 1, fit: "points",
    pts: [[0.5, 0.5]], size: [0.25, 0.6], guides: [],
    scene: [{ k: "tplate", x: 0.5, y: 0.52, s: 0.46 }, { k: "tcup", x: 0.8, y: 0.2, s: 0.2 }],
    intro: "폰을 테이블과 나란하게 들고 위에서 찍어요", tips: ["내 그림자가 음식에 지지 않게 해요", ...CAFE_TIPS] },
];

const LAND = [
  { id: "l-basic", kind: "land", short: "기본", name: "수평 맞추기", angle: [0, 6], roll: 2, grid: 1, guides: [],
    scene: [{ k: "sea", y: 0.5 }, { k: "hills", y: 0.5 }], intro: "수평선이 기울지 않게 맞춰요", tips: ["수평선은 가운데보다 위나 아래 선이 좋아요"] },
  { id: "l-sky", kind: "land", short: "하늘 넓게", name: "하늘 넓게 (수평선 아래 1/3)", horizon: T6, tol: 4, roll: 2, grid: 1,
    guides: [{ t: "line", x1: 0, y1: T6, x2: 1, y2: T6 }], scene: [{ k: "sea", y: T6 }, { k: "sun", x: 0.3, y: 0.3, r: 0.07 }],
    intro: "수평선을 아래 선에 맞추면 하늘이 넓어져요", tips: ["하늘이 예쁜 날에 좋아요"] },
  { id: "l-ground", kind: "land", short: "땅 넓게", name: "땅 넓게 (수평선 위 1/3)", horizon: T3, tol: 4, roll: 2, grid: 1,
    guides: [{ t: "line", x1: 0, y1: T3, x2: 1, y2: T3 }], scene: [{ k: "sea", y: T3 }, { k: "hills", y: T3 }],
    intro: "수평선을 위 선에 맞추면 바다·들판이 넓어져요", tips: ["앞쪽에 바위나 꽃이 있으면 더 좋아요"] },
  { id: "l-t", kind: "land", short: "T자", name: "T자 구도", horizon: T6, tol: 4, roll: 2, ai: ["pose"], loose: 1,
    cx: [0.5], feet: [0.62, 0.8], h: [0.06, 0.3], feetOptional: 1,
    guides: [{ t: "line", x1: 0, y1: T6, x2: 1, y2: T6 }, { t: "line", x1: 0.5, y1: 0.36, x2: 0.5, y2: T6, dash: 1 }],
    scene: [{ k: "sea", y: T6 }, { k: "body", x: 0.5, top: 0.5, feet: 0.69 }],
    intro: "수평선 가운데에 친구를 작게 세워요", tips: ["친구가 수평선 위에 서 있는 것처럼"] },
  { id: "l-frame", kind: "land", short: "프레임", name: "프레임", angle: [0, 6], roll: 2,
    guides: [{ t: "rect", x: 0.16, y: 0.18, w: 0.68, h: 0.64 }], scene: [{ k: "frame", x: 0.16, y: 0.18, w: 0.68, h: 0.64 }, { k: "hills", y: 0.6 }],
    intro: "창문·문·나무 사이로 풍경을 담아요", tips: ["테두리는 어둡게, 안쪽 풍경은 밝게"] },
  { id: "l-vp", kind: "land", short: "소실점", name: "소실점", angle: [0, 5], roll: 2,
    guides: [{ t: "line", x1: 0, y1: 1, x2: 0.5, y2: 0.5 }, { t: "line", x1: 1, y1: 1, x2: 0.5, y2: 0.5 }, { t: "line", x1: 0, y1: 0, x2: 0.5, y2: 0.5, dash: 1 }, { t: "line", x1: 1, y1: 0, x2: 0.5, y2: 0.5, dash: 1 }],
    scene: [{ k: "road", vx: 0.5, vy: 0.5 }], intro: "길이나 다리 선이 가운데로 모이게 서요", tips: ["길 한가운데에 서서 똑바로 찍어요"] },
  { id: "l-vert", kind: "land", short: "수직", name: "수직 맞추기", angle: [0, 3], roll: 1.5,
    guides: [0.2, 0.4, 0.6, 0.8].map((x) => ({ t: "line", x1: x, y1: 0.03, x2: x, y2: 0.97, dash: 1 })),
    scene: [{ k: "bldg" }], intro: "건물 세로선이 화면 끝과 나란하게", tips: ["폰을 똑바로 세워야 건물이 기울지 않아요"] },
];

const ITEMS = { selfie: SELFIE, people: PEOPLE, cafe: CAFE, land: LAND };
const ITEM = {};
for (const m of MODE_KEYS) for (const it of ITEMS[m]) { it.mode = m; it.ai ||= it.kind === "bust" || it.kind === "body" ? ["pose"] : it.kind === "cafe" ? ["object"] : []; ITEM[it.id] = it; }

// ---------- 상태 ----------
let mode = MODES[opts.mode] ? opts.mode : "people";
let item = null, facing = "user", stream = null, camGen = 0;
let vision = null; const lm = {}, lmP = {}, lmFail = {}, lmErr = {}, res = {}, lastDet = {}, seenAt = {};
let orient = null;
let needPerm = typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function";
let box = { x: 0, y: 0, w: 0, h: 0 };
let st = { angle: false, pos: false, tip: "" }, wasReady = false;
let shots = [], current = null, saving = false, capturing = false;
let shownMain = "", cand = "", candAt = 0, lastSpoken = "", lastSpeakAt = 0;
let live = null, target = null, itemAt = 0, introUntil = 0, shortSince = 0;
let zoomLevels = [], zoomNow = 1, camError = false;
let drawnLabels = [];
const ema = {};
const sm = (k, v, a = 0.35) => (ema[k] = ema[k] == null ? v : ema[k] + a * (v - ema[k]));
const ratio = () => { const [a, b] = opts.ratio.split(":").map(Number); return a / b; };
const mirrored = () => facing === "user";
const M = (x) => (mirrored() ? 1 - x : x); // 화면에 보이는 좌우
const flipped = () => !!(item && item.flip && opts.flips[item.id]);
const fx = (x) => (flipped() ? 1 - x : x);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 세로 화각: 1x 렌즈, 3:4 세로 사진 기준 약 65°. 사진 비율과 배율에 맞춰 줄인다.
function tanHalfV() {
  const r = ratio(), hf = r <= 0.75 ? 1 : 0.75 / r;
  return (Math.tan((32.5 * Math.PI) / 180) * hf) / (zoomNow || 1);
}
// 수평선을 사진 높이 y(0=위, 1=아래)에 두려면 뒷카메라가 올려봐야 하는 각도(°)
const horizonTilt = (y) => (Math.atan((y - 0.5) * 2 * tanHalfV()) * 180) / Math.PI;
const angleOf = (it) => (it.horizon != null ? [horizonTilt(it.horizon), it.tol || 4] : it.angle);

// ---------- 시작 (첫 터치에서 소리·기울기 권한) ----------
async function prep() {
  unlockAudio();
  if (opts.voice) unlockVoice();
  if (needPerm) {
    needPerm = false;
    let r = "denied";
    try { r = await DeviceOrientationEvent.requestPermission(); } catch {}
    if (r !== "granted") toast("기울기 권한이 없어 각도 안내 없이 진행해요");
  }
}
for (const ev of ["click", "touchend"]) document.addEventListener(ev, () => { prep(); }, { capture: true });

// ---------- 그림 (썸네일·예시) ----------
// pal: 색. 썸네일은 회색 실루엣 + 흰 선, 예시는 흰색 반투명 실루엣
const PAL_TH = { bg: "#1c1c1e", fig: "#5a5a5f", dk: "#38383b", tb: "#2a2a2d", acc: "#ffffff" };
const PAL_EX = { bg: "none", fig: "rgba(255,255,255,.6)", dk: "rgba(255,255,255,.3)", tb: "rgba(255,255,255,.16)", acc: "none" };
function figOf(it) {
  const s = (it.scene || []).slice();
  if (it.kind === "bust") s.push({ k: "bust", x: it.cx, eye: it.eye, w: (it.w[0] + it.w[1]) / 2 });
  if (it.kind === "body") {
    const fm = (it.feet[0] + it.feet[1]) / 2, hm = (it.h[0] + it.h[1]) / 2, top = it.head ? (it.head[0] + it.head[1]) / 2 : fm - hm;
    s.push({ k: it.seated ? "seated" : "body", x: it.cx[0], top, feet: fm });
  }
  return s;
}
function sceneSvg(it, W, H, pal, withGuides, flip) {
  const X = (x) => +((flip ? 1 - x : x) * W).toFixed(1), Y = (y) => +(y * H).toFixed(1), S = (s) => s * W;
  const F = `fill="${pal.fig}"`, D = `fill="${pal.dk}"`, ST = (w) => `fill="none" stroke="${pal.fig}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
  const parts = figOf(it).map((p) => {
    switch (p.k) {
      case "bust": {
        const cx = X(p.x), rx = S(p.w) / 2, ry = rx * 1.3, cy = p.eye * H + ry * 0.2, ny = cy + ry * 0.95;
        const fill = p.ghost ? D : F;
        return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${fill}/><path d="M${cx - rx * 3.2} ${H + 2}C${cx - rx * 3} ${ny + ry * 0.9} ${cx - rx * 1.6} ${ny + ry * 0.35} ${cx - rx * 0.45} ${ny - ry * 0.1}H${cx + rx * 0.45}C${cx + rx * 1.6} ${ny + ry * 0.35} ${cx + rx * 3} ${ny + ry * 0.9} ${cx + rx * 3.2} ${H + 2}Z" ${fill}/>`;
      }
      case "body": case "seated": {
        const cx = X(p.x), top = p.top * H, fy = p.feet * H, hp = fy - top, r = hp * 0.075, sw = Math.max(1.4, hp * 0.085);
        if (p.k === "seated") return `<circle cx="${cx - hp * 0.04}" cy="${top + r}" r="${r}" ${F}/><path d="M${cx - hp * 0.06} ${top + r * 2.4}L${cx - hp * 0.14} ${fy - hp * 0.1}L${cx + hp * 0.16} ${top + hp * 0.5}L${cx + hp * 0.26} ${fy}M${cx - hp * 0.06} ${top + r * 2.8}L${cx + hp * 0.12} ${top + hp * 0.48}" ${ST(sw)}/>`;
        return `<circle cx="${cx}" cy="${top + r}" r="${r}" ${F}/><path d="M${cx - hp * 0.1} ${top + r * 2.5}h${hp * 0.2}l${-hp * 0.02} ${hp * 0.34}h${-hp * 0.16}z" ${F}/><path d="M${cx - hp * 0.045} ${top + hp * 0.56}L${cx - hp * 0.06} ${fy - sw / 2}M${cx + hp * 0.045} ${top + hp * 0.56}L${cx + hp * 0.07} ${fy - sw / 2}" ${ST(sw)}/>`;
      }
      case "cup": { // 비스듬히 본 커피잔
        const x = X(p.x), y = Y(p.y), w = S(p.s);
        return `<ellipse cx="${x}" cy="${y + w * 0.3}" rx="${w * 0.62}" ry="${w * 0.2}" ${D}/><path d="M${x - w * 0.4} ${y - w * 0.18}L${x - w * 0.3} ${y + w * 0.3}H${x + w * 0.3}L${x + w * 0.4} ${y - w * 0.18}Z" ${F}/><ellipse cx="${x}" cy="${y - w * 0.18}" rx="${w * 0.4}" ry="${w * 0.13}" ${D}/><path d="M${x + w * 0.38} ${y - w * 0.08}c${w * 0.22} 0 ${w * 0.22} ${w * 0.26} ${-w * 0.03} ${w * 0.28}" ${ST(Math.max(1, w * 0.07))}/>`;
      }
      case "glass": {
        const x = X(p.x), y = Y(p.y), w = S(p.s);
        return `<path d="M${x - w * 0.3} ${y - w * 0.55}L${x - w * 0.24} ${y + w * 0.5}H${x + w * 0.24}L${x + w * 0.3} ${y - w * 0.55}Z" ${F}/><ellipse cx="${x}" cy="${y - w * 0.55}" rx="${w * 0.3}" ry="${w * 0.09}" ${D}/><path d="M${x + w * 0.05} ${y - w * 0.5}L${x + w * 0.22} ${y - w * 0.95}" ${ST(Math.max(1, w * 0.05))}/>`;
      }
      case "cake": { // 조각 케이크
        const x = X(p.x), y = Y(p.y), w = S(p.s), d = w * 0.28, sg = flip ? -1 : 1;
        const a = [x - sg * w * 0.46, y + w * 0.02], b = [x + sg * w * 0.14, y - w * 0.26], c = [x + sg * w * 0.48, y - w * 0.06];
        return `<ellipse cx="${x}" cy="${y + w * 0.2}" rx="${w * 0.6}" ry="${w * 0.2}" ${D}/><path d="M${a[0]} ${a[1]}L${c[0]} ${c[1]}V${c[1] + d}L${a[0]} ${a[1] + d}Z" ${F}/><path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}L${c[0]} ${c[1]}Z" ${D}/>`;
      }
      case "plate": {
        const x = X(p.x), y = Y(p.y), w = S(p.s);
        return `<ellipse cx="${x}" cy="${y}" rx="${w / 2}" ry="${w * 0.3}" ${D}/><ellipse cx="${x}" cy="${y - w * 0.04}" rx="${w * 0.3}" ry="${w * 0.16}" ${F}/>`;
      }
      case "tplate": { const x = X(p.x), y = Y(p.y), w = S(p.s); return `<circle cx="${x}" cy="${y}" r="${w / 2}" ${D}/><circle cx="${x}" cy="${y}" r="${w * 0.3}" ${F}/>`; }
      case "tcup": { const x = X(p.x), y = Y(p.y), w = S(p.s); return `<circle cx="${x}" cy="${y}" r="${w / 2}" ${F}/><circle cx="${x}" cy="${y}" r="${w * 0.34}" ${D}/><path d="M${x + w * 0.5} ${y}h${w * 0.22}" ${ST(Math.max(1.2, w * 0.12))}/>`; }
      case "mug": { const x = X(p.x), y = Y(p.y), w = S(p.s); return `<rect x="${x - w * 0.35}" y="${y - w * 0.45}" width="${w * 0.7}" height="${w * 0.9}" rx="${w * 0.1}" ${F}/><path d="M${x + w * 0.35} ${y - w * 0.2}c${w * 0.25} 0 ${w * 0.25} ${w * 0.35} 0 ${w * 0.35}" ${ST(Math.max(1, w * 0.08))}/>`; }
      case "sea": return `<rect x="0" y="${Y(p.y)}" width="${W}" height="${H - Y(p.y)}" fill="${pal.tb}"/>`;
      case "hills": { const y = Y(p.y); return `<path d="M0 ${y}L${W * 0.18} ${y - H * 0.08}L${W * 0.34} ${y - H * 0.03}L${W * 0.52} ${y - H * 0.11}L${W * 0.74} ${y - H * 0.02}L${W * 0.88} ${y - H * 0.06}L${W} ${y}Z" ${D}/>`; }
      case "sun": return `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${S(p.r)}" ${D}/>`;
      case "road": { const vx = X(p.vx), vy = Y(p.vy); return `<path d="M${W * 0.22} ${H}L${vx} ${vy}L${W * 0.78} ${H}Z" fill="${pal.tb}"/><path d="M${W * 0.06} ${H * 0.98}V${H * 0.3}M${W * 0.2} ${H * 0.86}V${H * 0.4}M${W * 0.94} ${H * 0.98}V${H * 0.3}M${W * 0.8} ${H * 0.86}V${H * 0.4}" ${ST(Math.max(1.2, W * 0.02))}/>`; }
      case "window": { const x = X(p.x), x2 = X(p.x + p.w); return `<rect x="${Math.min(x, x2)}" y="${Y(p.y)}" width="${Math.abs(x2 - x)}" height="${p.h * H}" fill="${pal.tb}"/>`; }
      case "door": case "frame": { const x = X(p.x), x2 = X(p.x + p.w), t = W * 0.06; return `<path d="M0 0H${W}V${H}H0Z M${Math.min(x, x2)} ${Y(p.y)}V${Y(p.y + p.h)}H${Math.max(x, x2)}V${Y(p.y)}Z" fill="${pal.tb}" fill-rule="evenodd"/>` + (p.k === "door" ? `<rect x="${Math.min(x, x2) - t / 2}" y="${Y(p.y) - t / 2}" width="${Math.abs(x2 - x) + t}" height="${p.h * H + t}" fill="none" stroke="${pal.dk}" stroke-width="${t / 2}"/>` : ""); }
      case "stairs": { // 대각선을 따라 계단
        const n = 7; let d = `M${X(p.x1)} ${Y(p.y1)}`;
        for (let i = 1; i <= n; i++) { const xa = X(p.x1 + ((p.x2 - p.x1) * i) / n), ya = Y(p.y1 + ((p.y2 - p.y1) * i) / n); d += `V${ya}H${xa}`; }
        return `<path d="${d}V${H}H${X(p.x1)}Z" fill="${pal.tb}"/>`;
      }
      case "leaf": return `<ellipse cx="${X(0.08)}" cy="${Y(0.86)}" rx="${W * 0.2}" ry="${W * 0.07}" transform="rotate(${flip ? 35 : -35} ${X(0.08)} ${Y(0.86)})" ${D}/><ellipse cx="${X(0.2)}" cy="${Y(0.96)}" rx="${W * 0.16}" ry="${W * 0.055}" transform="rotate(${flip ? 15 : -15} ${X(0.2)} ${Y(0.96)})" ${D}/>`;
      case "table": return `<path d="M${X(0.02)} ${H}L${X(0.6)} ${Y(0.44)}L${X(1.4)} ${Y(0.6)}L${X(1.4)} ${H}Z" fill="${pal.tb}"/>`;
      case "bldg": return [[0.04, 0.3, 0.16], [0.24, 0.14, 0.14], [0.42, 0.38, 0.16], [0.62, 0.22, 0.14], [0.8, 0.34, 0.16]].map(([x, y, w]) => `<rect x="${X(x)}" y="${Y(y)}" width="${S(w)}" height="${H - Y(y)}" ${D}/>`).join("");
      default: return "";
    }
  }).join("");
  const acc = withGuides ? guideSvg(it, W, H, X, Y, pal) : "";
  const bg = pal.bg === "none" ? "" : `<rect width="${W}" height="${H}" fill="${pal.bg}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${bg}${parts}${acc}</svg>`;
}
function guideSvg(it, W, H, X, Y, pal) {
  const g0 = [];
  if (it.grid) for (const v of [T3, T6]) g0.push({ t: "line", x1: v, y1: 0, x2: v, y2: 1, faint: 1 }, { t: "line", x1: 0, y1: v, x2: 1, y2: v, faint: 1 });
  const pts = (it.pts || []).map((p) => ({ t: "pt", x: p[0], y: p[1] }));
  return `<g fill="none" stroke="${pal.acc}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">` + [...g0, ...it.guides, ...pts].map((g) => {
    const d = g.dash ? ' stroke-dasharray="3 2.4"' : "", o = g.faint ? ' stroke-opacity=".3"' : "";
    if (g.t === "line") return `<path d="M${X(g.x1)} ${Y(g.y1)}L${X(g.x2)} ${Y(g.y2)}"${d}${o}/>`;
    if (g.t === "arrow" || g.t === "carrow") {
      const sx = g.t === "carrow" ? X(g.qx) : X(g.x1), sy = g.t === "carrow" ? Y(g.qy) : Y(g.y1);
      const a = Math.atan2(Y(g.y2) - sy, X(g.x2) - sx), x = X(g.x2), y = Y(g.y2), L = 4.5;
      const body = g.t === "carrow" ? `M${X(g.x1)} ${Y(g.y1)}Q${X(g.qx)} ${Y(g.qy)} ${x} ${y}` : `M${X(g.x1)} ${Y(g.y1)}L${x} ${y}`;
      return `<path d="${body}M${x - L * Math.cos(a - 0.5)} ${y - L * Math.sin(a - 0.5)}L${x} ${y}L${x - L * Math.cos(a + 0.5)} ${y - L * Math.sin(a + 0.5)}"/>`;
    }
    if (g.t === "curve") return `<path d="M${X(g.x1)} ${Y(g.y1)}Q${X(g.qx)} ${Y(g.qy)} ${X(g.x2)} ${Y(g.y2)}"${d}/>`;
    if (g.t === "rect") { const a = X(g.x), b = X(g.x + g.w); return `<rect x="${Math.min(a, b)}" y="${Y(g.y)}" width="${Math.abs(b - a)}" height="${g.h * H}"${d}/>`; }
    if (g.t === "poly" || g.t === "pl") return `<path d="M${g.pts.map((p) => X(p[0]) + " " + Y(p[1])).join("L")}${g.t === "poly" ? "Z" : ""}"${d}/>`;
    if (g.t === "ov") return `<ellipse cx="${X(g.x)}" cy="${Y(g.y)}" rx="${g.rx * W}" ry="${g.ry * H}"${d}/>`;
    if (g.t === "pt") return `<circle cx="${X(g.x)}" cy="${Y(g.y)}" r="${W * 0.06}" stroke-dasharray="2 2"/>`;
    return "";
  }).join("") + "</g>";
}

// ---------- 위 막대 · 모드 · 구도 줄 ----------
const itemsOf = (m) => ITEMS[m];
function selOf(m) { const id = opts.sel[m]; return ITEM[id] && ITEM[id].mode === m ? ITEM[id] : ITEMS[m][0]; }

function buildCarousel() {
  const el = $("#carousel"); let html = "", lastPlace = null;
  for (const it of itemsOf(mode)) {
    if (it.place && PLACES[it.place] && it.place !== lastPlace) { html += `<div class="c-sec" aria-hidden="true"><span>${PLACES[it.place]}</span></div>`; lastPlace = it.place; }
    html += `<button class="c-item" role="option" data-id="${it.id}" aria-label="${it.name}"><span class="c-pic">${sceneSvg(it, 60, 80, PAL_TH, true, it.flip && opts.flips[it.id])}</span><small>${it.short}</small></button>`;
  }
  el.innerHTML = html;
  el.querySelectorAll(".c-item").forEach((b) => (b.onclick = () => selectItem(ITEM[b.dataset.id])));
  markCarousel(true);
}
function markCarousel(jump) {
  const el = $("#carousel");
  el.querySelectorAll(".c-item").forEach((b) => b.setAttribute("aria-selected", b.dataset.id === item.id ? "true" : "false"));
  const on = el.querySelector(`.c-item[data-id="${item.id}"]`);
  if (on) {
    const left = on.offsetLeft - el.offsetLeft + on.offsetWidth / 2 - el.clientWidth / 2;
    if (jump) el.scrollLeft = left; else el.scrollTo({ left, behavior: "smooth" });
  }
}
function refreshThumb(it) {
  const b = $(`#carousel .c-item[data-id="${it.id}"] .c-pic`);
  if (b) b.innerHTML = sceneSvg(it, 60, 80, PAL_TH, true, it.flip && opts.flips[it.id]);
}
function placeModes(instant) {
  const tr = $("#modeTrack"), on = tr.querySelector(`[data-m="${mode}"]`);
  tr.querySelectorAll("button").forEach((b) => { const s = b.dataset.m === mode; b.setAttribute("aria-selected", s ? "true" : "false"); b.tabIndex = s ? 0 : -1; });
  if (!on) return;
  if (instant) tr.style.transition = "none";
  tr.style.transform = `translateX(${$("#modes").clientWidth / 2 - (on.offsetLeft + on.offsetWidth / 2)}px)`;
  if (instant) requestAnimationFrame(() => (tr.style.transition = ""));
}
document.querySelectorAll("#modeTrack button").forEach((b) => (b.onclick = () => setMode(b.dataset.m)));
function stepMode(d) { const i = MODE_KEYS.indexOf(mode) + d; if (i >= 0 && i < MODE_KEYS.length) setMode(MODE_KEYS[i]); }
// 미리보기나 모드 글자를 옆으로 밀면 모드가 바뀐다 (아이폰 카메라처럼)
for (const el of [$("#stage"), $("#modes")]) {
  let sx = 0, sy = 0, on = false;
  el.addEventListener("pointerdown", (e) => { sx = e.clientX; sy = e.clientY; on = true; });
  el.addEventListener("pointerup", (e) => {
    if (!on) return; on = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.5) stepMode(dx < 0 ? 1 : -1);
  });
  el.addEventListener("pointercancel", () => (on = false));
}

function showTop() {
  $("#compTitle").textContent = item.kind === "selfie" ? "셀카" : `${MODES[mode].label} · ${item.name}`;
  const fb = $("#flipBtn");
  fb.hidden = !item.flip;
  if (item.flip) {
    const on = !!opts.flips[item.id];
    fb.classList.toggle("on", on);
    fb.setAttribute("aria-pressed", on ? "true" : "false");
    fb.setAttribute("aria-label", item.flipName ? `${item.flipName} ${on ? "왼쪽" : "오른쪽"}, 눌러서 좌우 바꾸기` : "구도 좌우 바꾸기");
  }
}
$("#flipBtn").onclick = () => {
  if (!item.flip) return;
  opts.flips[item.id] = !opts.flips[item.id]; saveOpts();
  for (const k in ema) if (k[0] === "b" || k[0] === "h") delete ema[k];
  showTop(); refreshThumb(item);
  toast(item.flipName ? `${item.flipName}: ${opts.flips[item.id] ? "왼쪽" : "오른쪽"}` : "구도를 좌우로 바꿨어요");
};

function resetCoach() {
  for (const k in ema) if (k !== "up" && k !== "roll") delete ema[k];
  for (const k in res) delete res[k];
  st.tip = ""; shownMain = ""; cand = ""; wasReady = false; st.angle = false; st.pos = false; live = null; target = null; shortSince = 0;
  itemAt = performance.now(); introUntil = itemAt + 2500;
}
function selectItem(it) {
  if (!it) return;
  item = it; opts.sel[mode] = it.id; saveOpts();
  resetCoach(); showTop(); markCarousel(false);
  for (const k of item.ai) getLm(k);
}
function setMode(m, first) {
  if (!MODES[m]) return;
  if (m === mode && !first) return;
  mode = m; opts.mode = m; saveOpts();
  item = selOf(m);
  resetCoach(); placeModes(first); buildCarousel(); showTop();
  const want = MODES[m].cam;
  if (first || want !== facing || !stream) { facing = want; startCamera(); }
  for (const k of item.ai) getLm(k);
  relayout();
}

// ---------- 카메라 ----------
async function startCamera() {
  stopCamera();
  const gen = camGen;
  camError = false; $("#retryBtn").hidden = true;
  say("카메라 켜는 중…", "", false, true);
  let s;
  try {
    // 가능하면 고해상도(12MP), 안 되면 예전 해상도로
    try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 4032 }, height: { ideal: 3024 } } }); }
    catch (e) {
      if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) throw e;
      s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    }
  } catch {
    if (gen === camGen) {
      camError = true;
      say("카메라를 켤 수 없어요", "설정 앱 → Safari → 카메라를 '허용'으로 바꾼 뒤 다시 시도", false, true);
      $("#pill").classList.add("wrap");
      $("#retryBtn").hidden = false;
    }
    return;
  }
  if (gen !== camGen) { s.getTracks().forEach((t) => t.stop()); return; }
  stream = s; video.srcObject = s;
  s.getVideoTracks()[0].addEventListener("ended", () => { if (stream === s) startCamera(); });
  await video.play().catch(() => {});
  $("#shutter").disabled = false; $("#pill").classList.remove("wrap");
  setupZoom(s.getVideoTracks()[0]);
  relayout();
}
function stopCamera() {
  camGen++;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null; video.srcObject = null; $("#shutter").disabled = true;
  zoomLevels = []; zoomNow = 1; $("#zooms").hidden = true;
}
$("#retryBtn").onclick = () => startCamera();

// ---------- 배율 칩 (폰이 지원하는 것만) ----------
function setupZoom(track) {
  zoomLevels = []; zoomNow = 1;
  let z = null;
  try { z = track && track.getCapabilities && track.getCapabilities().zoom; } catch {}
  if (z && typeof z.min === "number" && typeof z.max === "number") zoomLevels = [0.5, 1, 2, 3].filter((v) => v >= z.min - 1e-6 && v <= z.max + 1e-6);
  const el = $("#zooms");
  if (zoomLevels.length < 2 || !zoomLevels.includes(1)) { zoomLevels = []; el.hidden = true; el.innerHTML = ""; return; }
  el.innerHTML = zoomLevels.map((v) => `<button role="radio" data-z="${v}" aria-label="배율 ${v}배"><span>${v === 0.5 ? ".5" : v}${v === zoomNow ? "x" : ""}</span></button>`).join("");
  el.querySelectorAll("button").forEach((b) => (b.onclick = () => setZoom(+b.dataset.z)));
  showZoom(); el.hidden = false;
}
function showZoom() {
  $("#zooms").querySelectorAll("button").forEach((b) => {
    const v = +b.dataset.z, on = v === zoomNow;
    b.setAttribute("aria-checked", on ? "true" : "false");
    b.firstChild.textContent = (v === 0.5 ? ".5" : String(v)) + (on ? "x" : "");
  });
}
async function setZoom(v) {
  const track = stream && stream.getVideoTracks()[0];
  if (!track || !zoomLevels.includes(v)) return;
  const prev = zoomNow; zoomNow = v; showZoom();
  try { await track.applyConstraints({ advanced: [{ zoom: v }] }); }
  catch { zoomNow = prev; showZoom(); }
}

// ---------- 화면 배치: 위 막대 바로 아래에 사진 영역 (노치·홈바 포함) ----------
function layout() {
  const W = innerWidth, r = ratio();
  const topB = $("#top").getBoundingClientRect().bottom, botT = $("#bottom").getBoundingClientRect().top;
  const avail = Math.max(120, botT - topB - 4);
  let w = W, h = W / r;
  if (h > avail) { h = avail; w = h * r; }
  box = { x: (W - w) / 2, y: topB, w, h };
  for (const el of [view, overlay, $("#flash")]) Object.assign(el.style, { left: box.x + "px", top: box.y + "px", width: w + "px", height: h + "px" });
  Object.assign($("#pill").style, { left: box.x + w / 2 + "px", top: box.y + 10 + "px", maxWidth: w - 24 + "px" });
  Object.assign($("#level").style, { left: box.x + w / 2 + "px", top: box.y + h / 2 + "px" });
  Object.assign($("#zooms").style, { left: box.x + w / 2 + "px", top: box.y + h - 10 - 44 + "px" });
  const dpr = Math.min(devicePixelRatio || 1, 2);
  for (const c of [view, overlay]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  placeModes(true);
  if (!$("#coach").hidden) placeCoach();
}
const relayout = () => requestAnimationFrame(() => requestAnimationFrame(layout));
addEventListener("resize", relayout);
if (window.visualViewport) visualViewport.addEventListener("resize", relayout);

function crop() {
  const vw = video.videoWidth, vh = video.videoHeight, r = ratio();
  if (!vw) return null;
  let cw = vw, ch = vh;
  if (vw / vh > r) cw = vh * r; else ch = vw / r;
  return { vw, vh, cw, ch, ox: (vw - cw) / 2, oy: (vh - ch) / 2 };
}
const toC = (p, c) => ({ x: (p.x * c.vw - c.ox) / c.cw, y: (p.y * c.vh - c.oy) / c.ch, v: p.visibility ?? 1 });

// ---------- AI (얼굴 / 몸 / 음식) — 필요할 때만 불러온다 ----------
const CAFE_CATS = ["cup", "wine glass", "bottle", "bowl", "cake", "donut", "sandwich", "pizza", "banana", "apple", "orange", "broccoli", "hot dog", "spoon", "fork", "knife", "dining table"];
function getLm(kind, cpuOnly = false) {
  if (lmP[kind]) return lmP[kind];
  lmP[kind] = (async () => {
    vision ||= await FilesetResolver.forVisionTasks(new URL("./vendor", location.href).href);
    for (const delegate of cpuOnly ? ["CPU"] : ["GPU", "CPU"]) {
      try {
        if (kind === "face") return await FaceLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: "./vendor/face_landmarker.task", delegate }, runningMode: "VIDEO", numFaces: 1 });
        if (kind === "pose") return await PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: "./vendor/pose_landmarker_lite.task", delegate }, runningMode: "VIDEO", numPoses: 1 });
        return await ObjectDetector.createFromOptions(vision, { baseOptions: { modelAssetPath: "./vendor/efficientdet_lite0.tflite", delegate }, runningMode: "VIDEO",
          scoreThreshold: 0.35, maxResults: 5, categoryAllowlist: CAFE_CATS });
      } catch (e) { if (delegate === "CPU") throw e; }
    }
  })().then((l) => { lm[kind] = l; lmErr[kind] = 0; return l; })
    .catch((e) => { console.warn(e); lmFail[kind] = true; toast("인식이 안 돼서 각도만 알려드릴게요"); });
  return lmP[kind];
}
const GAP = { face: 70, pose: 70, object: 140 }; // 음식 인식은 1초에 7번쯤
const hit = (kind, r) => !!r && (kind === "face" ? r.faceLandmarks && r.faceLandmarks.length : kind === "pose" ? r.landmarks && r.landmarks.length : r.detections && r.detections.some((d) => d.categories[0].categoryName !== "dining table"));
function detect(t) {
  if (video.readyState < 2) return;
  // 한 프레임에 모델 하나만 (가장 오래 기다린 것)
  const ks = item.ai.filter((k) => lm[k] && t - (lastDet[k] || 0) >= GAP[k]).sort((a, b) => (lastDet[a] || 0) - (lastDet[b] || 0));
  const kind = ks[0]; if (!kind) return;
  const l = lm[kind]; lastDet[kind] = t;
  try { const r = l.detectForVideo(video, t); res[kind] = r; lmErr[kind] = 0; if (hit(kind, r)) seenAt[kind] = t; }
  catch {
    // 아이폰에서 GPU 인식이 실행 중 실패하면 CPU로 다시 만든다
    if (++lmErr[kind] > 5) { try { l.close(); } catch {} lm[kind] = null; delete lmP[kind]; getLm(kind, true); }
  }
}

// ---------- 기울기 ----------
// up: 화면이 하늘을 향한 각도. v = −up = 뒷카메라가 올려보는 각도(아래를 보면 −). roll: 폰 가로축 기울기(+ = 오른쪽이 높음)
function orientFrom(beta, gamma) {
  const b = (beta * Math.PI) / 180, g = (gamma * Math.PI) / 180;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);
  return { up: (Math.asin(clamp(uz, -1, 1)) * 180) / Math.PI, roll: (Math.asin(clamp(ux, -1, 1)) * 180) / Math.PI, flipUp: uy < -0.5 && Math.abs(uz) < 0.8 };
}
addEventListener("deviceorientation", (e) => {
  if (e.beta == null) return;
  const o = orientFrom(e.beta, e.gamma);
  orient = { up: sm("up", o.up, 0.25), roll: sm("roll", o.roll, 0.25), flipUp: o.flipUp };
});

// ---------- 1단계: 각도 ----------
function angleText(it, dy) {
  // dy < 0: 목표보다 아래를 보고 있음 → 폰 윗부분을 내 쪽으로 / dy > 0: 위를 보고 있음 → 앞으로
  const lo = dy < 0;
  if (it.kind === "selfie") return lo ? ["폰 윗부분을 내 쪽으로 살짝", "눈보다 높이 들고 내려다보게"] : ["폰을 조금 더 세워요", "너무 위에서 내려다보고 있어요"];
  if (it.kind === "cafe") {
    if (it.id === "c-top") return lo ? ["폰 윗부분을 내 쪽으로 살짝", "조금만 세워요"] : ["폰을 테이블과 나란하게 눕혀요", "위에서 똑바로 내려다봐요"];
    if (it.id === "c-foryou") return lo ? ["폰 윗부분을 내 쪽으로 살짝", "친구 얼굴까지 보이게"] : ["폰 윗부분을 앞으로 살짝", "음식을 살짝 내려다봐요"];
    return lo ? ["폰 윗부분을 내 쪽으로 살짝", "너무 위에서 내려다보고 있어요"] : ["폰 윗부분을 앞으로 숙여요", "테이블을 비스듬히 내려다봐요"];
  }
  if (it.horizon != null) {
    const where = it.horizon > 0.5 ? "아래" : "위";
    return lo ? ["폰 윗부분을 내 쪽으로 살짝", `수평선을 ${where} 선에 맞춰요`] : ["폰 윗부분을 앞으로 살짝", `수평선을 ${where} 선에 맞춰요`];
  }
  if (it.id === "l-vert") return lo ? ["폰을 똑바로 세워요", "세로선이 아래로 모이지 않게"] : ["폰을 똑바로 세워요", "세로선이 위로 모이지 않게"];
  if (it.angleSub) return lo ? ["폰 윗부분을 내 쪽으로 살짝", it.angleSub[0]] : ["폰 윗부분을 앞으로 살짝", it.angleSub[1]];
  if (it.kind === "full") return lo ? ["폰 윗부분을 내 쪽으로 살짝", "무릎 높이에서 살짝 올려 찍어요"] : ["폰을 조금 더 세워요", "너무 올려 찍고 있어요"];
  return lo ? ["폰 윗부분을 내 쪽으로 살짝", "카메라가 아래를 보고 있어요"] : ["폰 윗부분을 앞으로 살짝", "카메라가 위를 보고 있어요"];
}
function checkAngle() {
  const lv = $("#level");
  if (!orient) { lv.hidden = true; return { ok: true }; }
  lv.hidden = false;
  const k = st.angle ? 1.3 : 1; // 한 번 맞으면 조금 넉넉하게 (깜빡임 방지)
  const [center, tol] = angleOf(item), rollTol = item.roll || 3;
  const v = -orient.up;
  const sideways = Math.abs(orient.roll) > 50 || orient.flipUp;
  const dy = (v - center) / (tol * k), dx = orient.roll / (rollTol * k);
  const rollOk = !sideways && Math.abs(dx) <= 1, pitchOk = Math.abs(dy) <= 1;
  const ok = rollOk && pitchOk;
  // 가운데 선: 실제 수평 방향으로 기운다. 십자: 목표 각도 쪽으로 떨어져 있다가 맞으면 겹친다
  $("#lvLine").style.transform = `rotate(${clamp(orient.roll, -40, 40).toFixed(1)}deg)`;
  $("#crossMov").style.transform = `translateY(${(clamp(dy, -3, 3) * 16).toFixed(1)}px)`;
  lv.classList.toggle("flat", rollOk); lv.classList.toggle("ok", ok); lv.classList.toggle("pitch", pitchOk);
  if (ok) return { ok, v };
  if (sideways) return { ok, v, main: "폰을 세로로 세워요" };
  if (!rollOk && (Math.abs(dx) >= Math.abs(dy) || pitchOk))
    return { ok, v, main: orient.roll > 0 ? "폰 오른쪽을 살짝 내려요" : "폰 왼쪽을 살짝 내려요", sub: "가운데 선을 수평으로" };
  const [main, sub] = angleText(item, dy);
  return { ok, v, main, sub };
}

// ---------- 2단계: 위치 ----------
const side = (dx) => (dx < 0 ? "왼쪽" : "오른쪽");
const NO = (main, sub) => ({ ok: false, main, sub });
const mid = (r) => (r[0] + r[1]) / 2;
// 범위 안이면 0, 크면 1, 작으면 -1. 한 번 맞으면(k>1) 범위를 넓혀 깜빡임 방지
const rng = (v, r, k) => { const m = mid(r), h = ((r[1] - r[0]) / 2) * k; return v > m + h ? 1 : v < m - h ? -1 : 0; };
const nearest = (xs, x) => xs.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
const compTip = (cp) => (cp.tips && cp.tips.length ? cp.tips[Math.floor(performance.now() / 4000) % cp.tips.length] : "");
const lostFor = (kind, now) => now - Math.max(itemAt, seenAt[kind] || 0);

function checkPos(c, now) {
  live = null; st.tip = compTip(item);
  const ai = item.ai;
  if (!ai.length) { target = null; return { ok: true }; }
  if (ai.every((k) => lmFail[k])) { target = null; return { ok: true }; }
  const main = ai[0];
  if (!lm[main] && !lmFail[main]) { target = null; return NO("준비 중…", "잠깐만 기다려요"); }
  const k = st.pos ? 1.3 : 1;
  switch (item.kind) {
    case "selfie": return selfiePos(c, k);
    case "half": return halfPos(c, k);
    case "full": return fullPos(c, k);
    case "bust": return bustPos(c, k, item);
    case "body": case "land": return looseBody(c, k, item, now);
    case "cafe": return cafePos(c, k, item, cafeObjs(c), now);
  }
  return { ok: true };
}
// 작게 나오거나 어두운 실루엣은 인식이 안 될 수 있다 → 3초 동안 사람이 없으면 각도만 맞아도 초록
function looseBody(c, k, cp, now) {
  if (cp.kind === "land" && !cp.cx) { target = null; return { ok: true }; }
  const p = res.pose && res.pose.landmarks && res.pose.landmarks[0];
  if (!p && cp.loose && lostFor("pose", now) > 3000) {
    target = { kind: "cbody", cx: fx(cp.cx[0]), head: cp.head ? mid(cp.head) : mid(cp.feet) - mid(cp.h), foot: mid(cp.feet) };
    return { ok: true, sub: "친구가 작게 나오면 선만 맞춰도 돼요", loose: true };
  }
  return bodyPos(c, k, cp);
}

function selfiePos(c, k) {
  // 팔을 쭉 편 거리(50~60cm)에서 얼굴 폭이 영상 폭의 약 0.27
  const tw = 0.27 * c.vw / c.cw;
  target = { kind: "oval", cx: 0.5, cy: 0.4, w: tw };
  const f = res.face && res.face.faceLandmarks && res.face.faceLandmarks[0];
  if (!f) return NO("얼굴이 화면에 나오게 해요");
  const P = (i) => toC(f[i], c);
  const L = P(234), R = P(454), top = P(10), chin = P(152), nose = P(1), eL = P(33), eR = P(263);
  const wRaw = sm("fwr", Math.abs(f[454].x - f[234].x));
  const w = sm("fw", Math.abs(R.x - L.x)), cx = sm("cx", M((L.x + R.x) / 2)), cy = sm("cy", (top.y + chin.y) / 2);
  live = { kind: "oval", cx, cy, w, h: sm("fh", chin.y - top.y) };
  // 다 맞은 뒤 보여줄 팁: 빛 → 턱 → 렌즈 보기
  const eyeY = (eL.y + eR.y) / 2, pitch = (nose.y - eyeY) / (chin.y - eyeY || 1e-6);
  st.tip = backlit({ x0: Math.min(L.x, R.x), x1: Math.max(L.x, R.x), y0: top.y, y1: chin.y }) ? "빛을 마주 보면 얼굴이 환해져요"
    : pitch < 0.26 ? "턱을 살짝 당기면 더 갸름해 보여요"
    : pitch > 0.6 ? "고개를 살짝 들어요"
    : "화면 말고 렌즈를 봐요";
  if (wRaw > 0.34 * (k > 1 ? 1.06 : 1)) return NO("팔을 더 쭉 뻗어요", "가까우면 코가 커 보여요");
  if (wRaw < 0.2 / (k > 1 ? 1.06 : 1)) return NO("폰을 얼굴에 조금 가까이 해요", "노란 원이 점선만큼 커지게");
  const dx = cx - 0.5;
  if (Math.abs(dx) > 0.08 * k) return NO(`폰을 ${side(dx)}으로 조금 옮겨요`, "노란 원을 점선 안으로");
  if (cy - 0.4 > 0.06 * k) return NO("폰을 조금 내려요", "노란 원을 점선 안으로");
  if (0.4 - cy > 0.06 * k) return NO("폰을 조금 올려요", "노란 원을 점선 안으로");
  return { ok: true };
}

const PL = { nose: 0, eyeL: 2, eyeR: 5, earL: 7, earR: 8, shL: 11, shR: 12, hipL: 23, hipR: 24, footL: 31, footR: 32, heelL: 29, heelR: 30 };

function halfPos(c, k) {
  target = { kind: "bust", cx: 0.5, cy: 0.26, w: 0.2 };
  const p = res.pose && res.pose.landmarks && res.pose.landmarks[0];
  if (!p) return NO("친구가 화면에 나오게 해요", "머리부터 허리까지");
  const P = (key) => toC(p[PL[key]], c);
  const shW = Math.abs(P("shL").x - P("shR").x), earW = Math.abs(P("earL").x - P("earR").x);
  const w = sm("hw", Math.max(earW * 1.25, shW * 0.42));
  const nose = P("nose");
  const cx = sm("hcx", M(nose.x)), cy = sm("hcy", nose.y - w * 0.15);
  live = { kind: "oval", cx, cy, w, h: w * 1.3 };
  st.tip = backlit({ x0: nose.x - w / 2, x1: nose.x + w / 2, y0: cy - w * 0.6, y1: cy + w * 0.6 }) ? "친구가 빛을 마주 보게 서요" : "어깨를 살짝 틀면 더 날씬해 보여요";
  if (w > 0.24 * (k > 1 ? 1.08 : 1)) return NO("한 걸음 뒤로 가요", "노란 원이 점선만큼 작아지게");
  if (w < 0.17 / (k > 1 ? 1.08 : 1)) return NO("한 걸음 앞으로 가요", "노란 원이 점선만큼 커지게");
  if (cy - w * 0.55 < 0.03) return NO("폰을 조금 올려요", "머리가 잘려요");
  if (Math.abs(cx - 0.5) > 0.09 * k) return NO(`폰을 ${side(cx - 0.5)}으로 조금 옮겨요`, "노란 원을 점선 안으로");
  if (cy - 0.26 > 0.06 * k) return NO("폰을 조금 내려요", "노란 원을 점선 안으로");
  if (0.26 - cy > 0.06 * k) return NO("폰을 조금 올려요", "노란 원을 점선 안으로");
  return { ok: true };
}

function fullPos(c, k) {
  target = { kind: "body" };
  const p = res.pose && res.pose.landmarks && res.pose.landmarks[0];
  if (!p) return NO("한 걸음 뒤로 가요", "머리부터 발끝까지 나오게");
  const P = (key) => toC(p[PL[key]], c);
  const feetSeen = ["footL", "footR", "heelL", "heelR"].some((key) => P(key).v > 0.5 && P(key).y < 1.0);
  const head = { x: sm("nx", M(P("nose").x)), y: sm("ny", P("nose").y) };
  const footY = sm("fy", Math.max(P("footL").y, P("footR").y, P("heelL").y, P("heelR").y));
  const foot = { x: M((P("footL").x + P("footR").x) / 2), y: footY };
  live = { kind: "body", head, foot, feetSeen };
  st.tip = "한쪽 다리를 앞으로 내밀면 더 길어 보여요";
  const headCut = head.y < 0.08 / k, sky = head.y > 0.16 * (k > 1 ? 1.1 : 1), feetOk = footY >= 0.92 / (k > 1 ? 1.01 : 1);
  if (!feetSeen) return sky ? NO("폰을 더 낮게 들어요", "무릎 높이에서 찍어요") : NO("한 걸음 뒤로 가요", "발끝까지 나오게");
  if (headCut) return feetOk ? NO("한 걸음 뒤로 가요", "머리가 잘려요") : NO("폰을 조금 높이 들어요", "머리가 잘려요");
  if (footY > 0.985) return NO("한 걸음 뒤로 가요", "발끝이 잘려요");
  if (!feetOk) return head.y > 0.12 ? NO("한 걸음 앞으로 가요", "발이 아래 점선에 닿게") : NO("폰을 조금 높이 들어요", "발이 아래 점선에 닿게");
  if (sky) return footY > 0.95 ? NO("폰을 조금 낮게 들어요", "머리 위가 너무 비어요") : NO("한 걸음 앞으로 가요", "머리 위가 너무 비어요");
  if (Math.abs(head.x - 0.5) > 0.12 * k) return NO(`폰을 ${side(head.x - 0.5)}으로 조금 옮겨요`, "친구가 가운데 오게");
  return { ok: true };
}

// 상반신 구도: 크기 → 눈 높이(eye) → 가로 위치(cx)
// 크기: 정면은 귀 폭·어깨 폭, 옆모습(profile)은 귀·어깨가 겹쳐 작게 잡히므로 눈~어깨 세로 거리로 잰다
function bustPos(c, k, cp) {
  const ar = ratio(), wm = mid(cp.w), tx = fx(cp.cx);
  target = { kind: "bust", cx: tx, cy: cp.eye + 0.13 * wm * ar, w: wm };
  const p = res.pose && res.pose.landmarks && res.pose.landmarks[0];
  if (!p) return NO("친구가 화면에 나오게 해요", "머리부터 가슴까지");
  const P = (key) => toC(p[PL[key]], c);
  const shW = Math.abs(P("shL").x - P("shR").x), earW = Math.abs(P("earL").x - P("earR").x);
  const eyeY = (P("eyeL").y + P("eyeR").y) / 2, shY = (P("shL").y + P("shR").y) / 2;
  const front = Math.max(earW * 1.25, shW * 0.42), vert = (Math.max(0, shY - eyeY) / ar) * 0.85;
  const w = sm("hw", cp.profile ? Math.max(front, vert) : front);
  const eye = sm("hey", eyeY), cx = sm("hcx", M(P("nose").x));
  live = { kind: "oval", cx, cy: eye + 0.13 * w * ar, w, h: w * 1.3 };
  st.tip = compTip(cp);
  const s = rng(w, cp.w, k);
  if (s > 0) return NO("한 걸음 뒤로 가요", "노란 원이 점선만큼 작아지게");
  if (s < 0) return NO("한 걸음 앞으로 가요", "노란 원이 점선만큼 커지게");
  if (eye - 0.75 * w * ar < 0.02) return NO("폰을 조금 올려요", "머리가 잘려요");
  const dy = eye - cp.eye;
  if (dy > 0.05 * k) return NO("폰을 조금 내려요", "노란 원을 점선 안으로");
  if (dy < -0.05 * k) return NO("폰을 조금 올려요", "노란 원을 점선 안으로");
  const dx = cx - tx;
  if (Math.abs(dx) > (cp.cxTol || 0.07) * k) return NO(`폰을 ${side(dx)}으로 조금 옮겨요`, "노란 원을 점선 안으로");
  return { ok: true };
}

// 전신 구도: 발 보임 → 몸 높이(h) → 머리 위(head)·발끝(feet) → 가로 위치(cx)
function bodyPos(c, k, cp) {
  const xs = cp.cx.map(fx), hm = mid(cp.h), fm = mid(cp.feet), headM = cp.head ? mid(cp.head) : fm - hm;
  target = { kind: "cbody", cx: xs[0], head: headM, foot: fm };
  const p = res.pose && res.pose.landmarks && res.pose.landmarks[0];
  if (!p) return NO("친구가 화면에 나오게 해요", cp.kind === "land" ? "수평선 가운데에 작게" : "머리부터 발끝까지");
  const P = (key) => toC(p[PL[key]], c);
  const feetSeen = ["footL", "footR", "heelL", "heelR"].some((key) => P(key).v > 0.5 && P(key).y < 1.0);
  const nose = P("nose"), shY = (P("shL").y + P("shR").y) / 2;
  // 머리 꼭대기 ≈ 코에서 (코~어깨 거리)의 0.9배 위
  const headTop = sm("bht", nose.y - 0.9 * Math.max(0, shY - nose.y));
  const footY = sm("bfy", Math.max(P("footL").y, P("footR").y, P("heelL").y, P("heelR").y));
  const bx = sm("bcx", M((P("shL").x + P("shR").x + P("hipL").x + P("hipR").x) / 4));
  const tx = nearest(xs, bx);
  target.cx = tx;
  live = { kind: "body", head: { x: sm("bhx", M(nose.x)), y: headTop }, foot: { x: M((P("footL").x + P("footR").x) / 2), y: footY }, feetSeen };
  st.tip = compTip(cp);
  if (!feetSeen && !cp.feetOptional)
    return headTop > headM + 0.05 ? NO("폰을 조금 내려요", "발끝까지 나오게") : NO("한 걸음 뒤로 가요", "발끝까지 나오게");
  const s = rng(footY - headTop, cp.h, k);
  if (s > 0) return NO("한 걸음 뒤로 가요", "친구가 점선보다 커요");
  if (s < 0) return NO("한 걸음 앞으로 가요", "친구가 점선보다 작아요");
  const hv = cp.head ? rng(headTop, cp.head, k) : 0, fv = rng(footY, cp.feet, k);
  if (hv < 0 && fv > 0) return NO("한 걸음 뒤로 가요", "친구가 점선보다 커요");
  if (hv > 0 && fv < 0) return NO("한 걸음 앞으로 가요", "친구가 점선보다 작아요");
  if (hv < 0 || fv < 0) return NO("폰을 조금 올려요", hv < 0 ? "머리를 점선에 맞춰요" : "발끝을 점선에 맞춰요");
  if (hv > 0 || fv > 0) return NO("폰을 조금 내려요", fv > 0 ? "발끝을 점선에 맞춰요" : "머리를 점선에 맞춰요");
  const dx = bx - tx;
  if (Math.abs(dx) > (cp.cxTol || 0.07) * k) return NO(`폰을 ${side(dx)}으로 조금 옮겨요`, "친구를 점선에 맞춰요");
  return { ok: true };
}

// ---------- 카페: 음식·컵 위치 ----------
const KO = { cup: "컵", "wine glass": "잔", bottle: "병", bowl: "그릇", cake: "케이크", donut: "도넛", sandwich: "샌드위치", pizza: "피자", banana: "바나나",
  apple: "사과", orange: "오렌지", broccoli: "브로콜리", "hot dog": "핫도그", spoon: "숟가락", fork: "포크", knife: "나이프" };
const DRINK = new Set(["cup", "wine glass", "bottle"]), CUTLERY = new Set(["spoon", "fork", "knife"]);
const josa = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? "을" : "를"; };
function ptName(p) {
  const h = p[0] < 0.42 ? "왼쪽" : p[0] > 0.58 ? "오른쪽" : "가운데", v = p[1] < 0.42 ? "위" : p[1] > 0.58 ? "아래" : "";
  const inter = [T3, T6].some((a) => Math.abs(p[0] - a) < 0.02) && [T3, T6].some((a) => Math.abs(p[1] - a) < 0.02);
  return `${v ? `${h} ${v}` : h} ${inter ? "교차점" : "점"}`;
}
// 인식 결과 → 사진 영역 좌표 (식탁은 위치 계산에서 뺀다)
function cafeObjs(c) {
  const r = res.object; if (!r || !r.detections) return [];
  return r.detections.map((d) => {
    const cat = d.categories[0], b = d.boundingBox, w = b.width / c.cw, h = b.height / c.ch;
    return { cat: cat.categoryName, score: cat.score, x: (b.originX - c.ox) / c.cw + w / 2, y: (b.originY - c.oy) / c.ch + h / 2, w, h };
  }).filter((o) => o.cat !== "dining table" && o.x > 0 && o.x < 1 && o.y > 0 && o.y < 1);
}
// 물건과 목표점을 가장 가깝게 짝짓기 (역할: drink/food)
function assign(objs, pts) {
  const cost = (o, p) => (o.x - p[0]) ** 2 + (o.y - p[1]) ** 2 + (p[2] === "drink" && !DRINK.has(o.cat) ? 0.06 : 0) + (p[2] === "food" && DRINK.has(o.cat) ? 0.06 : 0);
  let best = [], bestC = Infinity;
  const n = Math.min(objs.length, pts.length);
  const rec = (i, used, cur, c) => {
    if (c >= bestC) return;
    if (cur.length === n) { bestC = c; best = cur.slice(); return; }
    if (i >= objs.length) return;
    // 이 물건을 쓰지 않는 경우(물건이 더 많을 때)
    if (objs.length - i > n - cur.length) rec(i + 1, used, cur, c);
    for (let j = 0; j < pts.length; j++) if (!used[j]) {
      used[j] = 1; cur.push({ o: objs[i], p: pts[j] }); rec(i + 1, used, cur, c + cost(objs[i], pts[j])); cur.pop(); used[j] = 0;
    }
  };
  rec(0, [], [], 0);
  return best;
}
function cafePos(c, k, cp, objsAll, now) {
  const P = (p) => [fx(p[0]), p[1], p[2]];
  let objs = objsAll.filter((o) => !CUTLERY.has(o.cat));
  if (!objs.length) objs = objsAll.slice();
  objs.sort((a, b) => b.w * b.h * b.score - a.w * a.h * a.score);
  st.tip = compTip(cp);
  const tol = 0.07 * k;
  // 목표점
  let pts = (cp.pts || []).map(P);
  if (cp.fit === "corner" && objs.length < 2) pts = cp.alt.map(P);
  if (cp.fit === "nearest" && objs.length) pts = [pts.reduce((a, b) => ((b[0] - objs[0].x) ** 2 + (b[1] - objs[0].y) ** 2 < (a[0] - objs[0].x) ** 2 + (a[1] - objs[0].y) ** 2 ? b : a))];
  if (cp.fit === "nearest" || (cp.fit === "corner" && objs.length < 2)) objs = objs.slice(0, 1);
  target = cp.fit === "rect" ? { kind: "rect" } : { kind: "pts", pts: pts.map((p) => ({ x: p[0], y: p[1], ok: false })) };
  if (cp.fit === "corner" && objs.length < 2) target.pts = target.pts.map((p) => ({ ...p, faint: true }));

  if (!objs.length) {
    if (lostFor("object", now) > 3000) { target.fallback = true; return { ok: true, main: "주인공을 점선 위치에 놓아요", sub: "각도는 맞아요", fallback: true }; }
    return NO("주인공을 화면에 놓아요", "컵이나 음식이 보이게 해요");
  }

  // 사각형: 모두 묶은 상자가 네모 안을 채우게
  if (cp.fit === "rect") {
    const R = { x: Math.min(fx(cp.rect.x), fx(cp.rect.x + cp.rect.w)), y: cp.rect.y, w: cp.rect.w, h: cp.rect.h };
    const x0 = Math.min(...objs.map((o) => o.x - o.w / 2)), x1 = Math.max(...objs.map((o) => o.x + o.w / 2));
    const y0 = Math.min(...objs.map((o) => o.y - o.h / 2)), y1 = Math.max(...objs.map((o) => o.y + o.h / 2));
    const u = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const fill = u.w / R.w, dx = (x0 + x1) / 2 - (R.x + R.w / 2), dy = (y0 + y1) / 2 - (R.y + R.h / 2);
    const inside = Math.abs(dx) <= tol && Math.abs(dy) <= tol && fill >= 0.6 / k && u.w <= R.w * 1.05 * k && u.h <= R.h * 1.12 * k;
    live = { kind: "rect", r: u, dots: objs.map((o) => ({ x: o.x, y: o.y, ok: inside })), ok: inside };
    if (u.w > R.w * 1.05 * k || u.h > R.h * 1.12 * k) return NO("조금 멀리서 찍어요", "음식이 네모 밖으로 나가요");
    if (fill < 0.6 / k) return NO("조금 더 가까이 가요", "음식이 네모를 채우게");
    if (Math.abs(dx) > tol || Math.abs(dy) > tol) return phoneMove(dx, dy, "음식을 네모 가운데로");
    return { ok: true };
  }

  const pairs = assign(objs, pts);
  const okOf = (pr) => Math.hypot(pr.o.x - pr.p[0], pr.o.y - pr.p[1]) <= tol * 1.25;
  target.pts = pts.map((p) => { const pr = pairs.find((q) => q.p === p); return { x: p[0], y: p[1], ok: !!pr && okOf(pr), faint: cp.fit === "corner" && objs.length < 2 }; });
  live = { kind: "dots", dots: objs.map((o) => { const pr = pairs.find((q) => q.o === o); return { x: o.x, y: o.y, w: o.w, h: o.h, ok: !!pr && okOf(pr), used: !!pr }; }) };

  // 1) 크기: 짝지은 것 중 가장 큰 물건
  const big = Math.max(...pairs.map((pr) => pr.o.w));
  if (cp.size) {
    const s = rng(big, cp.size, k);
    if (s > 0) return NO("조금 멀리서 찍어요", "주인공이 점선보다 커요");
    if (s < 0) return NO("조금 더 가까이 가요", "주인공이 점선만큼 커지게");
  }
  // 2) 전체 위치: 폰을 옮긴다
  const mdx = pairs.reduce((a, pr) => a + pr.o.x - pr.p[0], 0) / pairs.length, mdy = pairs.reduce((a, pr) => a + pr.o.y - pr.p[1], 0) / pairs.length;
  if (Math.abs(mdx) > tol || Math.abs(mdy) > tol) return phoneMove(mdx, mdy, "노란 점을 점선 동그라미로");
  // 3) 하나씩: 물건을 옮긴다
  let worst = null, wd = 0;
  for (const pr of pairs) { const d = Math.hypot(pr.o.x - pr.p[0], pr.o.y - pr.p[1]); if (d > wd) { wd = d; worst = pr; } }
  if (worst && wd > tol * 1.25) { const n = KO[worst.o.cat] || "주인공"; return NO(`${n}${josa(n)} ${ptName(worst.p)}으로 옮겨요`, "노란 점을 점선 동그라미에"); }
  // 4) 사람 (포유)
  if (cp.person) {
    const p = res.pose && res.pose.landmarks && res.pose.landmarks[0];
    if (!p) {
      if (lostFor("pose", now) <= 3000) return NO("맞은편 친구가 화면에 나오게 해요", "음식 바로 뒤에 앉아요");
    } else {
      const nose = toC(p[PL.nose], c), nx = nose.x;
      live.dots.push({ x: nx, y: nose.y, ok: Math.abs(nx - cp.person.x) <= 0.1 * k, person: true });
      if (Math.abs(nx - cp.person.x) > 0.1 * k) return NO("친구가 음식 바로 뒤에 오게 해요", `지금은 화면 ${side(nx - cp.person.x)}에 있어요`);
    }
  }
  // 5) 개수가 모자라면 잠깐 기다렸다가 통과 (인식이 안 되는 디저트도 있다)
  const single = cp.fit === "nearest" || (cp.fit === "corner" && pts.length > 2);
  if (pts.length > pairs.length && !single) {
    if (!shortSince) shortSince = now;
    if (now - shortSince < 3000) return NO(pts.length - pairs.length === 1 ? "하나 더 놓아요" : `${pts.length}가지를 놓아요`, `지금 ${pairs.length}개 보여요`);
    return { ok: true, sub: "안 보이는 것은 점선에 맞춰 놓아요" };
  }
  shortSince = 0;
  return { ok: true };
}
// 뒷카메라: 물건이 목표보다 왼쪽에 보이면 폰을 왼쪽으로. 아래에 보이면 폰을 내 쪽으로 당긴다(비스듬히 내려다볼 때)
function phoneMove(dx, dy, sub) {
  if (Math.abs(dx) >= Math.abs(dy)) return NO(`폰을 ${side(dx)}으로 조금 옮겨요`, sub);
  return dy > 0 ? NO("폰을 내 쪽으로 조금 당겨요", sub) : NO("폰을 앞으로 조금 밀어요", sub);
}

// 역광 여부 (얼굴이 주변보다 많이 어두움)
const sCv = Object.assign(document.createElement("canvas"), { width: 36, height: 48 });
const sCtx = sCv.getContext("2d", { willReadFrequently: true });
let blCache = false, blAt = 0;
function backlit(reg) {
  const now = performance.now();
  if (now - blAt < 800) return blCache;
  blAt = now;
  const c = crop(); if (!c) return false;
  try { sCtx.drawImage(video, c.ox, c.oy, c.cw, c.ch, 0, 0, 36, 48); } catch { return false; }
  const d = sCtx.getImageData(0, 0, 36, 48).data;
  let all = 0, face = 0, n = 0;
  for (let y = 0; y < 48; y++) for (let x = 0; x < 36; x++) {
    const i = (y * 36 + x) * 4, l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    all += l;
    if (x / 36 >= reg.x0 && x / 36 <= reg.x1 && y / 48 >= reg.y0 && y / 48 <= reg.y1) { face += l; n++; }
  }
  blCache = n > 0 && face / n < all / 1728 - 30;
  return blCache;
}

// ---------- 매 프레임 ----------
function loop(t) {
  requestAnimationFrame(loop);
  if (!stream || !video.videoWidth || !item) return;
  const c = crop();
  detect(t);
  engine.render(video, c, beauty(), mirrored());

  const a = checkAngle(), p = checkPos(c, t);
  st.angle = a.ok; st.pos = p.ok;
  const ready = a.ok && p.ok;

  let main, sub, go = false;
  if (t < introUntil && !ready) { main = item.name; sub = item.intro; }
  else if (!a.ok) { main = a.main; sub = a.sub || ""; }
  else if (!p.ok) { main = p.main; sub = p.sub || ""; }
  else if (p.fallback) { main = p.main; sub = p.sub; go = true; }
  else { main = "좋아요, 지금 찍어요"; sub = p.sub || st.tip || (orient ? "" : needPerm ? "화면을 한 번 누르면 기울기 안내가 켜져요" : ""); go = true; }
  if (main !== cand) { cand = main; candAt = t; }
  if (main !== shownMain && (t - candAt > 450 || !shownMain || go || $("#pill").classList.contains("go") || t < introUntil)) { shownMain = main; say(main, sub, go); if (t >= introUntil) speak(main); }
  else if (main === shownMain && $("#saySub").textContent !== (sub || "")) $("#saySub").textContent = sub || "";

  draw(); // 안내 문장을 바꾼 뒤에 그려야 이름표가 지금 안내 크기를 피한다
  if (ready && !wasReady) beep(1200, 0.06);
  wasReady = ready;
  $("#shutter").classList.toggle("go", ready);
}
requestAnimationFrame(loop);

// ---------- 그리기: 구도선(설정한 진하기) · 흰 점선(목표) · 노란 표시(인식) · 초록(맞음) ----------
const READY = "#30d158", ME = "#ffd60a";
let exImg = null, exKey = "";
function draw() {
  const W = box.w, H = box.h;
  ctx.clearRect(0, 0, W, H);
  drawnLabels = [];
  const op = opts.guides ? opts.guideOp : 0;
  // 각도를 맞추는 동안은 구도선을 아주 옅게 (20% 이하)
  const gA = st.angle ? op : Math.min(0.2, op);
  if (opts.example && op > 0) drawExample(W, H, gA * 0.55);
  if (op > 0) {
    if (item.grid || item.kind === "cafe" || item.kind === "land") { ctx.globalAlpha = gA * 0.5; drawGrid(W, H); }
    ctx.globalAlpha = gA; drawGuides(W, H, st.pos && st.angle);
  }
  ctx.globalAlpha = 1;
  if (!target) return;
  const posOk = st.pos;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.globalAlpha = st.angle ? 1 : 0.2;
  ctx.setLineDash([12, 9]); ctx.lineWidth = 2.5; ctx.strokeStyle = posOk ? READY : "rgba(255,255,255,.95)";
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 4;
  if (target.kind === "oval") {
    const rx = (target.w * W) / 2 * 1.12;
    ovalPath(target.cx * W, target.cy * H, rx, rx * 1.32); ctx.stroke();
  }
  if (target.kind === "bust") {
    const cx = target.cx * W, cy = target.cy * H, rx = (target.w * W) / 2 * 1.1, ry = rx * 1.3;
    ovalPath(cx, cy, rx, ry); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - rx * 3.4, H * 0.98); ctx.bezierCurveTo(cx - rx * 3.2, cy + ry * 1.6, cx - rx * 1.3, cy + ry * 1.25, cx - rx * 0.55, cy + ry * 1.05);
    ctx.moveTo(cx + rx * 3.4, H * 0.98); ctx.bezierCurveTo(cx + rx * 3.2, cy + ry * 1.6, cx + rx * 1.3, cy + ry * 1.25, cx + rx * 0.55, cy + ry * 1.05); ctx.stroke();
  }
  if (target.kind === "body") {
    const hy = H * 0.12, hr = W * 0.07;
    ovalPath(W * 0.5, hy, hr, hr * 1.25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W * 0.2, H * 0.955); ctx.lineTo(W * 0.8, H * 0.955); ctx.stroke();
    ctx.setLineDash([]); ctx.shadowBlur = 0;
    label("머리", W * 0.5 - hr - 30, hy + 5);
    label("발끝", W * 0.2 - 28, H * 0.955 + 5); // 가운데 아래는 배율 칩 자리
  }
  if (target.kind === "cbody") {
    const x = target.cx * W, hy = target.head * H, fy = target.foot * H, tw = W * 0.14, fw = W * 0.2;
    ctx.beginPath(); ctx.moveTo(x - tw, hy); ctx.lineTo(x + tw, hy); ctx.moveTo(x - fw, fy); ctx.lineTo(x + fw, fy); ctx.stroke();
    ctx.setLineDash([]); ctx.shadowBlur = 0;
    // 이름표는 화면 가장자리 쪽 여유 있는 곳에
    const lx = x - tw - 28 < 24 ? x + tw + 28 : x - tw - 28, fx2 = x - fw - 28 < 24 ? x + fw + 28 : x - fw - 28;
    label("머리", lx, hy + 5); label("발끝", fx2, fy + 5);
  }
  if (target.kind === "pts") {
    ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
    const r = Math.max(14, W * 0.05);
    for (const p of target.pts) {
      ctx.globalAlpha = (st.angle ? 1 : 0.2) * (p.faint ? 0.5 : 1);
      ctx.strokeStyle = p.ok ? READY : "rgba(255,255,255,.95)";
      ctx.beginPath(); ctx.arc(p.x * W, p.y * H, r, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.setLineDash([]); ctx.shadowBlur = 0;

  if (!live) { ctx.globalAlpha = 1; return; }
  ctx.globalAlpha = st.angle ? 1 : 0.2;
  const col = posOk ? READY : ME;
  ctx.strokeStyle = col; ctx.lineWidth = 3;
  if (live.kind === "oval") {
    const rx = (live.w * W) / 2 * 1.12, ry = item.kind === "selfie" ? (live.h * H) / 2 * 1.15 : rx * 1.3;
    ovalPath(live.cx * W, live.cy * H, rx, ry); ctx.stroke();
  }
  if (live.kind === "body") {
    ctx.fillStyle = col;
    dot(live.head.x * W, live.head.y * H, 8);
    if (live.feetSeen) dot(live.foot.x * W, Math.min(live.foot.y, 0.995) * H, 8);
    ctx.globalAlpha *= 0.6; ctx.beginPath(); ctx.moveTo(live.head.x * W, live.head.y * H);
    ctx.lineTo(live.foot.x * W, Math.min(live.foot.y, 1) * H); ctx.stroke();
  }
  if (live.kind === "rect") {
    ctx.lineWidth = 1.5; ctx.strokeStyle = live.ok ? READY : ME;
    ctx.strokeRect(live.r.x * W, live.r.y * H, live.r.w * W, live.r.h * H);
  }
  if (live.dots) for (const d of live.dots) {
    ctx.fillStyle = d.ok ? READY : ME;
    ctx.globalAlpha = (st.angle ? 1 : 0.2) * (d.used === false ? 0.45 : 1);
    dot(d.x * W, d.y * H, 7);
  }
  ctx.globalAlpha = 1;
}
function drawGrid(W, H) {
  ctx.save(); ctx.lineWidth = 1; ctx.strokeStyle = "#fff"; ctx.beginPath();
  for (const v of [T3, T6]) { ctx.moveTo(v * W, 0); ctx.lineTo(v * W, H); ctx.moveTo(0, v * H); ctx.lineTo(W, v * H); }
  ctx.stroke(); ctx.restore();
}
// 구도 보조선: 얇은 흰선 + 옅은 그림자. 다 맞으면 초록
function drawGuides(W, H, done) {
  const X = (x) => fx(x) * W, Y = (y) => y * H;
  ctx.save();
  ctx.lineWidth = 1.5; ctx.strokeStyle = done ? READY : "#fff"; ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = st.angle ? 3 : 0; // 각도 단계엔 그림자 없이 옅게만
  const head = (x, y, a) => { const L = 14; ctx.moveTo(x - L * Math.cos(a - 0.5), y - L * Math.sin(a - 0.5)); ctx.lineTo(x, y); ctx.lineTo(x - L * Math.cos(a + 0.5), y - L * Math.sin(a + 0.5)); };
  for (const g of item.guides) {
    ctx.setLineDash(g.dash ? [10, 8] : []);
    ctx.beginPath();
    if (g.t === "line" || g.t === "arrow") {
      ctx.moveTo(X(g.x1), Y(g.y1)); ctx.lineTo(X(g.x2), Y(g.y2));
      if (g.t === "arrow") head(X(g.x2), Y(g.y2), Math.atan2(Y(g.y2) - Y(g.y1), X(g.x2) - X(g.x1)));
    } else if (g.t === "curve" || g.t === "carrow") {
      ctx.moveTo(X(g.x1), Y(g.y1)); ctx.quadraticCurveTo(X(g.qx), Y(g.qy), X(g.x2), Y(g.y2));
      if (g.t === "carrow") head(X(g.x2), Y(g.y2), Math.atan2(Y(g.y2) - Y(g.qy), X(g.x2) - X(g.qx)));
    } else if (g.t === "rect") {
      const x0 = X(g.x), x1 = X(g.x + g.w); ctx.rect(Math.min(x0, x1), Y(g.y), Math.abs(x1 - x0), g.h * H);
    } else if (g.t === "poly" || g.t === "pl") {
      g.pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); if (g.t === "poly") ctx.closePath();
    } else if (g.t === "ov") {
      ctx.ellipse(X(g.x), Y(g.y), g.rx * W, g.ry * H, 0, 0, Math.PI * 2);
    }
    ctx.stroke();
  }
  ctx.restore();
}
// 예시 그림: 고른 구도로 찍은 사진을 단순한 실루엣으로 (직접 그린 SVG를 캔버스에)
function drawExample(W, H, alpha) {
  const key = `${item.id}|${flipped()}|${Math.round(W)}x${Math.round(H)}`;
  if (key !== exKey) {
    exKey = key; exImg = new Image();
    exImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(sceneSvg(item, Math.round(W), Math.round(H), PAL_EX, false, flipped()));
  }
  if (exImg.complete && exImg.naturalWidth) { ctx.globalAlpha = alpha; ctx.drawImage(exImg, 0, 0, W, H); ctx.globalAlpha = 1; }
}
function ovalPath(cx, cy, rx, ry) { ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2); }
function dot(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
// 이름표: 안내 한 줄·배율 칩과 겹치면 비켜 그린다
function label(t, x, y) {
  ctx.font = "500 13px -apple-system, sans-serif"; ctx.textAlign = "center";
  const w = ctx.measureText(t).width + 14;
  x = clamp(x, w / 2 + 4, box.w - w / 2 - 4);
  const rect = () => ({ x: box.x + x - w / 2, y: box.y + y - 15, w, h: 21 });
  for (const id of ["#pill", "#zooms"]) {
    const el = $(id); if (el.hidden) continue;
    const b = el.getBoundingClientRect(), r = rect();
    if (r.x < b.right && r.x + r.w > b.left && r.y < b.bottom && r.y + r.h > b.top) y = id === "#pill" ? b.bottom - box.y + 20 : b.top - box.y - 10;
  }
  ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - 15, w, 21, 6) : ctx.rect(x - w / 2, y - 15, w, 21); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillText(t, x, y);
  drawnLabels.push({ t, ...rect() });
}

// ---------- 안내 문장 / 목소리 / 소리 ----------
function say(main, sub, go, force) {
  $("#sayMain").textContent = main; $("#saySub").textContent = sub || "";
  $("#pill").classList.toggle("go", !!go);
  if (force) shownMain = main;
}
function unlockVoice() { try { speechSynthesis.speak(new SpeechSynthesisUtterance(" ")); } catch {} }
function speak(text) {
  if (!opts.voice || !("speechSynthesis" in window) || text === "준비 중…") return;
  const now = performance.now();
  if ((text === lastSpoken && now - lastSpeakAt < 6000) || now - lastSpeakAt < 1600) return;
  lastSpoken = text; lastSpeakAt = now;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = "ko-KR"; u.rate = 1.05; speechSynthesis.speak(u);
}
let actx = null;
function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch {} }
function beep(f = 880, d = 0.08) {
  if (!actx || actx.state !== "running") return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.frequency.value = f; g.gain.setValueAtTime(0.12, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + d);
  o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + d);
}

// ---------- 촬영 ----------
const cap = document.createElement("canvas");
const capEngine = createBeauty(cap);
let shotCount = 0;
// 연타해도 한 장만: 앞 사진 처리가 끝날 때까지, 그리고 확인 화면이 떠 있는 동안 다음 누름은 무시
$("#shutter").onclick = async () => {
  if (capturing || !$("#review").hidden) return;
  capturing = true; unlockAudio();
  try { await capture(); } finally { capturing = false; }
};
async function capture() {
  const c = crop(); if (!c) return;
  const s = Math.min(1, 4096 / Math.max(c.cw, c.ch));
  cap.width = Math.round(c.cw * s); cap.height = Math.round(c.ch * s);
  const mir = mirrored() && opts.mirror;
  // 보정본과 원본(비교용)을 같은 프레임에서 바로 이어서 만든다
  capEngine.render(video, c, beauty(), mir);
  const pBlob = new Promise((r) => cap.toBlob(r, "image/jpeg", 0.95));
  let pOrig = null;
  if (opts.preset !== "none" && capEngine.gl) {
    capEngine.render(video, c, PRESETS.none, mir);
    pOrig = new Promise((r) => cap.toBlob(r, "image/jpeg", 0.92));
  }
  const [blob, orig] = await Promise.all([pBlob, pOrig]);
  if (!blob) return;
  shotCount++;
  const shot = { blob, url: URL.createObjectURL(blob), orig: orig ? URL.createObjectURL(orig) : null, thumb: null, at: Date.now(), saved: false };
  makeThumb(shot);
  shots.push(shot);
  // 비교용 원본은 최근 3장만 보관 (메모리 절약)
  shots.slice(0, -3).forEach((o) => { if (o.orig) { URL.revokeObjectURL(o.orig); o.orig = null; } });
  if (shots.length > 30) { const old = shots.shift(); URL.revokeObjectURL(old.url); if (old.thumb) URL.revokeObjectURL(old.thumb); }
  $("#thumbImg").src = shot.thumb || shot.url;
  const fl = $("#flash"); fl.classList.add("on"); setTimeout(() => fl.classList.remove("on"), 60);
  beep(1400, 0.05);
  // 찍자마자 다른 앱으로 갔으면 확인 화면은 띄우지 않는다 (사진은 목록에 남음)
  if (document.visibilityState === "visible") openReview(shot);
}
// 목록용 작은 사진은 확인 화면을 띄운 뒤 천천히 만든다 (메모리 절약)
function makeThumb(shot) {
  const img = new Image();
  img.onload = () => {
    const tc = Object.assign(document.createElement("canvas"), { width: 360, height: Math.round(360 * img.naturalHeight / img.naturalWidth) });
    tc.getContext("2d").drawImage(img, 0, 0, tc.width, tc.height);
    tc.toBlob((tb) => { if (!tb) return; shot.thumb = URL.createObjectURL(tb); if (shots[shots.length - 1] === shot) $("#thumbImg").src = shot.thumb; }, "image/jpeg", 0.8);
  };
  setTimeout(() => (img.src = shot.url), 300);
}
let holdSave = false; // 공유가 안 되는 폰: 길게 눌러 저장해야 하니 비교 끔
function openReview(s) {
  current = s; holdSave = false; showOrig(false);
  $("#reviewImg").src = s.url; $("#reviewHint").textContent = "";
  $("#compareHint").hidden = !s.orig;
  $(".review-photo").classList.toggle("compare", !!s.orig);
  $("#review").hidden = false;
}
// 사진을 누르고 있는 동안 보정 전 원본
function showOrig(on) {
  const img = $("#reviewImg");
  on = on && current && current.orig && !holdSave;
  img.src = on ? current.orig : current ? current.url : "";
  $("#origTag").hidden = !on;
}
{
  const ph = $(".review-photo");
  const down = (e) => { if (!current || !current.orig || holdSave) return; if (e.cancelable && e.type === "touchstart") e.preventDefault(); showOrig(true); };
  const up = () => { if (!$("#origTag").hidden) showOrig(false); };
  ph.addEventListener("pointerdown", down);
  ph.addEventListener("touchstart", down, { passive: false });
  for (const ev of ["pointerup", "pointercancel", "pointerleave", "touchend", "touchcancel"]) ph.addEventListener(ev, up);
  ph.addEventListener("contextmenu", (e) => { if (!holdSave) e.preventDefault(); });
}
$("#retake").onclick = () => { showOrig(false); $("#review").hidden = true; };
$("#saveBtn").onclick = async () => {
  if (!current || saving) return;
  saving = true;
  try { if (await save(current)) { current.saved = true; $("#review").hidden = true; } }
  finally { saving = false; }
};

// 사진첩 저장: 공유 화면에서 '이미지 저장'을 누르게 안내. 안 되면 길게 눌러 저장.
async function save(s) {
  const name = `insaengshot_${new Date(s.at).toISOString().replace(/[-:T]/g, "").slice(0, 14)}.jpg`;
  const file = new File([s.blob], name, { type: "image/jpeg" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); toast("사진첩을 확인해 보세요"); return true; }
    catch (e) { if (e.name === "AbortError") return false; }
  }
  holdSave = true; showOrig(false);
  $(".review-photo").classList.remove("compare"); $("#compareHint").hidden = true;
  $("#reviewHint").textContent = "사진을 길게 눌러 '사진 앱에 저장'을 눌러요";
  return false;
}

$("#galleryBtn").onclick = () => {
  const g = $("#galleryGrid");
  g.innerHTML = shots.length ? "" : '<p class="empty">아직 찍은 사진이 없어요</p>';
  [...shots].reverse().forEach((s) => {
    const b = document.createElement("button");
    b.innerHTML = '<img alt="찍은 사진">' + (s.saved ? "" : '<span class="unsaved">저장 안 함</span>');
    b.querySelector("img").src = s.thumb || s.url;
    b.onclick = () => { $("#gallery").hidden = true; openReview(s); }; g.appendChild(b);
  });
  $("#gallery").hidden = false;
};
$("#closeGallery").onclick = () => ($("#gallery").hidden = true);

// ---------- 피부톤 버튼 (원본 ↔ 피부톤) ----------
if (!engine.gl) opts.preset = "none";
function syncBeauty() {
  const on = opts.preset !== "none", b = $("#beautyBtn");
  b.setAttribute("aria-pressed", on ? "true" : "false");
  b.setAttribute("aria-label", on ? "피부톤 보정 켜짐, 눌러서 원본" : "원본, 눌러서 피부톤 보정");
  $("#beautyLbl").textContent = on ? "피부톤" : "원본";
}
$("#beautyBtn").onclick = () => {
  if (!engine.gl) { toast("이 폰에서는 피부톤 보정을 쓸 수 없어요"); return; }
  opts.preset = opts.preset === "none" ? "natural" : "none"; saveOpts(); syncBeauty();
  toast(opts.preset === "none" ? "원본" : "피부톤 보정");
};
syncBeauty();

// ---------- 구도선 (격자 버튼: 누르면 켜고 끄기, 길게 누르면 진하기) ----------
function syncGuides() {
  const pct = Math.round(opts.guideOp * 100);
  for (const id of ["#popOp", "#optOp"]) $(id).value = pct;
  for (const id of ["#popOpVal", "#optOpVal"]) $(id).textContent = pct + "%";
  for (const id of ["#popEx", "#optEx"]) $(id).checked = !!opts.example;
  $("#gridBtn").setAttribute("aria-pressed", opts.guides ? "true" : "false");
}
for (const id of ["#popOp", "#optOp"]) $(id).addEventListener("input", (e) => { opts.guideOp = +e.target.value / 100; opts.guides = true; saveOpts(); syncGuides(); });
for (const id of ["#popEx", "#optEx"]) $(id).addEventListener("change", (e) => { opts.example = e.target.checked; if (opts.example) opts.guides = true; saveOpts(); syncGuides(); });
{
  // 인식 모델을 불러오는 동안 타이머가 늦을 수 있어, 손을 뗄 때 누른 시간으로도 판단한다
  const g = $("#gridBtn"); let timer = 0, longed = false, downAt = 0;
  g.addEventListener("pointerdown", (e) => { longed = false; downAt = e.timeStamp; clearTimeout(timer); timer = setTimeout(() => { longed = true; openPop(); }, 480); });
  g.addEventListener("pointerup", (e) => { clearTimeout(timer); if (!longed && downAt && e.timeStamp - downAt >= 480) { longed = true; openPop(); } downAt = 0; });
  for (const ev of ["pointerleave", "pointercancel"]) g.addEventListener(ev, () => { clearTimeout(timer); downAt = 0; });
  g.addEventListener("contextmenu", (e) => e.preventDefault());
  g.addEventListener("click", () => {
    if (longed) { longed = false; return; }
    if (!$("#guidePop").hidden) { $("#guidePop").hidden = true; return; }
    opts.guides = !opts.guides; saveOpts(); syncGuides();
    toast(opts.guides ? "구도선 켬 · 길게 누르면 진하기" : "구도선 끔");
  });
}
function openPop() {
  const p = $("#guidePop"), b = $("#gridBtn").getBoundingClientRect();
  p.style.left = Math.max(8, b.left) + "px"; p.style.top = b.bottom + 6 + "px";
  p.hidden = false;
}
document.addEventListener("pointerdown", (e) => { const p = $("#guidePop"); if (!p.hidden && !p.contains(e.target) && !$("#gridBtn").contains(e.target)) p.hidden = true; });
syncGuides();

// ---------- 설정 ----------
const bind = (id, key) => {
  const el = $(id); el.checked = !!opts[key];
  el.onchange = () => {
    opts[key] = el.checked; saveOpts();
    if (key === "voice") { if (opts.voice) unlockVoice(); else if (window.speechSynthesis) speechSynthesis.cancel(); }
  };
};
bind("#optVoice", "voice"); bind("#optMirror", "mirror");
function syncRatio() { document.querySelectorAll("#optRatio button").forEach((b) => b.setAttribute("aria-checked", b.dataset.r === opts.ratio ? "true" : "false")); }
document.querySelectorAll("#optRatio button").forEach((b) => (b.onclick = () => { opts.ratio = b.dataset.r; saveOpts(); syncRatio(); exKey = ""; relayout(); }));
syncRatio();
$("#settingsBtn").onclick = () => { $("#guidePop").hidden = true; $("#settings").hidden = false; };
$("#closeSettings").onclick = () => ($("#settings").hidden = true);
$("#showHowto").onclick = () => { $("#settings").hidden = true; openCoach(); };
document.querySelectorAll(".sheet").forEach((s) => s.addEventListener("click", (e) => { if (e.target === s) s.hidden = true; }));

let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2400); }

// ---------- 처음 한 번: 사용법 3단계 (누르면 다음) ----------
const COACH = [
  { el: "#modes", title: "모드", text: "옆으로 밀거나 눌러서 셀카·인물·카페·풍경을 골라요." },
  { el: "#carousel", title: "구도", text: "찍고 싶은 구도를 고르면 화면에 선과 점선이 나와요." },
  { el: "#shutter", title: "초록이면 찍기", text: "위쪽 안내대로 맞추면 셔터 테두리가 초록색이 돼요. 셔터는 직접 눌러요." },
];
let coachStep = 0;
function openCoach() { coachStep = 0; $("#coach").hidden = false; placeCoach(); }
function placeCoach() {
  const s = COACH[coachStep], r = $(s.el).getBoundingClientRect(), pad = 6;
  const hole = { x: Math.max(4, r.left - pad), y: r.top - pad, w: Math.min(innerWidth - 8, r.width + pad * 2), h: r.height + pad * 2 };
  if (s.el === "#shutter") { hole.x = r.left - pad; hole.w = r.width + pad * 2; }
  Object.assign($("#coachHole").style, { left: hole.x + "px", top: hole.y + "px", width: hole.w + "px", height: hole.h + "px", borderRadius: s.el === "#shutter" ? "50%" : "14px" });
  $("#coachNo").textContent = coachStep + 1; $("#coachTitle").textContent = s.title; $("#coachText").textContent = s.text;
  $("#coachBox").style.bottom = innerHeight - hole.y + 14 + "px";
}
$("#coach").addEventListener("click", () => {
  if (++coachStep >= COACH.length) { $("#coach").hidden = true; opts.seenCoach = true; saveOpts(); return; }
  placeCoach();
});

// ---------- 다른 앱 갔다 돌아왔을 때 ----------
async function wake() { try { if ("wakeLock" in navigator) await navigator.wakeLock.request("screen"); } catch {} }
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  wake();
  const t = stream && stream.getVideoTracks()[0];
  if (!t || t.readyState === "ended" || t.muted) startCamera(); else video.play().catch(() => {});
});
document.addEventListener("click", wake, { once: true });

// ---------- 시작: 바로 카메라 ----------
setMode(mode, true);
if (!opts.seenCoach) requestAnimationFrame(() => requestAnimationFrame(openCoach));

// 테스트용 (주소에 ?test 가 있을 때만)
if (TEST) {
  const C1 = { vw: 1, vh: 1, cw: 1, ch: 1, ox: 0, oy: 0 };
  const run = (id, fn) => {
    for (const key in ema) delete ema[key];
    const prev = [item, facing, { ...res }, itemAt, shortSince];
    item = ITEM[id]; facing = MODES[item.mode].cam;
    try { return fn(); } finally { [item, facing] = prev; for (const kk in res) delete res[kk]; Object.assign(res, prev[2]); itemAt = prev[3]; shortSince = prev[4]; }
  };
  window.__isc_test = {
    ITEMS, ITEM, MODES,
    // 사람 구도 (pts = 포즈 33점, 사진 좌표)
    person(id, pts, k = 1) {
      return run(id, () => {
        for (const kk in res) delete res[kk];
        res.pose = pts ? { landmarks: [pts] } : null;
        const it = ITEM[id];
        const r = it.kind === "half" ? halfPos(C1, k) : it.kind === "full" ? fullPos(C1, k) : it.kind === "bust" ? bustPos(C1, k, it) : bodyPos(C1, k, it);
        return { ...r, target: target && { ...target } };
      });
    },
    // 사람이 안 보인 채로 ms 지났을 때 (작은 인물·노을·T자)
    loose(id, ms) {
      return run(id, () => { for (const kk in res) delete res[kk]; const now = 100000; itemAt = now - ms; seenAt.pose = 0; return looseBody(C1, 1, ITEM[id], now); });
    },
    // 카페 (dets = [{cat,x,y,w,h}] 사진 좌표, pose = 포즈 점, lostMs = 아무것도 안 보인 시간, shortMs = 개수 모자란 시간)
    cafe(id, dets, o = {}) {
      return run(id, () => {
        for (const kk in res) delete res[kk];
        if (o.pose) res.pose = { landmarks: [o.pose] };
        const now = 100000; itemAt = now - (o.lostMs || 0); seenAt.object = 0; seenAt.pose = o.pose ? now : 0;
        if (o.poseLostMs != null) itemAt = Math.min(itemAt, now - o.poseLostMs);
        shortSince = o.shortMs ? now - o.shortMs : 0;
        const r = cafePos(C1, o.k || 1, ITEM[id], dets.map((d) => ({ score: 0.8, ...d })), now);
        return { ...r, target: target && JSON.parse(JSON.stringify(target)), live: live && JSON.parse(JSON.stringify(live)) };
      });
    },
    // 기울기 (beta, gamma) → 각도 판정
    angle(id, beta, gamma) {
      return run(id, () => { const o = orientFrom(beta, gamma), prevO = orient, prevSt = st.angle; orient = o; st.angle = false;
        try { const r = checkAngle(); return { ...r, v: -o.up, roll: o.roll, target: angleOf(item) }; } finally { orient = prevO; st.angle = prevSt; } });
    },
    angleOf: (id) => angleOf(ITEM[id]), horizonTilt, orientFrom,
    flip(id, on) { opts.flips[id] = !!on; },
    select(m, id) { setMode(m); if (id) selectItem(ITEM[id]); },
    labels: () => drawnLabels.slice(),
    box: () => ({ ...box }),
    state: () => ({ mode, item: item && item.id, facing, shots: shots.length, shotCount, review: !$("#review").hidden, st: { ...st }, target, live, orient,
      main: $("#sayMain").textContent, sub: $("#saySub").textContent, zoom: zoomNow, zoomLevels: zoomLevels.slice(), opts: JSON.parse(JSON.stringify(opts)), lm: Object.keys(lm).filter((k) => lm[k]), lmFail: { ...lmFail } }),
  };
}

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
