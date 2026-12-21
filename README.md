# SubLine

넷플릭스 영어 자막 위에 문장 구조, 끊어 읽기(`/`) 경계, 묶어 읽는 표현, 어려운 단어의 짧은 한국어 뜻을 겹쳐 보여 주는 크롬 확장 프로그램입니다.

## 왜 만들었는가

영어 자막을 켜고 영상을 보면 대강의 내용은 이해할 수 있습니다. 하지만 비슷한 상황에서 직접 문장을 만들려고 하면 어떤 시제나 구조가 자연스러운지 막히는 경우가 많습니다.

SubLine은 영상을 멈추고 문장을 통째로 번역하거나 사전을 찾아보는 대신, 자막이 지나가는 흐름 안에서 문장의 짜임새와 어휘를 눈에 익히기 위해 개인용으로 만들기 시작했습니다. 설명을 길게 띄우기보다 시청을 방해하지 않을 만큼만 원래 자막 자리에 얹는 데 초점을 맞췄습니다.

![중립 배경에서 실제 오버레이로 표시한 예문](docs/images/overlay.png)

설정 화면의 예문을 실제 분석기와 오버레이로 그린 모습입니다.

## 화면에서 보이는 것

넷플릭스 영어 자막을 잠시 숨기고 같은 자리에 세 층으로 오버레이를 그립니다. 분석이 준비되지 않았거나 확장을 끄면 원래 넷플릭스 자막이 그대로 보입니다.

- **위층 (문장 구조):** 동사 덩어리, 시제·문법 이름, 짧은 느낌, 문장 뼈대(주어·목적어·보어 등), 구문 이름을 짧게 표시합니다.
- **가운데 (영어 원문):** 영어 자막 원문을 유지하면서 구문 경계에 `/`를 넣고, 구동사처럼 묶어 읽어야 하는 표현에는 밑줄을 칩니다. 떨어져 있는 구동사도 연결해 표시합니다.
- **아래층 (한국어 뜻):** 설정한 단어 수준을 넘는 단어와 표현 아래에 짧은 한국어 뜻을 다른 색으로 작게 띄웁니다.

두 줄 자막이거나 가로 폭이 좁을 때도 원문은 유지하고, 겹치는 주석부터 줄입니다.

## 보면서 쓰는 기능과 설정

- **단어 담기와 전체 뜻 보기:** 자막의 단어나 밑줄 친 표현을 클릭하면 외울 단어 목록에 담기거나 취소됩니다. `Shift + 클릭`하거나 아래에 뜬 한국어 뜻을 누르면 전체 뜻 창이 열리고, 그 자리에서 단어 예외(`항상 뜻 보기`, `단계 따르기`, `뜻 숨기기`)를 정하거나 단어를 담을 수 있습니다. 원하면 전체 뜻 창을 열 때 영상을 자동으로 일시정지하도록 설정할 수 있습니다.
- **첫 설정과 예문 미리보기:** 처음 설치하면 설정 화면이 자동으로 열립니다. 예문 미리보기를 보면서 단어 수준과 표시 항목을 맞출 수 있습니다.
- **단어 수준과 개인 예외:** NGSL 1.2 빈도 목록을 기준으로 4단계를 제공합니다.
  - **초급:** 상위 300단어 초과부터 표시 (예: `letter`)
  - **중급 (기본값):** 상위 1,000단어 초과부터 표시 (예: `coffee`)
  - **고급:** 상위 2,000단어 초과부터 표시 (예: `shadow`)
  - **원어민:** 상위 2,809단어 초과부터 표시 (예: `throne`)
  - 직접 추가하거나 숨긴 단어 예외는 단계를 바꿔도 유지됩니다. NGSL 빈도는 표시 범위를 조절하기 위한 기준이며, 개인 어휘력이나 CEFR 등급을 검증하는 수치는 아닙니다.
