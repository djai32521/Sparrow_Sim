/* 참새 시뮬레이터 — Google AI Studio(Gemini API) + Three.js 3D 비행 어드벤처
 * 서버 없이 브라우저에서 Gemini REST API를 직접 호출합니다(키가 없으면 기본 모험으로 플레이). */
import * as THREE from "three";

const $ = (s) => document.querySelector(s);
const API = "https://generativelanguage.googleapis.com/v1beta/models/";
const Q = new URLSearchParams(location.search);
const DEMO = Q.has("demo");
const state = {
  lang: Q.get("lang") || localStorage.getItem("sparrow.lang") || "ko",
  key: localStorage.getItem("sparrow.key") || "",
  model: localStorage.getItem("sparrow.model") || "gemini-2.5-flash",
  sound: localStorage.getItem("sparrow.sound") !== "off",
  adv: null, source: "demo",
};
const t = (k, v = {}) => String(I18N[state.lang][k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? "");
const L = () => I18N[state.lang];
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), 2600); }
function pop(msg) { const el = $("#pop"); el.textContent = msg; el.classList.remove("on"); void el.offsetWidth; el.classList.add("on"); }

/* ---------- Gemini ---------- */
const LANDMARKS = ["bell_tower", "fountain", "windmill", "bakery", "bridge", "garden"];
const TYPES = ["collect", "ring", "deliver", "hoops"];
async function gemini(text, schema, temperature = 0.9) {
  if (!state.key) throw new Error(t("needKey"));
  const body = { contents: [{ role: "user", parts: [{ text }] }], generationConfig: { temperature } };
  if (schema) Object.assign(body.generationConfig, { responseMimeType: "application/json", responseSchema: schema });
  const r = await fetch(API + encodeURIComponent(state.model) + ":generateContent", {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": state.key }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.statusText);
  const out = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return schema ? JSON.parse(out) : out;
}
const ADV_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING", description: "모험 제목(짧게)" },
    intro: { type: "STRING", description: "2~3문장 동화풍 도입부" },
    missions: {
      type: "ARRAY", minItems: 4, maxItems: 6,
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          story: { type: "STRING", description: "1~2문장 미션 설명" },
          type: { type: "STRING", enum: TYPES, description: "collect=주변 물건 6개 모으기, ring=랜드마크의 빛나는 고리 통과, deliver=landmark에서 받아 toLandmark로 전달, hoops=바람 고리 5개 연속 통과" },
          landmark: { type: "STRING", enum: LANDMARKS },
          toLandmark: { type: "STRING", enum: LANDMARKS, description: "deliver일 때 목적지(landmark와 달라야 함)" },
          item: { type: "STRING", description: "모으거나 전달할 물건 이름(짧게)" },
        },
        required: ["title", "story", "type", "landmark", "item"],
      },
    },
  },
  required: ["title", "intro", "missions"],
};
function sanitizeAdv(a) {
  a.missions = (a.missions || []).filter((m) => TYPES.includes(m.type) && LANDMARKS.includes(m.landmark)).slice(0, 6);
  a.missions.forEach((m) => { if (m.type === "deliver" && (!LANDMARKS.includes(m.toLandmark) || m.toLandmark === m.landmark)) m.toLandmark = LANDMARKS.find((x) => x !== m.landmark); });
  return a;
}
async function genAdventure() {
  if (!state.key) { toast(t("needKey")); openKey(); return; }
  const btn = $("#genBtn"); btn.disabled = true; $("#advIntro").textContent = t("generating");
  try {
    const theme = $("#themeIn").value.trim() || (state.lang === "ko" ? "평화로운 봄날의 작은 소동" : "a small commotion on a peaceful spring day");
    const a = await gemini(`당신은 동화 작가이자 게임 디자이너입니다. 다락방을 탈출한 참새가 동화풍 유럽 마을을 날며 수행할 미션 체인을 만드세요.
테마: "${theme}"
- 마을 랜드마크: bell_tower(종탑), fountain(분수 광장), windmill(풍차), bakery(빵집), bridge(강 위 돌다리), garden(꽃 정원)
- 미션 5개. type을 골고루 섞고(collect/ring/deliver/hoops), 같은 랜드마크가 연달아 나오지 않게
- 등장인물은 마을 사람·동물(실존 인물·브랜드 금지), 따뜻하고 재치 있게
- 모든 텍스트는 ${t("lang")}로 작성`, ADV_SCHEMA);
    sanitizeAdv(a);
    if (a.missions.length < 2) throw new Error("empty");
    state.adv = a; state.source = "ai"; renderBrief(); toast(t("genDone", { t: a.title }));
  } catch (e) { toast(`${t("fail")}: ${e.message}`); renderBrief(); }
  btn.disabled = false;
}
async function genDiary() {
  const box = $("#diary"), btn = $("#diaryBtn"), s = summary();
  if (DEMO || !state.key) {
    if (!DEMO && !state.key) { toast(t("needKey")); openKey(); return; }
    box.classList.remove("muted"); box.innerHTML = esc(demoDiary(s)).replace(/\n/g, "<br>"); return;
  }
  btn.disabled = true; box.classList.add("muted"); box.textContent = t("thinking");
  try {
    const text = await gemini(`당신은 작은 참새 '${state.lang === "ko" ? "포포" : "Popo"}'입니다. 오늘 비행 기록(JSON)을 바탕으로 ${t("lang")}로 그림책 한 페이지 같은 일기를 쓰세요.
형식: 마크다운 없이 4~6문장. 미션 이름 중 두 개 이상을 자연스럽게 언급하고, 비행 시간·부딪힌 횟수 같은 숫자를 하나 이상 넣고, 내일의 작은 다짐으로 끝맺기.
기록: ${JSON.stringify(s)}`, null, 0.9);
    box.classList.remove("muted"); box.innerHTML = esc(text).replace(/\n/g, "<br>");
  } catch (e) { box.textContent = `${t("fail")}: ${e.message}`; }
  btn.disabled = false;
}
function demoDiary(s) {
  const date = new Date().toLocaleDateString(state.lang === "ko" ? "ko-KR" : "en-US", { month: "long", day: "numeric" });
  return t("demoDiary", { date, time: fmt(s.seconds), missions: s.missions, items: s.items, bumpLine: s.bumps ? t("bumpN", { n: s.bumps }) : t("bump0") });
}

