<p align="center">
  <img src="docs/images/subline.svg" width="48" align="absmiddle" alt="">&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/wordmark-dark.svg">
    <img src="docs/images/wordmark.svg" align="absmiddle" alt="SubLine">
  </picture>
</p>

<p align="center">넷플릭스 영어 자막에 <strong>문장 구조</strong>와 <strong>짧은 한국어 뜻</strong>을 겹쳐 보여 주는 크롬 확장 프로그램입니다.</p>

<p align="center"><img src="docs/images/badges.svg" alt="v0.1.0 · Chrome 116+ · Code MIT"></p>

![설정 예문 She / has given up / coffee. 위에 주어·현재완료·목적어, 아래에 포기하다·그만두다와 커피가 표시된 모습](docs/images/overlay.png)

## 주요 기능

<img src="docs/images/phrases.svg" align="absmiddle" alt=""> &nbsp;**끊어 읽기** — 문장이 끝나는 자막에 문장 구조와 구문 경계 `/` 표시 · 묶음 표현(구동사·짝꿍 표현·관용구) 밑줄

<img src="docs/images/bookmark.svg" align="absmiddle" alt=""> &nbsp;**외울 단어** — 단어나 밑줄 친 표현 클릭 · `+` 담기 / `−` 빼기 (바로 적용)

<img src="docs/images/meaning.svg" align="absmiddle" alt=""> &nbsp;**단어 창 열기** — `Shift + 클릭` 또는 뜻 클릭. 자막에 나온 뜻과 다른 후보를 보고 단어 예외를 설정할 수 있습니다.

<img src="docs/images/export.svg" align="absmiddle" alt=""> &nbsp;**외울 단어 내보내기** — 외울 단어 목록 창에서 CSV, Anki용 텍스트

**[자막 설정](docs/settings.md#예문-미리보기와-세부-설정)** — 미리보기 → `저장` (첫 설정: `저장하고 마치기`) · `설정 되돌리기`

**[외울 단어 · 단어 예외](docs/settings.md#외울-단어-목록과-내보내기)** — 크롬 오른쪽 위 `확장 프로그램` → `SubLine` → `외울 단어` → `외울 단어 N개 보기`. 단어 예외는 `단어 수준`에서 엽니다.

## 설치와 실행

1. [빌드 안내](docs/build.md)에 따라 확장 프로그램을 로컬에서 빌드합니다.
2. `chrome://extensions`에서 **개발자 모드**를 켜고 `subline/dist/subline` 폴더를 불러옵니다.
3. 넷플릭스 웹 플레이어에서 **영어 자막**을 켭니다. 확장을 설치하거나 다시 켜기 전에 이미 열어 둔 영상 탭은 새로고침합니다.

새 버전은 [같은 폴더에서 바꿔야](docs/build.md#새-버전으로-바꾸기) 담은 단어가 남습니다.

<p align="center">
  <a href="docs/settings.md">자막과 설정</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">기여하기</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md#로컬-검사-실행">로컬 검사</a> &nbsp;·&nbsp;
  <a href="docs/licenses.md">라이선스</a>
</p>
