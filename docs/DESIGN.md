# 🍸 개발자의칵테일 (`Developer's Cocktail`) 설계 문서

> **문서 버전:** v2.0 (`CocktailDB` Schema v2 기준)  
> **대상:** 웹(PWA · GitHub Pages) 및 안드로이드 하이브리드 앱(Capacitor)

---

## 1. 시스템 아키텍처 개요

본 프로젝트는 별도의 백엔드 서버 없이 **정적 마스터 데이터(`data/`, `recipe/`)를 빌드 타임에 정규화·검증**하여 번들링하고, 클라이언트(브라우저 · Android WebView)의 **IndexedDB (`CocktailDB`)**에 6개의 관계형 테이블로 적재해 동작하는 오프라인 우선(Offline-First) 하이브리드 앱입니다.

```mermaid
flowchart LR
    subgraph Source["원본 소스 (Git Repo)"]
        M1["data/master_ingredients.json\n(관리대상 재료 마스터)"]
        R1["recipe/**/*.md\n(칵테일 레시피 마크다운 71종)"]
    end

    subgraph Build["빌드 & 무결성 검증 (npm run build)"]
        B1["scripts/build-db.mjs\nFK 검증 · 글라스/기주태그/목테일 분류"]
        B2["scripts/bundle-recipes.mjs\n마크다운 & 이미지 해시 번들링"]
    end

    subgraph Generated["생성 산출물"]
        D1["data/master_cocktails.json\ndata/cocktail_ingredients.json\ndata/cocktail_spirit_tags.json"]
        G1["docs/bundled-db.js\ndocs/db-manifest.json"]
        G2["docs/bundled-recipes.js\ndocs/recipes-manifest.json"]
    end

    subgraph Client["클라이언트 런타임 (Web / Android)"]
        IDB["IndexedDB: CocktailDB v2\n(6개 테이블 + LocalStorage 즉시부팅 미러)"]
        UI["docs/index.html\n5개 탭 UI · 계량 엔진 · 바 타이머"]
    end

    M1 --> B1
    R1 --> B1
    R1 --> B2
    B1 --> D1
    B1 --> G1
    B2 --> G2
    G1 --> IDB
    G2 --> UI
    IDB --> UI
```

---

## 2. 데이터베이스 설계 (`CocktailDB v2`)

### 2.1 ERD (Entity-Relationship Diagram)

```mermaid
erDiagram
    glass_types ||--o{ master_cocktails : "glass_code (FK)"
    master_ingredients ||--o| homebar_ingredients : "ingredient_id (PK/FK)"
    master_cocktails ||--o{ cocktail_ingredients : "cocktail_id (FK)"
    master_ingredients ||--o{ cocktail_ingredients : "ingredient_id (FK)"
    master_cocktails ||--o{ cocktail_spirit_tags : "cocktail_id (FK)"
    master_ingredients ||--o{ cocktail_spirit_tags : "spirit_id (FK)"

    glass_types {
        string code PK "highball | cocktail | rocks | hot_mug"
        string label "표시명 (예: 하이볼 글라스)"
        string short_label "축약명"
        string icon "이모지"
        int sort_order "정렬 순서"
    }

    master_ingredients {
        string id PK "재료 고유 키 (예: whisky, apple_juice)"
        string name "표시명"
        string short_name "짧은 이름"
        string category_code "spirit | liqueur | mixer | juice | pantry"
        string category_label "분류 표시명"
        string icon "이모지"
        boolean is_alcoholic "알코올 여부"
        boolean is_common_pantry "마트·집 보편 재료 프리셋 포함 여부"
        boolean is_default_homebar "기본 홈바 프리셋 포함 여부"
        string[] aliases "검색 동의어"
        int sort_order "정렬 순서"
    }

    homebar_ingredients {
        string ingredient_id PK "FK -> master_ingredients.id"
        string registered_at "ISO 8601 등록 시각"
    }

    master_cocktails {
        string id PK "레시피 경로 (예: recipe/whisky/RECIPE_HIGHBALL.md)"
        string slug "고유 슬러그"
        string title "칵테일명"
        string glass_code FK "FK -> glass_types.code"
        string glass_label "글라스 표시명"
        string drink_type "alcoholic | both | mocktail"
        boolean has_alcoholic_variant "알코올 모드 보유 여부"
        boolean has_mocktail_variant "무알코올 모드 보유 여부"
        string default_mocktail_variant_id "기본 목테일 variant_id"
        string primary_spirit_id FK "대표 기주/리큐르 ID"
        string[] base_spirit_tags "기본 레시피 기주 태그 ID 목록"
        string[] all_spirit_tags "전체 변주 포함 기주 태그 ID 목록"
        string[] ingredient_ids "포함된 전체 재료 ID 목록"
        object[] variants "모드 목록 (variant_id, title, is_mocktail, is_ai_variant)"
    }

    cocktail_ingredients {
        string id PK "slug::variant_id::ingredient_id"
        string cocktail_id FK "FK -> master_cocktails.id"
        string variant_id "base | mode_0 | mode_1 ..."
        string ingredient_id FK "FK -> master_ingredients.id"
        string[] alt_ingredient_ids "대체 가능 재료 FK 목록 (또는/대신)"
        string raw_label "원본 표기명"
        string amount "기본 1잔 계량"
        boolean is_essential "제조 필수 재료 여부 (얼음·물·가니쉬 제외)"
        boolean is_alcoholic "알코올 재료 여부"
    }

    cocktail_spirit_tags {
        string id PK "slug::spirit_id"
        string cocktail_id FK "FK -> master_cocktails.id"
        string spirit_id FK "FK -> master_ingredients.id"
        boolean is_primary "대표 기주 여부"
        string scope "base | variant"
    }
```