- **항목별 세부 설정:**
  - 문장 구조: 동사 덩어리, 시제·문법 이름, 짧은 느낌, 문장 뼈대, 끊어 읽기 `/`, 구문 이름 개별 켜기·끄기
  - 묶음 밑줄: 구동사(기본 켬), 짝꿍 표현(기본 끔), 관용구(기본 끔)
  - 한국어 뜻: 자동 표시 켜기·끄기, 추가 뜻 표시(묶음 속 낱말 등, 기본 끔), 뜻 개수(기본 2개, 1~3개), 뜻 앞 품사 이름 표시(기본 끔), 뜻을 볼 품사(명사·동사·형용사·부사 기본 켬, 전치사·그 외 품사 기본 끔)
  - 모양: 문법·영어 원문·한국어 뜻 각각의 글꼴·크기·색, 자막 위치(넷플릭스 원래 자리 / 한 단계 위), 반투명 검정 배경(기본 끔)
- **외울 단어 내보내기:** 담아 둔 단어는 단어, 짧은 뜻, 자막 문장, 작품 이름을 포함해 CSV(`SubLine-외울단어.csv`) 또는 Anki 탭 구분 텍스트(`SubLine-Anki.txt`)로 저장할 수 있습니다.

## 동작 방식

크롬 계열 브라우저(Manifest V3, Chrome 116 이상)의 넷플릭스 웹 플레이어(`https://www.netflix.com/*`)에서 화면에 표시된 영어 자막을 실시간으로 읽어 브라우저 안에서 바로 분석합니다.

- 외부 서버나 AI API를 호출하지 않습니다.
- 확장 권한은 설정과 외울 단어 저장을 위한 `storage` 하나만 사용합니다.
- 구문 분석은 WritingLint 0.3.3의 `compact-int8-v1` ONNX 모델을 ONNX Runtime Web(WASM)으로 실행하며, 동사·시제·구동사 처리와 한국어 뜻 선택에는 `compromise`, 규칙, 로컬 사전 데이터(영어 위키낱말사전 Kaikki 추출본, SubLine 보정표, NGSL 1.2)를 함께 사용합니다.

## 한계

- **아직 미지원이거나 확인이 필요한 부분:**
  - 분석과 뜻은 자동으로 만들어져 틀릴 수 있습니다. 틀린 표시는 [기여 안내](CONTRIBUTING.md)에 따라 알려 주세요.
  - 현재는 PC 크롬 계열 브라우저의 넷플릭스 영어 자막만 지원합니다.
  - 실제 넷플릭스 재생 환경에서 전체화면 표시와 `그 외 품사` 설정의 표시 차이는 아직 검증하지 못했습니다.
  - Anki 내보내기 파일은 저장된 목록과 내용이 일치하는지 확인했지만, Anki 앱에서 직접 가져오는 과정은 아직 확인하지 않았습니다.
  - 시청을 통해 실제 말하기나 문법 감각이 얼마나 향상되는지는 별도로 측정하지 않았습니다.

## 설치와 빌드

아직 크롬 웹스토어에 등록되어 있지 않습니다. 확장 코드 저장소(`SeoJCalive/subline`)와 사전 저장소(`SeoJCalive/subline-dict`)를 내려받아 모델·런타임 자산과 확장 패키지를 로컬에서 빌드한 뒤, 크롬 `chrome://extensions`에서 개발자 모드를 켜고 압축 해제된 확장 프로그램으로 불러와 사용합니다.

Chrome 116 이상과 Git, Node.js 및 npm, Python 3, Bash, tar, unzip, `flock`(util-linux)이 필요합니다. Apache 2.0 전문은 저장소에 포함되어 있어 `/usr/share/common-licenses/Apache-2.0` 파일이 없어도 됩니다. 빌드 중 npm 레지스트리에서 모델·토크나이저와 런타임 파일을 내려받습니다. 사전 저장소에는 빌드에 필요한 압축 데이터가 들어 있습니다.