/* ---------- 사운드(WebAudio 합성) ---------- */
let AC = null;
function tone(f0, f1, d, type = "sine", vol = 0.15, delay = 0) {
  if (!state.sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + d);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + d + 0.05);
  } catch { /* 오디오 미지원 */ }
}
const chirp = () => { tone(2600, 3800, 0.08, "sine", 0.1); tone(3000, 4200, 0.07, "sine", 0.08, 0.1); };
const ding = () => { tone(1046, 1046, 0.25, "triangle", 0.15); tone(1568, 1568, 0.3, "triangle", 0.1, 0.08); };
const bell = () => { for (const [f, v] of [[392, 0.2], [784, 0.08], [1176, 0.05], [523, 0.06]]) tone(f, f * 0.995, 2.2, "sine", v); };
const thud = () => tone(180, 60, 0.18, "triangle", 0.2);

/* ---------- 월드 ---------- */
let seed = 1225;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let q = Math.imul(seed ^ (seed >>> 15), 1 | seed); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const canvas = $("#cv");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffe6c9, 90, 260);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);

// 하늘 돔(그라디언트 셰이더)
scene.add(new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color("#7fbef0") }, mid: { value: new THREE.Color("#cfe7f7") }, bot: { value: new THREE.Color("#ffe0bd") } },
  vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: "uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.15 ? mix(mid, top, smoothstep(0.15, 0.7, h)) : mix(bot, mid, smoothstep(-0.05, 0.15, h)); gl_FragColor = vec4(c,1.0); }",
})));
scene.add(new THREE.HemisphereLight(0xfff2de, 0x8fbf7a, 1.15));
const sun = new THREE.DirectionalLight(0xfff0d6, 1.9);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 260 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o });
const add = (geo, m, x = 0, y = 0, z = 0, parent = scene, cast = true) => {
  const mesh = new THREE.Mesh(geo, typeof m === "string" ? mat(m) : m); mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh;
};
const colliders = []; // {x,z,r,y0,y1}

// 지형: 마을은 평지, 바깥은 언덕
const RIVER_Z = (x) => 46 + Math.sin(x * 0.03) * 6;
function groundH(x, z) {
  const r = Math.hypot(x, z);
  let h = Math.max(0, r - 95) * 0.32 + Math.max(0, r - 95) ** 1.3 * 0.02;
  h += (Math.sin(x * 0.07) * Math.cos(z * 0.06) + Math.sin((x + z) * 0.031)) * Math.min(1, Math.max(0, r - 70) / 40) * 2.2;
  return h;
}
const terrainGeo = new THREE.PlaneGeometry(700, 700, 140, 140); terrainGeo.rotateX(-Math.PI / 2);
{
  const p = terrainGeo.attributes.position, col = [];
  const g1 = new THREE.Color("#a6d48b"), g2 = new THREE.Color("#7fb86a"), g3 = new THREE.Color("#cfe0a0");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = groundH(x, z); p.setY(i, h);
    const c = g1.clone().lerp(g2, Math.min(1, h / 25)).lerp(g3, (Math.sin(x * 0.2) * Math.sin(z * 0.17) + 1) * 0.12);
    col.push(c.r, c.g, c.b);
  }
  terrainGeo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); terrainGeo.computeVertexNormals();
}
const terrain = add(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), 0, 0, 0, scene, false);
// 강
{
  const g = new THREE.PlaneGeometry(220, 10, 110, 1); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + RIVER_Z(p.getX(i)));
  add(g, new THREE.MeshStandardMaterial({ color: "#6fb7e0", roughness: 0.25, metalness: 0.1 }), 0, 0.06, 0, scene, false);
}
// 광장 · 길
add(new THREE.CylinderGeometry(17, 17, 0.12, 40), "#ead9bd", 0, 0.03, 0, scene, false);
for (const a of [0, 1, 2, 3, 4, 5]) {
  const ang = a * Math.PI / 3 + 0.3, len = 70;
  const road = add(new THREE.BoxGeometry(5, 0.1, len), "#e3d2b4", Math.sin(ang) * (len / 2 + 14), 0.02, Math.cos(ang) * (len / 2 + 14), scene, false);
  road.rotation.y = ang;
}