---

### 2.2 테이블별 상세 명세

#### ① `glass_types` (글라스 분류 마스터 · 4종 고정 ENUM)
마크다운 본문 파싱 오류를 원천 차단하기 위해 글라스를 4종 고정 코드로 정규화합니다.

| `code` (PK) | `label` | `icon` | 용도 | 현재 수록 |
| :--- | :--- | :---: | :--- | :---: |
| `highball` | 하이볼 글라스 | 🥂 | 하이볼 · 콜린스 · 피즈 · 뮬 · 롱드링크 | 35종 |
| `cocktail` | 칵테일 글라스 | 🍸 | 쿠페 · 마티니 · 마가리타 · 플루트 · 숏드링크 | 17종 |
| `rocks` | 온더락 글라스 | 🥃 | 올드 패션드 · 사워 · 락 글라스 | 17종 |
| `hot_mug` | 핫 글라스 · 머그 | ☕ | 아이리시 커피 · 핫 토디 등 따뜻한 칵테일 | 2종 |

#### ② `master_ingredients` (관리대상 재료 · 43종)
원본 파일: [`data/master_ingredients.json`](../data/master_ingredients.json)

| `category_code` | `category_label` | 주요 품목 | 수량 |
| :--- | :--- | :--- | :---: |
| `spirit` | 기주 · 스피릿 | 위스키, 럼, 보드카, 드라이 진, 데킬라, 깔바도스, 스파클링 와인 | 7종 |
| `liqueur` | 리큐르 | 코인트로, 아마레또, 깔루아, 피치트리, 캄파리, 스위트 베르무트, 카시스, 베네딕틴 | 8종 |
| `mixer` | 탄산 · 믹서 | 토닉워터, 탄산수, 진저에일, 콜라, 사이다 | 5종 |
| `juice` | 주스 · 유제품 · 티 | 오렌지·사과·자몽·크랜베리·파인애플·복숭아·토마토 주스, 우유·생크림, 커피, 얼그레이, 코코넛 밀크 | 11종 |
| `pantry` | 시럽 · 과일 · 부재료 | 레몬즙, 라임즙, 설탕·심플시럽, 꿀, 소금, 계란 흰자, 민트, 바질, 그레나딘, 비터스, 우스터·타바스코, 시나몬 | 12종 |

#### ③ `homebar_ingredients` (홈바 등록 재료 · 사용자 데이터)
* **저장소:** IndexedDB `CocktailDB.homebar_ingredients` (동기 부팅용 `localStorage['cocktail_db_homebar_v1']` 미러링)
* **참조 무결성:** `master_ingredients.id`에 존재하는 키만 등록 가능하며, 자유 텍스트는 저장하지 않습니다.
* **연쇄 동기화:** 홈바에서 재료를 해제하면 `칵테일 찾기` 탭의 선택 필터에서도 해당 재료가 즉시 제거됩니다.

#### ④ `master_cocktails` (관리대상 칵테일 · 71종 / 205개 모드)
원본 산출물: [`data/master_cocktails.json`](../data/master_cocktails.json)
* **알코올 / 목테일 판별 규칙:** 제목 문자열 추측이 아니라 `cocktail_ingredients`에서 해당 `variant_id`에 **`is_essential && is_alcoholic` 행이 0개이면 `is_mocktail = true`**로 결정론적 산출합니다.
* **`drink_type`:** `alcoholic` (알코올 전용) · `both` (알코올+목테일 모두 지원) · `mocktail` (목테일 전용)

#### ⑤ `cocktail_spirit_tags` (칵테일-기주 태그 매핑 · 113건)
원본 산출물: [`data/cocktail_spirit_tags.json`](../data/cocktail_spirit_tags.json)
* 각 칵테일에 사용된 기주·리큐르를 N:M 태그로 별도 인덱싱합니다.
* 예: 롱 아일랜드 아이스티 → `#보드카`, `#럼`, `#드라이 진`, `#데킬라`, `#코인트로` / 갓파더 → `#위스키`, `#아마레또` / 마가리타 → `#데킬라`, `#코인트로`

#### ⑥ `cocktail_ingredients` (칵테일-재료 관계 매핑 · 733건)
원본 산출물: [`data/cocktail_ingredients.json`](../data/cocktail_ingredients.json)
* 런타임 정규식 매칭을 제거하고 순수 외래키 `Set` 조회(`homebarSet.has(ingredient_id) || alt_ingredient_ids.some(...)`)로 제조 가능 여부를 판별합니다.
* **비필수(제외) 기준:** 얼음(`얼음`, `각얼음`, `아이스볼`), 일반 물(`뜨거운 물`, `차가운 물`), 선택 가니쉬(`(선택)`, `필`, `껍질`, `슬라이스`, `시나몬 스틱` 등)는 `is_essential = false`로 분류해 제조 가능 판정을 방해하지 않습니다.