이 코드의 빌드에는 사전 커밋 `5f18089eb72e278fd48bd3c8ab69e70914686837`을 사용합니다. 빈 작업 디렉터리에서 실행합니다. 두 저장소에 대한 접근 권한이 필요합니다.

```sh
git clone https://github.com/SeoJCalive/subline.git
git clone https://github.com/SeoJCalive/subline-dict.git
git -C subline-dict checkout 5f18089eb72e278fd48bd3c8ab69e70914686837
cd subline
bash experiments/skeleton/fetch-extension.sh
flock /tmp/subline-zip.lock python3 extension/build.py ../subline-dict dist
unzip -q dist/subline-extension-0.1.0.zip -d dist/subline
```

1. Chrome에서 `chrome://extensions`를 열고 **개발자 모드**를 켭니다.
2. **압축해제된 확장 프로그램을 로드합니다**를 눌러 위에서 생성한 `subline/dist/subline` 디렉터리를 선택합니다.
3. 넷플릭스 웹 플레이어에서 영어 자막을 켭니다.
4. 첫 설정 화면 상단에서 언어를 확인합니다. 이후에도 같은 위치에서 바꿀 수 있습니다. 현재는 한국어만 지원하며, 저장한 단어의 뜻은 언어를 바꿔도 그대로 남습니다.

## 기여하기

코드와 사전의 기여 방법, 검토 기준과 시험 장면 건의는 [기여 안내](CONTRIBUTING.md)를 참고해 주세요.

## 라이선스와 출처

확장 코드, 사전 데이터, 번들 모델과 런타임은 각각 다른 라이선스가 적용됩니다.

- **SubLine 확장 코드:** MIT ([LICENSE](LICENSE), [extension/LICENSE](extension/LICENSE))
- **사전·표현 데이터 ([DATA-LICENSE.md](https://github.com/SeoJCalive/subline-dict/blob/main/DATA-LICENSE.md)):** 영어 위키낱말사전(Wiktionary) 기여자 원자료(Wiktextract / Kaikki 추출본)와 SubLine 기여자의 보정 데이터는 CC BY-SA 4.0입니다. 선택적 표현 연관도 집계에 쓰인 Tatoeba 영어 문장 원자료는 CC BY 2.0 FR 및 일부 CC0 1.0이며, 배포 목록에는 원문 없이 집계 빈도와 PMI만 포함합니다. Kengdic과 WordNet 데이터는 사용하지 않습니다.
- **어휘 빈도 목록 ([extension/NGSL.LICENSE](extension/NGSL.LICENSE)):** New General Service List 1.2 (Browne, Culligan, Phillips) — CC BY-SA 4.0 (표제어 순위 목록만 추출해 사용)
- **구문 분석 모델 ([MODEL_LICENSE.md](experiments/skeleton/extension/MODEL_LICENSE.md), `WritingLint.LICENSE`는 빌드 결과에 포함):** WritingLint 0.3.3(`compact-int8-v1`) 코드는 MIT, 학습된 ONNX 그래프(`parser.onnx`, `relations.onnx`, UD English EWT 기반)는 CC BY-SA 4.0, 토크나이저(`google/bert_uncased_L-4_H-256_A-4` 기반)는 Apache 2.0입니다.
- **ONNX Runtime Web 1.27.0:** Microsoft Corporation의 [MIT 라이선스](experiments/skeleton/extension/ONNXRuntime.LICENSE)와 [상류 제3자 고지](https://raw.githubusercontent.com/microsoft/onnxruntime/v1.27.0/ThirdPartyNotices.txt)를 ZIP에 `ONNXRuntime.LICENSE`와 `ONNXRuntime.ThirdPartyNotices.txt`로 함께 포함합니다.
- **compromise ([compromise.LICENSE](probe/vendor/compromise.LICENSE)):** MIT (Spencer Kelly)
