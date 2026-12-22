# 🐦 참새 시뮬레이터 (Sparrow Sim)

> **Google AI Studio · Gemini API + Three.js**로 만든 무료 3D 비행 어드벤처 게임
> 먼지 쌓인 다락방의 동그란 창문을 빠져나온 참새가 동화풍 유럽 마을을 날며 미션을 수행합니다. 모험 이야기와 마지막 "참새 일기"는 Gemini가 써 줍니다.

**🔗 바로 플레이:** https://djai32521.github.io/Sparrow_Sim/
**🧪 데모 모드(API 키 없이 모든 기능):** https://djai32521.github.io/Sparrow_Sim/?demo

![참새 시뮬레이터 게임 화면](docs/village_ko.png)

## 주요 기능

| 기능 | 설명 |
|---|---|
| 🪶 3D 비행 | 3인칭 추적 카메라, 방향 전환·상승/하강·날갯짓 가속(기운 게이지), 날개 애니메이션 |
| 🏠 다락방 탈출 | 첫 미션: 햇살이 드는 동그란 창문을 통과하면 마을 하늘로 |
| 🏘️ 동화 마을 | 하프팀버(반목조) 집, 종탑 교회, 돌아가는 풍차, 연기 나는 빵집, 돌다리와 강, 꽃 정원, 언덕과 구름 |
| 🎯 미션 4종 | collect(물건 6개 모으기) · ring(빛나는 고리 통과, 종 울리기) · deliver(받아서 전달) · hoops(바람 고리 5개 연속) |
| ✨ AI 모험 생성 | 테마를 적으면 Gemini가 제목·도입부·미션 5개를 **구조화 출력(JSON)**으로 생성 → 게임 미션으로 바로 변환 |
| 📖 AI 참새 일기 | 모험이 끝나면 비행 기록(시간·미션·부딪힘)을 바탕으로 Gemini가 그림책 같은 일기 작성 |
| 🧭 길 안내 | 다음 목표 방향 화살표 + 거리 + 위/아래 표시 |
| 🔊 효과음 | 짹짹·종소리·딩동을 WebAudio로 직접 합성 |
| 🌤️ 자유 비행 | 모험 후 마을을 마음껏 날기 |
| 📱 모바일 · 🌐 한국어/English | 터치 패드 + 파닥 버튼, `?lang=en` |
| 🔒 개인정보 | 서버 없음. API 키는 브라우저 localStorage에만 저장 |

## 사용 방법

1. 키 없이도 **🪶 날아오르기**를 누르면 기본 모험 「빵집 할머니의 축제 준비」를 플레이할 수 있습니다.
2. AI 기능을 쓰려면 [Google AI Studio](https://aistudio.google.com/apikey)에서 **Get API key**로 무료 키를 발급합니다.
3. 오른쪽 위 **API 키** 버튼에 붙여넣고 저장합니다. (기본 모델: `gemini-2.5-flash`)
4. 모험 테마(예: "잃어버린 반지")를 적고 **✨ AI로 새 모험 만들기** → 날아오르기.
5. ←→ 방향, ↑↓ 상승/하강, Space 날갯짓(가속). 모험이 끝나면 **일기 쓰기**.

## 핵심 코드 — Gemini가 만든 JSON을 게임 미션으로

```js
const ADV_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    intro: { type: "STRING" },
    missions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          story: { type: "STRING" },
          type:       { type: "STRING", enum: ["collect", "ring", "deliver", "hoops"] },
          landmark:   { type: "STRING", enum: ["bell_tower", "fountain", "windmill", "bakery", "bridge", "garden"] },
          toLandmark: { type: "STRING", enum: ["bell_tower", "fountain", "windmill", "bakery", "bridge", "garden"] },
          item: { type: "STRING" }
        },
        required: ["title", "story", "type", "landmark", "item"]
      }
    }
  },
  required: ["title", "intro", "missions"]
};
// enum으로 묶었기 때문에 type·landmark를 그대로 미션 생성 함수에 넘길 수 있습니다.
const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-goog-api-key": API_KEY },
  body: JSON.stringify({
    contents: [{ role: "user", parts: [{ text: "테마: 잃어버린 반지. 참새 미션 5개를 만드세요." }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: ADV_SCHEMA }
  })
});
```

## 로컬 실행

빌드 과정이 없는 순수 HTML/CSS/JS 앱입니다. ES 모듈을 쓰므로 `file://`로 열지 말고 로컬 서버로 실행하세요.

```bash
git clone https://github.com/djai32521/Sparrow_Sim.git
cd Sparrow_Sim
npx serve .        # 또는 python -m http.server 8080
```

## 파일 구조

```
index.html   화면 구조 + SEO 메타태그 + JSON-LD + three.js importmap
app.js       Three.js 마을·다락방·참새·비행 물리·미션 시스템, Gemini 호출(모험 생성·일기), 효과음
i18n.js      한국어/영어 문구 + 기본 모험
styles.css   스타일 (반응형, 모바일 터치 패드)
```

## 시리즈: Google AI Studio 앱 17선

15번째 앱입니다. 전체 목록과 다른 앱은 블로그와 [GitHub 프로필](https://github.com/djai32521)에서 확인하세요.

## 라이선스

MIT

---

### English

**Sparrow Sim** — a free 3D flight adventure built with Google AI Studio (Gemini API) and Three.js. Escape a dusty attic through a round window, then fly over a fairy-tale European village (half-timbered houses, a bell tower, a windmill, a bakery, a stone bridge, a flower garden) completing missions: collect, ring, deliver and wind-hoop runs. Enter a theme and Gemini writes a new mission chain as structured JSON (mission types and landmarks are enums, so they map straight to gameplay); at the end, Gemini writes your sparrow's diary. Playable without a key (`?demo` shows every feature). Korean by default, English via the top-right toggle.
