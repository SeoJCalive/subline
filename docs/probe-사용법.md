# SubLine 자막 검증: 재철님용

### 1. 크롬에 설치
- PC 크롬에서 `chrome://extensions` → **개발자 모드** → **압축해제된 확장 프로그램을 로드합니다**.
- 받은 파일을 풀고, `manifest.json`이 들어 있는 `probe` 폴더를 선택하세요. 넷플릭스 탭이 이미 열려 있으면 새로고침하세요.

### 2. 몇 화 시청
- 장르와 대화 속도가 다른 작품을 고르세요. 예: 차분한 드라마와 대사가 빠른 코미디.
- 영어 자막을 켜고, 재생 화면에서 **SubLine 자막 검증 → 시작**을 누르세요. 원래 자막은 그대로 보입니다.
- 한 번씩 해 볼 것: 앞뒤로 이동, 일시정지 후 재생, 전체 화면 켜고 끄기, 자막 끄고 다시 영어로 켜기, 다음 화 재생.
- 규칙을 고치는 데 쓸 장면과 마지막 평가 장면은 나눠 두세요. 두 화자·줄바꿈·짧은 대답·질문이 나오는 구간도 포함해 주세요.

### 3. 기록 저장
- **정지 → 내보내기**. 크롬 다운로드 폴더의 `subline/` 아래에 화별 JSON이 생깁니다. 작품명이 잡히지 않으면 파일명의 숫자로 화를 구분합니다.
- 파일을 작업 폴더의 `probe-results/조정/` 또는 `probe-results/평가/`에 옮기세요. 작품·시즌·회차를 따로 메모해 주세요.
- 위 폴더는 Git에 올리지 않습니다. 실제 자막이 든 JSON·CSV는 공개 채널에 보내지 마세요. 기록은 로컬에 남아 다음 내보내기에도 포함되며, 확장을 삭제하면 크롬에 저장된 기록이 지워집니다. 내려받은 파일은 그대로 남습니다.

### 분석 담당: 결과 확인
- 문법: `node probe/label.cjs probe-results/평가/*.json > probe-results/labels.csv`. 각 줄의 `gold`에 정답을 적습니다. 구조는 `이름@시작:끝`, 여러 항목은 `;`, 떨어진 구성어는 `+`로 잇습니다. 위치는 0부터 시작하고 끝은 포함하지 않습니다(UTF-16). `/`는 다음 덩어리 시작 위치에 시작과 끝을 같게 씁니다.
- 예를 들어 `She gave it up.`의 묶음은 `give up@4:8+12:14`입니다. 후보가 놓친 항목도 정답에 적습니다. 정답이 없으면 `-`, 미검토면 빈칸을 유지하세요. `python3 probe/score.py probe-results/labels.csv`가 항목별 정밀도·재현율을 냅니다.
- 사전: 별도 `subline-dict` 폴더에서 `python3 coverage.py download` → `python3 coverage.py build` → `python3 coverage.py measure /경로/평가/*.json`. 전체 원본은 약 3.08 GB(압축)입니다. 표본 명령은 사전 저장소의 `README.md`를 참고하세요. 표본 누락률은 전체 사전 수치가 아닙니다.
- 묶음 표현을 쓰려면 `subline-dict`에서 `python3 coverage.py build-expressions`로 버전 3의 `data/expressions.json`을 만든 뒤, 이 파일과 `DATA-LICENSE.md`를 확장의 `probe/data/`에 함께 복사하고 확장과 재생 탭을 새로고침하세요. 구버전 사전은 다시 만들어야 합니다. 묶음은 사전이 뒷받침하는 구동사·연어·관용구에 표시하고 인사말, 말버릇, 문법 구성은 제외합니다. 사전이 없거나 재생 환경에 의존 구문 분석기가 없으면, 각각 묶음 표현이 나오지 않거나 구문 확인이 필요한 후보가 생략됩니다.
- 같은 표현 목록으로 CSV를 만들려면 `label.cjs`에 `--expressions /경로/expressions.json`을 추가하세요. `score.py`에 `--expression-range-only`를 추가하면 묶음 표현만 이름을 빼고 범위로 채점합니다.
- 사람이 뜻 대상을 고를 때: `measure`에 `--labels 파일.csv`를 추가하세요. 열은 `cue_id,surface,pos,lemma`입니다. 같은 말이 여러 번 나오면 등장마다 한 행, 묶음은 한 행으로 씁니다. `pos`는 Kaikki 표기(`noun`, `verb`, `adj`, `adv` 등), 기본형을 알고 있으면 `lemma`를 채웁니다. 목록이 없으면 확장이 뽑은 내용어 후보를 씁니다.
- JSON의 `events`는 관찰 시각(`atMs`, Unix 밀리초)과 영상 위치(`positionSec`)를 담습니다. `cue-start`·`cue-end`는 `cueId`로 연결됩니다. 화면 줄바꿈은 `visibleLines`에 남고, 접근성 글자가 나중에 갱신되면 별도 `accessibility-change`가 생깁니다.
- `prefetch-observation`은 공개 `TextTrack`에서 현재 위치 이후의 대사가 보였는지만 기록합니다. 전체 자막을 받았다는 뜻이 아니며, 실제 넷플릭스에서 전체 확보 여부는 미확인입니다. `timingMs.lookup`은 로컬 사전 조회 시간입니다. 원본 누락률은 별도 Kaikki 색인으로 계산합니다.
- 단어 뜻: `subline-dict`에서 색인을 만든 뒤 `python3 meanings.py`를 실행하세요. `data/meanings.json`과 `DATA-LICENSE.md`를 표현 목록과 함께 `probe/data/`에 복사하고 확장과 탭을 새로고침하세요. `lookup.source`가 `meanings`일 때 `lookup.hits[].meanings`에 기본 두 칸까지 기록합니다. 이 파일이 없으면 표현 목록 자체의 번역만 쓸 수 있습니다.
- 표시 뜻 CSV: `npm ci --prefix experiments/skeleton`으로 기존 CSV 의존성을 한 번 준비한 뒤 `node probe/meanings.cjs cues.csv > shown.csv`를 실행하세요. 입력은 `cue_id,text`(선택 `episode_id`), 출력은 표시 한 건마다 원문 범위와 `meaning1,meaning2,meaning3`입니다. 미표시 자리는 출력하지 않으므로 정답 원본에 대조하세요. `--count 1` 또는 `--count 3`으로 개수를, `--expressions 파일 --meanings 파일`로 사전 경로를 지정할 수 있습니다.
- 브라우저 분석기: [compromise 14.21.0](https://www.npmjs.com/package/compromise/v/14.21.0), [MIT 고지](../probe/vendor/compromise.LICENSE). 동사·문장 뼈대·묶음은 후보입니다. 한 화면의 줄바꿈은 이어 읽지만, 여러 자막에 걸친 문장은 합치지 않습니다. 한국어 뉘앙스는 문맥 근거 없이 붙이지 않습니다.
- 개발자 로컬 시험: Playwright Chromium, Python, Node가 설치된 환경에서 `python3 probe-tests/smoke.py`.
