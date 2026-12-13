# Workspace Rules — 개발자의칵테일 (Developer's Cocktail)

## 수정 후 즉시 빌드 및 배포 규칙
- 코드, UI(`docs/index.html`, `docs/sw.js`), 레시피(`recipe/**/*.md`), 이미지(`docs/images/**`) 등을 수정한 뒤에는 **별도 확인을 묻지 말고 즉시** 다음 순서로 마무리한다:
  1. `docs/index.html`이나 정적 에셋을 바꾼 경우 `docs/sw.js`의 `CACHE_VERSION`을 올린다.
  2. `npm run build`를 실행해 레시피 번들(`docs/bundled-recipes.js`, `docs/recipes-manifest.json`), HTML 버전 스탬프, Android Capacitor 에셋을 갱신한다.
  3. 변경 사항을 커밋하고 `origin/main`에 바로 `git push`한다. (원격 `sync-recipes-manifest` 자동 커밋으로 푸시가 거절되면 `git fetch origin && git rebase -X theirs origin/main` 후 `npm run build`를 다시 반영해 푸시한다.)
  4. GitHub Actions(`Build Android APK`, `pages build and deployment`)가 정상 트리거되었는지 확인해 링크와 상태를 함께 보고한다.

## 레시피 작성 및 출처 규칙
- 새 칵테일 추가 시 가능하면 무알코올(목테일) 베리에이션을 함께 검토해 추가한다.
- 모든 레시피 하단 `## 🔗 출처 및 레퍼런스 (Sources)`에 검증된 원본 출처 링크(복수 시 여러 개)를 남긴다.
- 외부 원본 없이 AI가 직접 구성한 레시피나 베리에이션에는 반드시 `🤖 AI 버전` 표기를 명시한다.
