# DevProject Publisher 0.1.0

Candidate-only Obsidian plugin, minimum app 1.11.4; compiled against official API 1.13.1. No vault installation or real publication was performed.

## Workflow
Set an HTTPS origin (only explicit loopback development HTTP is accepted). Paste the administrator-issued BlogGrant, either the complete `BlogGrant selector.secret` or its bare credential. This is not an ADMIN JWT. Persistent grant storage requires `app.secretStorage`; no plaintext fallback exists. The 15-minute publisher session remains in memory. Logout verifies empty-string overwrite, drops its settings reference and clears memory; this is best-effort API behavior, not a promise of OS keychain deletion/encryption.

Run **선택한 노트 정적 미리보기 / 초안 저장**, choose public title/slug/summary and opt in to individual PNG/JPEG/static GIF/static WebP images. Animated GIF/WebP is deliberately rejected until a bounded animation decoder is implemented; it is not an accepted preview or upload format. Confirm local preview, explicitly save a draft, then inspect authenticated server preview. Only exact uppercase `PUBLISH` plus the separate publish button can publish. No create/editor/background publication hooks. UUID source mapping stays private in plugin data, survives rename, and is not written to note bodies. No original note modification or deletion.

Supported static elements: headings/emphasis/lists/tables/disabled task states/callouts/code/safe HTTPS links/local anchors/selected raster attachments. Frontmatter and private wiki links are stripped before invoking the official renderer in an owned component. Transclusions, dynamic fences/widgets, math/SVG/Mermaid, authored HTML and remote images are placeholders with warnings. No dependency note body reads, theme stylesheet scraping, arbitrary blob fetching or pixel-identical promise. Installed postprocessors may still execute locally inside the official renderer; tests use its signature mock, not the live application.

Asset uploads use original selected bytes and require authenticated GET hash/type/length verification. Draft/publish require UUID idempotency keys, CAS revisions and exact-target GET readback. Unknown outcomes retain private pending keys; there is no automatic retry. Explicit source-state lookup clears unknown state and requires a fresh modal/preview before further action. Concurrent vault/editor text, selection, path, settings or identity changes invalidate publication.

## Browser transport
The approved preview architecture uses internally generated, verified selected-byte `data:image/{png,jpeg,gif,webp};base64,...` URLs only inside the local opaque `sandbox=""` srcdoc, whose CSP permits `img-src data:` only and keeps scripts/connect disabled. `blob:` is never permitted. API export HTML and authenticated server previews retain canonical `/api/blog/assets/<UUID>` references under `img-src 'self'`; stored and public HTML never carries data URLs. Only static single-frame GIF/WebP is supported, and animation fails closed. Synthetic Chromium coverage verifies the transport boundary, but actual Obsidian desktop rendering remains unverified. Never enable scripts or same-origin to work around this.

## Reproduce
`npm ci --ignore-scripts --no-audit --no-fund`
`npm run build`
`npm test`

The VM tests execute real CommonJS `main.js` and generated module bundles with mocked Obsidian and denied unmocked networking. Chromium tests route a synthetic HTTPS origin wholly in memory and abort all other requests. Synthetic fixtures/screenshots are not live Obsidian Reading View, backend execution or physical mobile evidence; `isDesktopOnly:false` is not a mobile compatibility claim.

Install is a separate approval gate. `npm run install:plugin -- --destination <vault/.obsidian/plugins> --dry-run` lists intended copies only. An explicit `--approved-install` is required to copy built manifest/main/versions; existing data.json is never copied or overwritten. Do not run against a real vault until parent/user approval and exact-hash independent review.

### 긴 노트 미리보기 (0.1.1)

동일한 안전 CSS 선언은 하나의 스타일 그룹으로 공유합니다. HTML 요소 최대 10,000개,
중첩 깊이 128, 서로 다른 스타일 그룹 최대 500개, UTF-8 HTML 2 MiB 제한을
적용합니다. 서버 DTO의 500개 스타일 제한은 유지하며 서버에서 허용하지 않는 CSS
선언은 내보내지 않습니다. 링크·이미지·비공개 내용 필터 및 명시적 발행 절차는 동일합니다.

### 문서 제목과 정적 Markdown 서식 (0.1.2)

공개 제목에는 선택한 노트의 문자열 title 속성(없으면 파일명에서 확장자를 제외한 제목)을
기본값으로 채우며 사용자가 공개 전에 변경할 수 있습니다. Markdown 표는 실제 HTML
table / thead / tbody / th / td 구조로 변환하고 열 정렬과 셀 테두리·여백을 서버와
호환되는 안전 CSS로 보존합니다. 목록, 중첩 목록, 체크박스, 인용구, 취소선 및 코드는
정적 HTML로 유지합니다. 원시 HTML, 동적 위젯, 미선택 이미지, 비공개 링크 및 비밀 값
필터는 기존대로 유지됩니다.

### 서버 미리보기와 문서 배경 (0.1.3)

- 서버의 단일 `article` 응답 래퍼 안쪽을 다시 정적 검증하여 본문 전체가 제외되던 문제를 수정합니다.
- 안전한 텍스트·배경색을 문서와 함께 저장하여 어두운 테마에서 내보낸 글도 독립된 블로그 화면에서 읽을 수 있도록 합니다.
- 이전 초안은 새 미리보기와 초안 저장으로 갱신한 뒤 `PUBLISH` 확인을 거쳐야 공개됩니다. 기존 보안 정책은 유지합니다.

### 발행 확인 (0.1.4)

서버 미리보기를 확인한 다음 발행 버튼을 클릭하고, 제목과 공개 주소가 표시되는 확인창에서 공개 발행을 선택합니다. `PUBLISH` 문자열을 직접 입력할 필요가 없습니다. 취소하거나 창을 닫으면 공개 요청은 전송하지 않습니다.