---

## 3. 정보 구조 (IA) 및 5개 탭 역할 분리

하단 탭 순서는 사용자의 실제 홈바 사용 흐름(**재료 등록 → 가능 칵테일 탐색 → 전체 메뉴 열람**)에 맞춰 구성합니다.

| 순서 | 탭명 | View ID | 핵심 역할 | 참조 DB 테이블 |
| :---: | :--- | :--- | :--- | :--- |
| 1 | **🍸 라운지** | `view-home` | 요약 지표(등록 재료·제조 가능·전체 수), 빠른 진입, 바로 가능한 칵테일 레일, 바 캐비닛 탐색(글라스·기주 태그·목테일) | 전체 테이블 |
| 2 | **🧊 홈바 관리** | `view-mybar` | **집 보유 재료 등록·삭제 전용** (칵테일 목록 미노출). 관리대상 재료 43종 검색/토글, 마트·집 보편 재료 프리셋 일괄 추가 | `master_ingredients`, `homebar_ingredients` |
| 3 | **🔍 칵테일 찾기** | `view-finder` | **홈바에 등록한 재료만** 노출·검색하여 제조 가능한 칵테일 탐색 (`알코올 / 무알코올 / 전체`, `카드 / 표`, `모두 포함 / 일부 포함`) | `homebar_ingredients`, `master_cocktails`, `cocktail_ingredients` |
| 4 | **📖 메뉴** | `view-recipes` | **전체 71종 칵테일 열람**. `알코올/목테일` · `글라스(4종)` · `기주 태그(#)` · `정렬(최근/신규/조회/가나다)` + 이름·기주·재료 통합 검색. 목테일 필터 활성 시 카드 클릭하면 해당 목테일 모드로 직행 | `glass_types`, `master_cocktails`, `cocktail_spirit_tags`, `cocktail_ingredients` |
| 5 | **⚙️ 설정** | `view-settings` | 알코올 도수(50~130%) · 지거 규격(`15·30·45ml`) · 바 타이머 알람 · **`CocktailDB v2` 6개 테이블 현황 및 JSON 스냅샷 내보내기** · 웹 동기화 & APK 다운로드 | `CocktailDB` 메타 + 설정 |

---

## 4. 빌드 · 검증 · 배포 파이프라인

1. **DB 생성 및 무결성 검증 (`scripts/build-db.mjs`)**
   * 모든 레시피의 글라스가 `glass_types` 4종 중 하나인지 검증 (미매핑 시 빌드 실패)
   * 모든 필수 재료가 `master_ingredients` FK로 매핑되는지 검증 (미매핑 시 빌드 실패)
   * 데이터 해시(`db_hash`)가 동일하면 `generated_at`을 유지해 불필요한 Git diff 방지
2. **번들링 및 안드로이드 복사 (`npm run build`)**
   * `node scripts/bundle-recipes.mjs --stamp-html` 실행 → `docs/bundled-db.js`, `docs/db-manifest.json`, `docs/bundled-recipes.js`, `docs/recipes-manifest.json` 생성 및 `docs/index.html` 캐시 버스팅 스탬프 갱신
   * `npx cap copy android` 실행 → `android/app/src/main/assets/public` 동기화
3. **PWA 캐시 관리 (`docs/sw.js`)**
   * 정적 자산/UI 수정 시 `CACHE_VERSION` 상향으로 iOS/모바일 PWA 캐시 즉시 갱신
4. **자동 배포 (GitHub Actions)**
   * `pages build and deployment`: `docs/`를 GitHub Pages에 자동 배포
   * `Build Android APK`: `docs/index.html`, `scripts/`, `android/` 변경 시 정식 서명 APK 빌드 후 GitHub Releases `latest` 갱신
   * `Sync Recipe Manifest`: `recipe/**` 변경 시 웹 매니페스트 자동 동기화

---

## 5. 레시피 및 데이터 추가 가이드

* **새 관리대상 재료 추가 시:** [`data/master_ingredients.json`](../data/master_ingredients.json)에 고유 `id`, `category_code`, `is_alcoholic`, `aliases`, `match_regex`를 추가하고 `npm run build`를 실행합니다.
* **새 칵테일 추가 시:**
  1. `recipe/<folder>/RECIPE_<NAME>.md` 작성 (상단 `* **글라스:**`에 4종 표준 글라스 중 하나 명시)
  2. 무알코올(목테일) 베리에이션 검토 추가 (AI 창작 변주 시 `🤖 AI 버전` 표기)
  3. 하단 `## 🔗 출처 및 레퍼런스 (Sources)`에 검증된 출처 링크 명시
  4. `docs/images/recipes/<slug>-hero.svg` 일러스트 추가 및 `docs/sw.js` 등록
  5. `npm run build` 실행으로 6개 DB 테이블 무결성 자동 검증 후 푸시