// 반목조(하프팀버) 벽 텍스처
function timberTex(bg) {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#6b4a32";
  for (const [x, y, w, h] of [[0, 0, 256, 14], [0, 242, 256, 14], [0, 120, 256, 12], [0, 0, 14, 256], [242, 0, 14, 256], [121, 0, 12, 256]]) g.fillRect(x, y, w, h);
  g.lineWidth = 10; g.strokeStyle = "#6b4a32";
  g.beginPath(); g.moveTo(14, 132); g.lineTo(121, 242); g.moveTo(242, 132); g.lineTo(133, 242); g.stroke();
  for (const [x, y] of [[40, 34], [160, 34]]) { g.fillStyle = "#fffaf0"; g.fillRect(x - 6, y - 6, 68, 68); g.fillStyle = "#8ec5e8"; g.fillRect(x, y, 56, 56); g.fillStyle = "#fffaf0"; g.fillRect(x + 25, y, 6, 56); g.fillRect(x, y + 25, 56, 6); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx;
}
const WALLS = ["#fff4e0", "#ffe3e3", "#fff0c2", "#e8f1ff", "#f3ead8"].map((c) => new THREE.MeshStandardMaterial({ map: timberTex(c), roughness: 0.95 }));
const ROOFS = ["#c8553d", "#a23b3b", "#5b6c8f", "#d17a3f", "#7a4b3a"].map((c) => mat(c, { flatShading: true }));
function prismRoof(w, d, h, m) {
  const g = new THREE.CylinderGeometry(1, 1, d, 3); g.rotateX(-Math.PI / 2); g.scale(w / 1.732, h / 1.5, 1);
  const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
function house(x, z, rotY, o = {}) {
  const w = o.w ?? 6 + rnd() * 3, d = o.d ?? 6 + rnd() * 3, wh = o.h ?? 6 + Math.floor(rnd() * 3) * 2.5, rh = o.rh ?? 4 + rnd() * 2;
  const g = new THREE.Group(); g.position.set(x, groundH(x, z), z); g.rotation.y = rotY; scene.add(g);
  add(new THREE.BoxGeometry(w, wh, d), o.wall ?? pick(WALLS), 0, wh / 2, 0, g);
  const roof = prismRoof(w + 1, d + 0.8, rh, o.roof ?? pick(ROOFS)); roof.position.y = wh + rh / 3; g.add(roof);
  add(new THREE.BoxGeometry(1.4, 2.4, 0.2), "#7a4f33", 0, 1.2, d / 2 + 0.1, g);
  if (o.chimney ?? rnd() < 0.5) add(new THREE.BoxGeometry(1, 3, 1), "#9c5b45", w * 0.25, wh + rh * 0.55, -d * 0.15, g);
  colliders.push({ x, z, r: Math.max(w, d) / 2 + 0.4, y0: -5, y1: wh + rh * 0.6 });
  return { g, w, d, wh, rh };
}

// 랜드마크
const LM = {};
// 분수 광장
{
  const g = new THREE.Group(); scene.add(g);
  add(new THREE.CylinderGeometry(5.5, 6, 1, 24), "#d8c7a8", 0, 0.5, 0, g);
  add(new THREE.CylinderGeometry(5, 5, 0.2, 24), mat("#7cc4ea", { roughness: 0.2 }), 0, 0.95, 0, g, false);
  add(new THREE.CylinderGeometry(0.7, 1, 3.4, 12), "#d8c7a8", 0, 2.4, 0, g);
  add(new THREE.CylinderGeometry(2.4, 1.2, 0.8, 16), "#d8c7a8", 0, 4.2, 0, g);
  const spout = add(new THREE.ConeGeometry(1.2, 2, 12, 1, true), mat("#bfe6ff", { transparent: true, opacity: 0.7 }), 0, 5.5, 0, g, false);
  spout.rotation.x = Math.PI;
  colliders.push({ x: 0, z: 0, r: 5.8, y0: -5, y1: 5 });
  LM.fountain = { pos: new THREE.Vector3(0, 0, 0), airY: 4, drop: new THREE.Vector3(0, 7.5, 0), ring: new THREE.Vector3(0, 9, 0) };
}
// 종탑이 있는 교회
{
  const cx = -34, cz = -26, g = new THREE.Group(); g.position.set(cx, 0, cz); scene.add(g);
  add(new THREE.BoxGeometry(10, 9, 18), WALLS[4], 0, 4.5, 6, g);
  const r = prismRoof(11, 18.6, 6, ROOFS[2]); r.position.set(0, 9 + 2, 6); g.add(r);
  add(new THREE.BoxGeometry(6, 20, 6), "#efe4d0", 0, 10, -5, g);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new THREE.BoxGeometry(1, 6, 1), "#efe4d0", a * 2.5, 23, -5 + b * 2.5, g);
  add(new THREE.BoxGeometry(6.6, 0.8, 6.6), "#d9ccb4", 0, 26.4, -5, g);
  const spire = add(new THREE.ConeGeometry(4.4, 11, 4), ROOFS[2], 0, 32.3, -5, g); spire.rotation.y = Math.PI / 4;
  const bellM = add(new THREE.CylinderGeometry(0.7, 1.5, 2.2, 16, 1, true), mat("#d4a537", { metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide }), 0, 23.8, -5, g);
  LM.bell = bellM;
  colliders.push({ x: cx, z: cz + 6, r: 6.5, y0: -5, y1: 12 }, { x: cx, z: cz - 5, r: 3.6, y0: -5, y1: 20.2 }, { x: cx, z: cz - 5, r: 3.2, y0: 26, y1: 34 });
  const c = new THREE.Vector3(cx, 23, cz - 5);
  LM.bell_tower = { pos: new THREE.Vector3(cx, 0, cz), airY: 16, drop: c.clone(), ring: c.clone(), ringAxis: "x" };
}
// 풍차
let blades;
{
  const cx = 52, cz = -40, gy = groundH(cx, cz), g = new THREE.Group(); g.position.set(cx, gy, cz); g.rotation.y = -0.6; scene.add(g);
  add(new THREE.CylinderGeometry(2.6, 4.2, 15, 10), "#f2e6d0", 0, 7.5, 0, g);
  const cap = add(new THREE.ConeGeometry(3.4, 4, 10), ROOFS[0], 0, 17, 0, g);
  blades = new THREE.Group(); blades.position.set(0, 14.5, 3.4); g.add(blades);
  for (let k = 0; k < 4; k++) { const b = new THREE.Group(); b.rotation.z = (k * Math.PI) / 2; blades.add(b); add(new THREE.BoxGeometry(0.5, 9, 0.15), "#8a6a4a", 0, 4.8, 0, b); add(new THREE.BoxGeometry(1.8, 6.5, 0.08), "#fff8ec", 1.1, 5.6, 0.05, b); }
  add(new THREE.SphereGeometry(0.8, 12, 8), "#6b4a32", 0, 0, 0, blades);
  colliders.push({ x: cx, z: cz, r: 4.4, y0: -5, y1: gy + 19 });
  LM.windmill = { pos: new THREE.Vector3(cx, gy, cz), airY: gy + 15, drop: new THREE.Vector3(cx + Math.sin(-0.6) * 6, gy + 6, cz + Math.cos(-0.6) * 6), ring: new THREE.Vector3(cx + Math.sin(-0.6) * 9, gy + 14.5, cz + Math.cos(-0.6) * 9), ringRot: -0.6 };
}
// 빵집
const smokes = [];
{
  const bx = 28, bz = 16, rot = Math.atan2(-bx, -bz);
  const h = house(bx, bz, rot, { w: 8, d: 8, h: 7, rh: 5, wall: WALLS[2], roof: ROOFS[3], chimney: false });
  add(new THREE.BoxGeometry(1.3, 4, 1.3), "#9c5b45", 2, 9.5, -1.5, h.g);
  const sign = add(new THREE.CylinderGeometry(1, 1, 0.2, 16), "#e9b44c", 0, 4.4, 4.3, h.g); sign.rotation.x = Math.PI / 2;
  const chim = new THREE.Vector3(2, 12, -1.5).applyMatrix4(h.g.matrixWorld.compose(h.g.position, h.g.quaternion, h.g.scale));
  for (let k = 0; k < 6; k++) { const s = add(new THREE.SphereGeometry(0.8, 8, 6), mat("#ffffff", { transparent: true, opacity: 0.6 }), chim.x, chim.y + k * 1.4, chim.z, scene, false); s.userData = { k, base: chim }; smokes.push(s); }
  LM.bakery = { pos: new THREE.Vector3(bx, 0, bz), airY: 15, drop: chim.clone().add(new THREE.Vector3(0, 3, 0)), ring: chim.clone().add(new THREE.Vector3(0, 6, 0)) };
}
// 돌다리
{
  const bx = -8, bz = RIVER_Z(-8), g = new THREE.Group(); g.position.set(bx, 0, bz); scene.add(g);
  add(new THREE.BoxGeometry(5, 0.8, 16), "#cbbba0", 0, 1.6, 0, g);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.5, 1, 16), "#b8a68a", s * 2.3, 2.4, 0, g);
  const arch = add(new THREE.TorusGeometry(3.4, 0.7, 8, 16, Math.PI), "#b8a68a", 0, 0, 0, g); arch.rotation.y = Math.PI / 2;
  LM.bridge = { pos: new THREE.Vector3(bx, 0, bz), airY: 6, cr: 7, drop: new THREE.Vector3(bx, 5, bz), ring: new THREE.Vector3(bx, 7, bz), ringAxis: "x" };
}
// 꽃 정원
{
  const gx = -42, gz = 18, g = new THREE.Group(); g.position.set(gx, 0, gz); scene.add(g);
  add(new THREE.CylinderGeometry(12, 12, 0.15, 32), "#8fcf73", 0, 0.05, 0, g, false);
  const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.45, 0), mat("#ffffff", { flatShading: true }), 260);
  const m4 = new THREE.Matrix4(), cols = ["#ff7aa2", "#ffd166", "#b28dff", "#ff9f68", "#ffffff", "#7ad3ff"];
  for (let i = 0; i < 260; i++) { const a = rnd() * Math.PI * 2, r = 3 + rnd() * 8.5; m4.makeTranslation(Math.cos(a) * r, 0.5 + rnd() * 0.3, Math.sin(a) * r); fl.setMatrixAt(i, m4); fl.setColorAt(i, new THREE.Color(pick(cols))); }
  fl.castShadow = true; g.add(fl);
  // 정자
  for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; add(new THREE.CylinderGeometry(0.2, 0.2, 4, 6), "#ffffff", Math.cos(a) * 2.4, 2, Math.sin(a) * 2.4, g); }
  add(new THREE.ConeGeometry(3.4, 2.2, 6), "#b28dff", 0, 5.1, 0, g);
  colliders.push({ x: gx, z: gz, r: 3, y0: -5, y1: 6.2 });
  LM.garden = { pos: new THREE.Vector3(gx, 0, gz), airY: 3, cr: 6, drop: new THREE.Vector3(gx + 6, 2.5, gz), ring: new THREE.Vector3(gx, 9, gz) };
}
// 다락방 집(시계탑 집): 앞 박공에 동그란 창
let atticWin;
{
  const ax = 6, az = -24, rot = 0.25;
  const h = house(ax, az, rot, { w: 8, d: 9, h: 11, rh: 7, wall: WALLS[0], roof: ROOFS[1], chimney: true });
  const win = new THREE.Group(); win.position.set(0, 11 + 2.2, 4.75); h.g.add(win);
  add(new THREE.TorusGeometry(1.25, 0.22, 8, 24), "#6b4a32", 0, 0, 0.05, win);
  add(new THREE.CircleGeometry(1.2, 24), mat("#ffe9a8", { emissive: "#ffcf66", emissiveIntensity: 0.5 }), 0, 0, 0.02, win, false);
  h.g.updateMatrixWorld(true);
  atticWin = { pos: win.getWorldPosition(new THREE.Vector3()), yaw: rot };
  LM.attic = { pos: atticWin.pos.clone() };
}
// 마을 집들
const avoid = [[0, 0, 22], [-34, -26, 16], [52, -40, 12], [28, 16, 10], [-42, 18, 15], [6, -24, 10]];
for (let ring = 0; ring < 3; ring++) {
  const R = 30 + ring * 17, n = 10 + ring * 5;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + ring * 0.4 + (rnd() - 0.5) * 0.12, r = R + (rnd() - 0.5) * 5;
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar) || Math.abs(z - RIVER_Z(x)) < 11) continue;
    if (Math.abs(((a % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3) - 0.3) < 0.09) continue; // 길 비우기
    house(x, z, Math.atan2(-x, -z) + (rnd() - 0.5) * 0.3);
  }
}
// 나무(인스턴싱)
{
  const N = 260, trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.45, 2.4, 6), mat("#8a5a3b"), N);
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2, 5, 7), mat("#ffffff", { flatShading: true }), N);
  const ball = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.3, 0), mat("#ffffff", { flatShading: true }), N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  let i = 0;
  while (i < N) {
    const a = rnd() * Math.PI * 2, r = i < 60 ? 22 + rnd() * 70 : 95 + rnd() * 140;
    const x = Math.sin(a) * r, z = Math.cos(a) * r, y = groundH(x, z);
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar) || Math.abs(z - RIVER_Z(x)) < 7 || colliders.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 2)) continue;
    const s = 0.8 + rnd() * 0.7; sc.set(s, s, s);
    trunk.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y + 1.2 * s, z), q, sc));
    const pine = rnd() < 0.5;
    crown.setMatrixAt(i, pine ? m4.compose(new THREE.Vector3(x, y + 4.4 * s, z), q, sc) : hide);
    ball.setMatrixAt(i, pine ? hide : m4.compose(new THREE.Vector3(x, y + 3.8 * s, z), q, sc));
    const col = new THREE.Color(pick(pine ? ["#3f8f5a", "#4f9d63", "#2f7a4d"] : ["#76c06b", "#8fd17d", "#5fae5d"]));
    crown.setColorAt(i, col); ball.setColorAt(i, col);
    colliders.push({ x, z, r: 1.8 * s, y0: -5, y1: y + 6.5 * s });
    i++;
  }
  for (const m of [trunk, crown, ball]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }
}
// 구름
const clouds = [];
for (let k = 0; k < 16; k++) {
  const g = new THREE.Group(), a = rnd() * Math.PI * 2, r = 40 + rnd() * 160;
  g.position.set(Math.sin(a) * r, 55 + rnd() * 30, Math.cos(a) * r);
  for (let j = 0; j < 4; j++) add(new THREE.IcosahedronGeometry(4 + rnd() * 3, 1), mat("#ffffff", { flatShading: true, emissive: "#ffffff", emissiveIntensity: 0.25 }), j * 5 - 7, rnd() * 2, rnd() * 3, g, false);
  scene.add(g); clouds.push(g);
}

// 다락방(지하에 따로 만든 방 — 창문을 통과하면 마을로 이동)
const ATTIC = new THREE.Vector3(0, -120, 0), AW = 26, AH = 11, AD = 26;
const atticGroup = new THREE.Group(); atticGroup.position.copy(ATTIC); scene.add(atticGroup);
{
  const plank = (() => { const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); g.fillStyle = "#b48a62"; g.fillRect(0, 0, 256, 256); g.fillStyle = "#9c7550"; for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 3); for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(80,50,30,${0.05 + Math.random() * 0.08})`; g.fillRect(Math.random() * 256, Math.random() * 256, 60, 2); } const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(3, 2); tx.colorSpace = THREE.SRGBColorSpace; return tx; })();
  const room = new THREE.Mesh(new THREE.BoxGeometry(AW, AH, AD), new THREE.MeshStandardMaterial({ map: plank, side: THREE.BackSide, roughness: 1 }));
  room.position.y = AH / 2; atticGroup.add(room);
  for (let k = -2; k <= 2; k++) add(new THREE.BoxGeometry(AW, 0.8, 0.8), "#7a5638", 0, AH - 0.4, k * 5, atticGroup, false);
  const crate = (x, z, s) => add(new THREE.BoxGeometry(s, s, s), "#c9a06b", x, s / 2, z, atticGroup, false);
  crate(-8, -6, 3); crate(-8, -2.5, 2.2); crate(-5.6, -6, 2); crate(8, 4, 3.4); crate(8.5, 8, 2.4);
  add(new THREE.BoxGeometry(5, 2.4, 3), "#8a4f3a", -7, 1.2, 8, atticGroup, false);
  const lamp = new THREE.PointLight(0xffd59a, 40, 40, 1.6); lamp.position.set(0, AH - 2, 0); atticGroup.add(lamp);
  const win = new THREE.Group(); win.position.set(0, 6, -AD / 2 + 0.05); atticGroup.add(win);
  add(new THREE.TorusGeometry(2.2, 0.35, 8, 32), "#6b4a32", 0, 0, 0, win, false);
  add(new THREE.CircleGeometry(2.1, 32), mat("#fff3c4", { emissive: "#ffd36b", emissiveIntensity: 1.4 }), 0, 0, -0.02, win, false);
  add(new THREE.BoxGeometry(0.2, 4.2, 0.2), "#6b4a32", 0, 0, 0.05, win, false); add(new THREE.BoxGeometry(4.2, 0.2, 0.2), "#6b4a32", 0, 0, 0.05, win, false);
  const shaft = add(new THREE.CylinderGeometry(2, 3.4, 14, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff1c1, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }), 0, 4, -6, atticGroup, false);
  shaft.rotation.x = -1.2;
}
const ATTIC_WIN = ATTIC.clone().add(new THREE.Vector3(0, 6, -AD / 2));

// 참새
const bird = new THREE.Group(); scene.add(bird);
const body = new THREE.Group(); bird.add(body);
{
  const brown = mat("#9a6a3f"), cream = mat("#f1e2c8"), dark = mat("#3b2a1c");
  const b = add(new THREE.SphereGeometry(0.5, 16, 12), brown, 0, 0, 0, body); b.scale.set(0.95, 0.85, 1.35);
  const belly = add(new THREE.SphereGeometry(0.46, 16, 12), cream, 0, -0.1, 0.08, body); belly.scale.set(0.85, 0.75, 1.2);
  const head = add(new THREE.SphereGeometry(0.36, 16, 12), mat("#7d5436"), 0, 0.3, 0.6, body);
  add(new THREE.SphereGeometry(0.2, 12, 8), cream, 0.2, 0.25, 0.7, body).scale.set(0.6, 0.9, 0.8);
  add(new THREE.SphereGeometry(0.2, 12, 8), cream, -0.2, 0.25, 0.7, body).scale.set(0.6, 0.9, 0.8);
  add(new THREE.SphereGeometry(0.15, 10, 8), dark, 0, 0.08, 0.84, body).scale.set(1, 1, 0.5);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.06, 8, 6), dark, s * 0.2, 0.38, 0.88, body);
  const beak = add(new THREE.ConeGeometry(0.1, 0.28, 8), "#e0a63a", 0, 0.28, 1.0, body); beak.rotation.x = Math.PI / 2;
  const tail = add(new THREE.BoxGeometry(0.4, 0.06, 0.6), mat("#6d4a2e"), 0, 0.05, -0.85, body); tail.rotation.x = -0.25;
  head.userData.k = 1;
}
const wings = [-1, 1].map((s) => {
  const pivot = new THREE.Group(); pivot.position.set(s * 0.35, 0.15, 0.05); body.add(pivot);
  const w = add(new THREE.BoxGeometry(1.1, 0.06, 0.6), mat("#8a5a34"), s * 0.55, 0, 0, pivot);
  add(new THREE.BoxGeometry(0.5, 0.07, 0.5), mat("#4a3322"), s * 1.0, 0, -0.08, pivot);
  w.userData.s = s; pivot.userData.s = s; return pivot;
});
const carryItem = add(new THREE.OctahedronGeometry(0.25, 0), mat("#ffd166", { emissive: "#ffb703", emissiveIntensity: 0.5 }), 0, -0.45, 0.6, body); carryItem.visible = false;

/* ---------- 비행 상태 ---------- */
const F = { pos: bird.position, yaw: 0, pitch: 0, roll: 0, speed: 9, stamina: 1, inAttic: true, flapT: 0, bumpCD: 0, running: false, free: false, time: 0, bumps: 0, items: 0, done: 0 };
const keys = new Set();
const KEYMAP = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "flap", ShiftLeft: "flap" };
addEventListener("keydown", (e) => { if (KEYMAP[e.code] && (F.running || F.free)) { keys.add(KEYMAP[e.code]); e.preventDefault(); } });
addEventListener("keyup", (e) => KEYMAP[e.code] && keys.delete(KEYMAP[e.code]));
addEventListener("blur", () => keys.clear());
document.querySelectorAll(".pad button").forEach((b) => {
  const d = b.dataset.d;
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); keys.add(d); b.classList.add("on"); });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, () => { keys.delete(d); b.classList.remove("on"); });
});

function placeInAttic() {
  F.inAttic = true; sun.castShadow = false;
  F.pos.copy(ATTIC).add(new THREE.Vector3(0, 4, 8)); F.yaw = Math.PI; F.pitch = 0; F.speed = 6;
}
function exitAttic() {
  F.inAttic = false; sun.castShadow = true;
  const fwd = new THREE.Vector3(Math.sin(atticWin.yaw), 0, Math.cos(atticWin.yaw));
  F.pos.copy(atticWin.pos).addScaledVector(fwd, 2.5); F.yaw = atticWin.yaw; F.pitch = 0.1; F.speed = 10;
  camSnap = true;
  $("#flash").classList.add("on"); requestAnimationFrame(() => requestAnimationFrame(() => $("#flash").classList.remove("on")));
  chirp(); toast(t("escaped"));
}

/* ---------- 미션 ---------- */
const M = { list: [], idx: 0, phase: 0, count: 0, need: 0, targets: [] };
const tMat = { crumb: mat("#ffcf5c", { emissive: "#ffb703", emissiveIntensity: 0.6, flatShading: true }), hoop: mat("#ffd166", { emissive: "#ff9f1c", emissiveIntensity: 0.5 }), hoopDim: mat("#ffffff", { transparent: true, opacity: 0.35 }) };
function adventure() { return state.adv || L().demoAdv; }
function clearTargets() { M.targets.forEach((x) => scene.remove(x.mesh)); M.targets = []; }
function addTarget(kind, pos, opts = {}) {
  let mesh;
  if (kind === "crumb") { mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), tMat.crumb); }
  else if (kind === "hoop" || kind === "ring") {
    mesh = new THREE.Group();
    const tor = new THREE.Mesh(new THREE.TorusGeometry(kind === "ring" ? 2.6 : 2.4, 0.22, 10, 36), tMat.hoop); mesh.add(tor); mesh.userData.tor = tor;
    if (opts.rot != null) mesh.rotation.y = opts.rot;
  } else { // pick / drop: 빛기둥 + 보석
    mesh = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 60, 16, 1, true), new THREE.MeshBasicMaterial({ color: kind === "pick" ? 0xffd166 : 0x7ad3ff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 30; mesh.add(beam);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), mat(kind === "pick" ? "#ffd166" : "#7ad3ff", { emissive: kind === "pick" ? "#ffb703" : "#3fa9f5", emissiveIntensity: 0.6, flatShading: true }));
    mesh.add(gem); mesh.userData.gem = gem;
  }
  mesh.position.copy(pos); scene.add(mesh);
  const tg = { kind, mesh, pos: pos.clone(), r: kind === "crumb" ? 2 : kind === "ring" ? 3 : kind === "hoop" ? 2.8 : 3.2, ...opts };
  M.targets.push(tg); return tg;
}
function setupMission() {
  clearTargets(); M.phase = 0; M.count = 0; M.need = 1;
  const m = M.list[M.idx];
  if (!m) return;
  if (m.type === "escape") { addTarget("ring", ATTIC_WIN.clone().add(new THREE.Vector3(0, 0, 0.6))); }
  else {
    const lm = LM[m.landmark];
    if (m.type === "collect") {
      M.need = 6;
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.4; const cr = (lm.cr ?? 11) + (k % 2) * 3; addTarget("crumb", new THREE.Vector3(lm.pos.x + Math.sin(a) * cr, lm.airY + 1 + (k % 3) * 1.5, lm.pos.z + Math.cos(a) * cr)); }
    } else if (m.type === "ring") {
      addTarget("ring", lm.ring, { rot: lm.ringAxis === "x" ? Math.PI / 2 : lm.ringRot ?? 0 });
    } else if (m.type === "deliver") {
      M.need = 2; addTarget("pick", lm.drop);
    } else if (m.type === "hoops") {
      M.need = 5;
      for (let k = 0; k < 5; k++) {
        if (m.landmark === "bridge") { // 강을 따라 이어지는 바람길
          const x = lm.pos.x + (k - 2) * 13;
          addTarget("hoop", new THREE.Vector3(x, 5 + k * 0.9, RIVER_Z(x)), { rot: Math.PI / 2, seq: k }); continue;
        }
        const a = -1.2 + k * 0.6, R = 20;
        const p = new THREE.Vector3(lm.pos.x + Math.sin(a) * R, Math.max(lm.airY, 12) + 2 + k * 1.6, lm.pos.z + Math.cos(a) * R);
        addTarget("hoop", p, { rot: a + Math.PI / 2, seq: k });
      }
    }
  }
  renderMission();
}
function hitTarget(tg) {
  const m = M.list[M.idx];
  if (m.type === "hoops" && tg.seq !== M.count) return;
  scene.remove(tg.mesh); M.targets = M.targets.filter((x) => x !== tg);
  if (m.type === "escape") { exitAttic(); return completeMission(); }
  if (m.type === "collect") { M.count++; F.items++; ding(); if (M.count >= M.need) completeMission(); else renderMission(); return; }
  if (m.type === "ring") { bell(); pop("🔔"); return completeMission(); }
  if (m.type === "hoops") { M.count++; tone(660 + M.count * 110, 880 + M.count * 110, 0.2, "triangle", 0.12); if (M.count >= M.need) completeMission(); else renderMission(); return; }
  if (m.type === "deliver") {
    if (M.phase === 0) { M.phase = 1; M.count = 1; carryItem.visible = true; ding(); toast(t("got", { item: m.item })); addTarget("drop", LM[m.toLandmark].drop); renderMission(); }
    else { carryItem.visible = false; F.items++; M.count = 2; toast(t("dropped", { item: m.item })); completeMission(); }
  }
}
function completeMission() {
  F.done++; M.idx++;
  if (M.list[M.idx - 1].type !== "escape") { pop(t("missionClear")); tone(784, 784, 0.12, "triangle", 0.15); tone(1046, 1046, 0.12, "triangle", 0.15, 0.12); tone(1318, 1318, 0.3, "triangle", 0.15, 0.24); }
  if (M.idx >= M.list.length) return endAdventure();
  setupMission();
}
function renderMission() {
  const m = M.list[M.idx]; if (!m) return;
  $("#mStep").textContent = `${M.idx + 1}/${M.list.length}`;
  $("#mTitle").textContent = m.title; $("#mStory").textContent = m.story;
  let p;
  if (m.type === "escape") p = t("pEscape");
  else if (m.type === "collect") p = t("pCollect", { item: m.item, n: M.count, k: M.need });
  else if (m.type === "ring") p = `${t("pRing")} · ${L().lm[m.landmark]}`;
  else if (m.type === "hoops") p = t("pHoops", { n: M.count, k: M.need });
  else p = M.phase === 0 ? `${t("pPick", { item: m.item })} · ${L().lm[m.landmark]}` : `${t("pDrop", { item: m.item })} · ${L().lm[m.toLandmark]}`;
  $("#mProg").textContent = p;
  $("#mBar").style.width = (m.type === "escape" ? 0 : (M.count / M.need) * 100) + "%";
}
function summary() {
  return { seconds: Math.round(F.time), missions: Math.max(0, F.done - 1), items: F.items, bumps: F.bumps, adventure: adventure().title, missionTitles: adventure().missions.map((m) => m.title), theme: $("#themeIn").value || null };
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/* ---------- 루프 ---------- */
const tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
let camSnap = true, clock = 0;
function step(dt) {
  clock += dt;
  const active = F.running || F.free;
  if (F.running) F.time += dt;
  if (active) {
    const turn = (keys.has("left") ? 1 : 0) - (keys.has("right") ? 1 : 0);
    const climb = (keys.has("up") ? 1 : 0) - (keys.has("down") ? 1 : 0);
    const flapping = keys.has("flap") && F.stamina > 0.02;
    F.yaw += turn * 1.9 * dt;
    F.roll += (-turn * 0.6 - F.roll) * Math.min(1, dt * 5);
    F.pitch += (climb * 0.55 - F.pitch) * Math.min(1, dt * 3);
    const target = flapping ? 19 : 10 - F.pitch * 6;
    F.speed += (target - F.speed) * Math.min(1, dt * (flapping ? 2.5 : 0.8));
    F.stamina = Math.min(1, Math.max(0, F.stamina + (flapping ? -0.28 : 0.12) * dt));
    if (keys.has("flap") && F.stamina <= 0.02 && !step.tiredShown) { toast(t("tired")); step.tiredShown = true; }
    if (F.stamina > 0.3) step.tiredShown = false;
    fwd.set(Math.sin(F.yaw) * Math.cos(F.pitch), Math.sin(F.pitch), Math.cos(F.yaw) * Math.cos(F.pitch));
    F.pos.addScaledVector(fwd, F.speed * dt);
    F.flapT += dt * (flapping ? 22 : climb > 0 ? 14 : 4);
    // 충돌
    F.bumpCD -= dt;
    if (F.inAttic) {
      const l = F.pos.clone().sub(ATTIC); let hit = false;
      if (Math.abs(l.x) > AW / 2 - 1) { l.x = Math.sign(l.x) * (AW / 2 - 1); F.yaw = -F.yaw; hit = true; }
      if (l.z > AD / 2 - 1) { l.z = AD / 2 - 1; F.yaw = Math.PI - F.yaw; hit = true; }
      if (l.z < -AD / 2 + 1) { l.z = -AD / 2 + 1; F.yaw = Math.PI - F.yaw; hit = true; }
      l.y = Math.min(AH - 1, Math.max(0.8, l.y)); F.pos.copy(ATTIC).add(l);
      if (hit) bump();
    } else {
      const gh = groundH(F.pos.x, F.pos.z) + 0.7;
      if (F.pos.y < gh) { F.pos.y = gh; F.pitch = Math.max(F.pitch, 0.05); }
      if (F.pos.y > 90) F.pos.y = 90;
      for (const c of colliders) {
        if (F.pos.y < c.y0 || F.pos.y > c.y1) continue;
        const dx = F.pos.x - c.x, dz = F.pos.z - c.z, d = Math.hypot(dx, dz);
        if (d < c.r + 0.5) {
          const k = (c.r + 0.5) / (d || 1); F.pos.x = c.x + dx * k; F.pos.z = c.z + dz * k;
          if (F.pos.y > c.y1 - 1.5) F.pos.y = c.y1 + 0.2; else bump();
        }
      }
      const R = Math.hypot(F.pos.x, F.pos.z);
      if (R > 200) { const want = Math.atan2(-F.pos.x, -F.pos.z); let d = want - F.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); F.yaw += d * dt * 2; }
    }
    // 목표 판정
    if (F.running) for (const tg of [...M.targets]) if (F.pos.distanceTo(tg.pos) < tg.r) hitTarget(tg);
  } else F.flapT += dt * 4;
  // 새 모델
  bird.rotation.set(0, 0, 0); bird.rotation.order = "YXZ"; bird.rotation.y = F.yaw; bird.rotation.x = -F.pitch; bird.rotation.z = F.roll;
  const flap = Math.sin(F.flapT);
  wings.forEach((w) => { w.rotation.z = w.userData.s * (flap * 0.75 + 0.1); });
  body.position.y = Math.sin(F.flapT) * 0.05;
  // 연출
  blades.rotation.z += dt * 0.8;
  smokes.forEach((s) => { const u = ((clock * 0.35 + s.userData.k / 6) % 1); s.position.set(s.userData.base.x + u * 2, s.userData.base.y + u * 8, s.userData.base.z); s.scale.setScalar(0.6 + u * 1.6); s.material.opacity = 0.6 * (1 - u); });
  clouds.forEach((c, i) => { c.position.x += dt * (0.6 + (i % 3) * 0.2); if (c.position.x > 220) c.position.x = -220; });
  M.targets.forEach((tg) => {
    if (tg.kind === "crumb") { tg.mesh.rotation.y += dt * 2; tg.mesh.position.y = tg.pos.y + Math.sin(clock * 3 + tg.pos.x) * 0.25; }
    if (tg.mesh.userData.gem) { tg.mesh.userData.gem.rotation.y += dt * 2; tg.mesh.userData.gem.position.y = Math.sin(clock * 3) * 0.3; }
    if (tg.mesh.userData.tor) { const on = tg.seq == null || tg.seq === M.count; tg.mesh.userData.tor.material = on ? tMat.hoop : tMat.hoopDim; tg.mesh.scale.setScalar(on ? 1 + Math.sin(clock * 4) * 0.04 : 0.9); }
  });
  // 카메라
  const back = new THREE.Vector3(-Math.sin(F.yaw) * 6.5, 2.2 - F.pitch * 2, -Math.cos(F.yaw) * 6.5);
  const want = F.pos.clone().add(back);
  if (F.inAttic) { const l = want.clone().sub(ATTIC); l.x = Math.max(-AW / 2 + 0.5, Math.min(AW / 2 - 0.5, l.x)); l.z = Math.max(-AD / 2 + 0.5, Math.min(AD / 2 - 0.5, l.z)); l.y = Math.max(0.5, Math.min(AH - 0.5, l.y)); want.copy(ATTIC).add(l); }
  else want.y = Math.max(want.y, groundH(want.x, want.z) + 1);
  if (camSnap) { camera.position.copy(want); camSnap = false; } else camera.position.lerp(want, Math.min(1, dt * 4));
  camera.lookAt(tmp.copy(F.pos).add(new THREE.Vector3(Math.sin(F.yaw) * 4, 0.6, Math.cos(F.yaw) * 4)));
  sun.position.copy(F.pos).add(new THREE.Vector3(-40, 70, 30)); sun.target.position.copy(F.pos);
}
function bump() { if (F.bumpCD > 0) return; F.bumpCD = 1; F.bumps++; F.speed *= 0.5; thud(); chirp(); toast(t("bump")); }
let last = performance.now(), hudT = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt); renderer.render(scene, camera);
  if ((hudT += dt) > 0.1) { hudT = 0; hud(); }
  requestAnimationFrame(loop);
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 0.8 ? 75 : 62; camera.updateProjectionMatrix(); }
addEventListener("resize", resize);

/* ---------- HUD ---------- */
function hud() {
  $("#hTime").textContent = fmt(F.time);
  $("#hAlt").textContent = F.inAttic ? "🏠" : Math.round(F.pos.y - groundH(F.pos.x, F.pos.z)) + "m";
  $("#hStam").style.width = F.stamina * 100 + "%"; $("#hStam").style.background = F.stamina < 0.25 ? "#e76f51" : "#7bc67e";
  const tg = M.targets.find((x) => x.seq == null || x.seq === M.count);
  if (!tg || !F.running) { $("#compass").style.visibility = "hidden"; return; }
  $("#compass").style.visibility = "visible";
  const dx = tg.pos.x - F.pos.x, dz = tg.pos.z - F.pos.z, dy = tg.pos.y - F.pos.y;
  let a = Math.atan2(dx, dz) - F.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
  $("#arrow").style.transform = `rotate(${-a}rad)`;
  $("#dist").textContent = Math.round(Math.hypot(dx, dz, dy)) + "m " + (dy > 3 ? "⬆" : dy < -3 ? "⬇" : "");
}
function renderBrief() {
  const a = adventure();
  $("#advTitle").textContent = "📜 " + a.title; $("#advIntro").textContent = a.intro;
  $("#srcTag").textContent = state.source === "ai" ? t("srcAI") : t("srcDemo");
  $("#missionPreview").innerHTML = [L().escape, ...a.missions].map((m) => `<li><b>${esc(m.title)}</b>${m.landmark ? ` — ${esc(L().lm[m.landmark])}${m.toLandmark && m.type === "deliver" ? " → " + esc(L().lm[m.toLandmark]) : ""}` : ""}</li>`).join("");
}

/* ---------- 화면 흐름 ---------- */
function startAdventure() {
  Object.assign(F, { running: true, free: false, time: 0, bumps: 0, items: 0, done: 0, stamina: 1, roll: 0 });
  M.list = [{ type: "escape", ...L().escape }, ...adventure().missions]; M.idx = 0;
  carryItem.visible = false; placeInAttic(); camSnap = true; setupMission();
  $("#startScr").hidden = true; $("#endScr").hidden = true; $("#hud").hidden = false; $("#mission").hidden = false;
  $("#pad").hidden = !matchMedia("(pointer:coarse)").matches && innerWidth > 760;
  chirp();
}
function endAdventure() {
  F.running = false; keys.clear(); clearTargets();
  const s = summary();
  $("#endTime").textContent = fmt(s.seconds);
  const st = s.seconds < 240 && s.bumps < 3 ? 3 : s.seconds < 420 ? 2 : 1;
  $("#stars").textContent = "★".repeat(st) + "☆".repeat(3 - st);
  $("#endKpis").innerHTML = [[t("kTime"), fmt(s.seconds)], [t("kMissions"), s.missions], [t("kItems"), s.items], [t("kBumps"), s.bumps]].map(([k, v]) => `<div class="kpi"><span>${k}</span><b>${v}</b></div>`).join("");
  $("#diary").className = "muted"; $("#diary").innerHTML = t("diaryEmpty");
  $("#endScr").hidden = false; $("#pad").hidden = true;
}
function freeFlight() {
  $("#endScr").hidden = true; $("#hud").hidden = false; $("#mission").hidden = true;
  F.free = true; F.running = false; if (F.inAttic) exitAttic();
  $("#pad").hidden = !matchMedia("(pointer:coarse)").matches && innerWidth > 760; toast(t("freeMode"));
}
function applyLang() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  $("#langBtn").textContent = state.lang === "ko" ? "EN" : "한국어";
  $("#soundBtn").textContent = state.sound ? "🔊" : "🔇";
  if (F.running && M.list[0]) { M.list[0] = { type: "escape", ...L().escape }; if (state.source !== "ai") M.list = [M.list[0], ...L().demoAdv.missions]; }
  renderBrief(); renderMission(); hud();
}
function openKey() { $("#keyIn").value = state.key; $("#modelIn").value = state.model; $("#keyDlg").showModal(); }
$("#keyBtn").onclick = openKey;
$("#keySave").onclick = () => {
  state.key = $("#keyIn").value.trim(); state.model = $("#modelIn").value.trim() || "gemini-2.5-flash";
  localStorage.setItem("sparrow.key", state.key); localStorage.setItem("sparrow.model", state.model); toast(t("saved"));
};
$("#langBtn").onclick = () => { state.lang = state.lang === "ko" ? "en" : "ko"; localStorage.setItem("sparrow.lang", state.lang); applyLang(); };
$("#soundBtn").onclick = () => { state.sound = !state.sound; localStorage.setItem("sparrow.sound", state.sound ? "on" : "off"); applyLang(); };
$("#genBtn").onclick = genAdventure;
$("#startBtn").onclick = startAdventure;
$("#againBtn").onclick = startAdventure;
$("#freeBtn").onclick = freeFlight;
$("#diaryBtn").onclick = genDiary;

// 스크린샷·테스트용 훅
window.__sparrow = { F, M, LM, step, hud, exitAttic, setupMission, hitTarget, endAdventure, startAdventure, renderMission, completeMission, atticWin, ATTIC_WIN, setPose: (x, y, z, yaw, pitch = 0) => { F.pos.set(x, y, z); F.yaw = yaw; F.pitch = pitch; camSnap = true; } };

resize();
// 타이틀 화면: 마을 위를 천천히 선회하는 카메라
F.inAttic = false; F.pos.set(10, 22, 40); F.yaw = Math.PI * 0.9;
applyLang();
if (DEMO) { $("#demoBadge").hidden = false; toast(t("demoLoaded")); }
requestAnimationFrame(loop);
