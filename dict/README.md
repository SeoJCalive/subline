# SubLine 사전 누락률 검증

영어 위키낱말사전 원본에서 SubLine의 영어 자막 어휘에 해당 품사의 한국어 뜻이 있는지 확인한다. 뜻의 문맥 적합성은 판정하지 않는다. Python 3.9 이상이 필요하다.

```sh
python3 coverage.py download
python3 coverage.py build
python3 coverage.py build-expressions
python3 coverage.py measure /경로/화별.json
python3 coverage.py measure /경로/화별.json --labels /경로/뜻-대상.csv
```

- 전체 원본은 2026-10-01 Wiktionary 덤프 추출본 기준 압축 약 3.08 GB다. 내려받기와 색인은 Git에서 제외된 `data/`에 둔다. 다운로드 URL·응답 시각·파일 크기·SHA-256은 원본 옆 `.source.json`과 색인에 남는다.
- 작은 원본 표본: `python3 coverage.py download --sample-bytes 2097152 --output data/sample.jsonl.gz` → `python3 coverage.py build --source data/sample.jsonl.gz --index data/sample.sqlite`. 측정할 때도 `--index data/sample.sqlite`를 사용한다. `partial_sample: true`인 결과는 전체 사전 커버리지로 해석하지 않는다.
- 사람 지정 CSV: `cue_id,surface,pos,lemma`. 뜻을 띄울 등장마다 한 행(묶음은 한 행), Kaikki 품사 코드를 사용한다. `lemma`를 비우면 색인 활용형으로 역변환한다. 자동 선택은 JSON의 내용어·묶음 후보를 쓴다.
- `types`는 표제어·품사 쌍, `tokens`는 등장 횟수다. `missing_headword`는 표제어 없음, `missing_pos`는 표제어가 있으나 해당 품사 없음, `missing_korean`은 해당 품사에 한국어 뜻 없음이다. 세 경우를 합산해 `missing_rate`를 낸다. 분모가 0이면 `null`이다. 활용형 후보가 복수이고 문맥 기본형 단서가 없으면 표면형을 세고 해당 등장 수를 `ambiguous_occurrences`에 표시한다.
- 출처·이용 조건: [DATA-LICENSE.md](DATA-LICENSE.md). 로컬 검증: `python3 test_coverage.py`.

## 사전 기여하기

- 짧은 뜻은 한국어 보정 파일 `meanings.csv`, `supplement.csv`, `general.csv`, `everyday.csv`에서 수정합니다. 단어 목록에서는 앞의 세 파일에 있는 품사를 먼저 보여 줍니다. `air`(방송하다)처럼 덜 쓰는 품사를 채울 때는 순서를 바꾸지 않는 `everyday.csv`에 넣습니다(`locales/ko.json`의 `unordered`). 영어 위키낱말사전 원본의 오류는 위키낱말사전에, 추출 오류는 Wiktextract에 제보해 주세요.
- 네 CSV는 `pos,lemma,first,second,third` 순서입니다. 품사와 영어 표제어 뒤에 짧은 뜻을 순서대로 넣고, 사용하지 않는 뜻 칸은 비웁니다. 어떤 사람들을 낮잡는 말은 한국어 비하 표현으로 옮기지 않고 `일본인 비하`처럼 적습니다. 세 칸을 모두 비우면 그 품사의 원본 뜻을 쓰지 않고, 활용형이면 원형의 뜻으로도 풀지 않습니다(`verb,born,,,`). 기존 행을 참고해 주세요.
- `'cause`, `'til`, `coulda`처럼 한 단어를 줄여 적은 꼴에는 뜻을 따로 적지 않습니다. `meanings.py`의 `SHORTENED`에 온전한 단어와 품사를 한 줄로 적으면 뜻, 담기, 단어 예외가 온전한 단어와 같아집니다. `doin'`처럼 `-ing`를 줄인 말은 저절로 이어집니다. `gonna`처럼 두 단어가 붙은 말은 네 CSV에 넣습니다. 문장 구조도 온전한 철자로 읽으며, `lemme`처럼 붙은 말을 읽을 철자는 `extension/spelling.mjs`에 있습니다.
- 시제 이름 옆의 짧은 뜻은 `tenses.csv`에서 수정합니다. `kind,name,meaning` 순서이고, `form`은 문법 이름(`present-perfect`)마다 하나인 공통 뜻(하나로 맞는 뜻이 없는 `modal-perfect`는 줄을 두지 않아 이름만 나옵니다), `expression`은 공통 뜻 대신 나오는 표현의 뜻입니다. **그 표현이 나오면 어느 문장에서든 맞는 말만 받습니다.** 새 뜻은 관리자가 확인하고 받습니다. 표현은 `be`나 `have`로 시작하거나 `used to`로 적습니다. `am done`처럼 첫 동사를 활용형으로 적으면 빌드가 막습니다. 공통 뜻이 틀리는데 하나로 맞는 뜻도 없는 표현은 뜻 칸을 비웁니다(`have got`). 그러면 아무 뜻도 나오지 않습니다. `has never been to`처럼 부정하거나 조동사가 붙으면 표현 뜻이 나오지 않습니다. 없는 문법 이름, 겹친 줄, 빈 공통 뜻도 빌드가 막습니다.
- 함께 오는 말에 따라 달라지는 뜻은 `choices.csv`에서 고릅니다. `pos,lemma,with,meaning` 순서입니다. 뜻은 새로 짓지 않고, 위의 네 CSV와 원본에서 온 그 단어의 뜻 가운데 하나를 그대로 적습니다. 없는 뜻이면 먼저 네 CSV에 넣습니다. **그 말이 함께 오면 어느 문장에서든 그 뜻이 맞는 줄만 받습니다.** 자막에는 고른 뜻이 맨 앞에, 나머지 뜻이 그 뒤에 `뜻 개수`만큼 나옵니다. 줄은 누구나 제안할 수 있고 관리자가 확인하고 받습니다. 적는 방법은 [함께 오는 말 적기](#함께-오는-말-적기)를 참고해 주세요.
- 두 낱말 이상인 표제어는 `expressions.csv`에 `kind,lemma` 순서로 종류를 하나 적습니다. 화면에서 어느 스위치를 따르는지 정합니다. 적는 기준은 [묶음의 종류](#묶음의-종류)를 참고해 주세요.
- 사전 자료를 제안할 때 출처 링크, 작성자, 판본, 라이선스와 변경 사항을 적어 주세요. 출처나 이용 허락이 불명확한 자료는 받지 않습니다. 사전 데이터의 저작자 표시와 CC BY-SA 4.0 조건은 [DATA-LICENSE.md](DATA-LICENSE.md)를 따릅니다.
- 로컬에서 `python3 test_coverage.py`를 실행하고(고친 줄이 틀리면 마지막 줄에 파일, 줄 번호, 까닭이 나옵니다), `python3 meanings.py --language ko --bundle /출력/경로`로 생성된 뜻과 표현을 확인해 주세요. 실행한 검사와 결과를 PR에 적어 주세요.
- 검토와 시험 자료 건의 등 공통 규칙은 [SubLine 기여 안내](../CONTRIBUTING.md)를 참고해 주세요.

### 함께 오는 말 적기

`with`에는 단어의 자리를 `~`로 두고, 함께 오는 영어를 말하는 순서대로 적습니다. 원형으로 적으면 활용형과 복수형에도 맞습니다.

| 줄 | 맞는 문장 |
|---|---|
| `adj,sick,~ of,질린` | I'm **sick of** it. |
| `verb,catch,~ [vehicle],타다` | We **caught** the last **ferry**. |
| `verb,charge,~ [person] with,기소하다` | They **charged him with** fraud. |
| `noun,joint,smoke ~,대마초 담배` | He **smoked** an old **joint**. |

- `turn down` 같은 구동사도 표제어로 적습니다: `verb,turn down,~ [machine],줄이다`. `give back`처럼 뜻이 하나뿐인 구동사는 뜻이 갈릴 일이 없다고 보고 자막에 바로 밑줄을 긋습니다. 목적어가 있을 때 뜻이 달라지면 그 뜻도 네 CSV에 적어 주세요.
- 적은 말은 그 단어 바로 옆에 있어야 합니다. 동사의 주어와 목적어, 명사를 목적어로 받는 동사는 떨어져 있어도 됩니다. 문장부호를 넘어서는 찾지 않습니다. 동사 뒤에 명사 하나만 적은 줄은 그 명사가 목적어일 때만 맞습니다. `~ [meal]`은 `have lunch`에는 맞고 `have lunch plans`에는 맞지 않습니다.
- `.`은 문장의 처음이나 구절의 끝입니다. `tell [person] ~ .`은 `Tell me straight.`에는 맞고 `Tell me straight away.`에는 맞지 않습니다.
- `one's`는 `my`, `Ann's` 같은 소유격 모두, `not`은 `n't`, `$`는 `$50` 같은 금액에도 맞습니다.
- 명사 여럿을 한 번에 적을 때는 종류를 씁니다: `[person]`(사람), `[number]`(수), `[time]`(시간), `[money]`(돈·요금), `[payer]`(돈을 내는 회사·손님·카드), `[vehicle]`(버스·기차·비행기처럼 타고 내리는 교통편), `[place]`(장소), `[event]`(기회·행사·수업), `[lawsuit]`(혐의·소송), `[topic]`(이야깃거리·일), `[race]`(경주·거리), `[contest]`(이기고 지는 전쟁·경기·선거), `[drink]`(술·커피), `[meal]`(식사), `[family]`(가족), `[body]`(몸), `[instrument]`(악기), `[military]`(군), `[crime]`(범죄), `[machine]`(기계·불·소리), `[battery]`(휴대폰·자동차처럼 충전하는 것), `[business]`(회사·가게·행사처럼 운영하는 것), `[drug]`(마약). 어떤 명사가 드는지는 `locales/ko.json`의 `kinds`가 그 명사의 한국어 뜻으로 정합니다. 앞에 관사나 형용사가 있어도 맞습니다.
- `[thing]`은 `a tablet`, `tablets`처럼 사람도 시간도 아닌 목적어입니다. 같은 단어의 다른 줄이 맞지 않을 때만 쓰는 기본값입니다.
- `[state]`는 `It got dark.`의 `dark`처럼 주어가 어떤지 말하는 보어입니다(`verb,get,~ [state],되다`). 동사 앞의 `be`는 `What's it called?`, `a man called Tom`처럼 떨어져 있거나 생략된 수동에도 맞습니다(`verb,call,be ~,부르다`).
- 여러 줄이 맞으면 더 길게 적은 줄, 종류보다 낱말로 적은 줄을 따릅니다.
- `serve`의 `~ [time] in prison`과 `~ [time] in the army`처럼 뒤에서 갈리는 줄은, 갈리는 말이 없는 `He served ten years.`에서 그 줄들의 뜻(`복역하다 · 복무하다`)을 함께 보여 줍니다.
- `give up`처럼 통째로 뜻이 정해지는 말은 여기가 아니라 네 CSV에 표현으로 넣습니다. 문장 속 자리나 문장부호로 정해지는 뜻(`Right?`의 `맞지`)은 이슈로 알려 주세요.
- 사전에 없는 단어·품사·뜻, 모르는 말과 종류, 겹치거나 서로 부딪히는 줄은 빌드가 줄 번호와 까닭을 알려 주며 막습니다.

### 묶음의 종류

문법 꼴이 아니라 뜻으로 나눕니다. 낱말을 모두 아는 사람이 처음 보고 뜻을 맞힐 수 있는지 봅니다.

| `kind` | 기준 | 예 |
|---|---|---|
| `pair` | 낱말마다 평소 뜻이 남아 있어, 이으면 알 수 있습니다. | `take a shower`, `pay attention`, `last night`, `police officer` |
| `idiom` | 평소 뜻이 아닌 낱말이 있거나 전체가 다른 것을 빗대어, 통째로 외워야 합니다. | `of course`, `make fun of`, `spill the beans`, `hot dog` |
| `phrasal` | 동사에 `up`, `out` 같은 말이나 전치사가 붙어 한 동사로 쓰입니다. | `give up`, `keep out of`, `look for` |

- `take`, `make`, `have`, `get`, `do`, `give`처럼 뜻이 옅은 동사는 나머지 말로 정합니다.
- 뜻이 여럿이면 사전의 첫 뜻으로 정합니다.
- 동사 뒤에 명사가 끼면 `phrasal`이 아니라 위의 두 기준으로 정합니다. `have someone's back`은 `idiom`, `keep one's voice down`은 `pair`입니다.
- 뒤에 전치사가 붙어도 종류는 같습니다(`take care`, `take care of`). 다르게 적으면 빌드가 막습니다.
- 명사 묶음은 끝말의 한 종류인지부터 봅니다. `police officer`는 `pair`이고, 사자가 아닌 `sea lion`은 `idiom`입니다. `déjà vu` 같은 외국어 구도 `idiom`입니다.
- `cell phone`처럼 붙여 쓰는 이름이 따로 있으면 그 이름(`cellphone`)으로 적습니다.
- 줄이 없는 묶음, 없는 종류, 사전에 없는 묶음, 겹친 줄도 빌드가 막습니다.

### 뜻 언어별 빌드

영어 원본과 표현·활용형 분석 기준은 공통입니다. `locales/ko.json`에 한국어 자료 경로, 짧은 뜻을 남기고 명사의 종류를 가리는 정규식과 출처 문구가 있습니다. 다른 언어는 같은 형식의 프로필과 그 프로필이 가리키는 자료 파일을 추가합니다. `coverage.py`의 `build`, `build-expressions`, `measure`와 `meanings.py`의 기본 언어는 `ko`이며, `--language TAG`로 바꿀 수 있습니다. 언어별 생성 파일이 섞이지 않도록 프로필의 `index` 경로를 언어별로 분리합니다.

`meanings.py`는 원본 번역표의 순서를 지키면서 다음 규칙으로 뜻을 최대 세 개 고릅니다. 보정 CSV가 있는 단어는 CSV가 우선합니다.

- `glossCleanup`: `...의`, `-에서`, `(기쁨의) 만세!` 같은 표기를 `~의`, `~에서`, `만세`로 맞춥니다. `~`가 붙은 뜻은 전치사·접속사 같은 기능어에만 쓰고, 결과에는 `~`를 뺀 `의`, `에서`를 넣습니다.
- `shortGlossPattern`: 한글이 든 짧은 뜻만 남기고 `/`, `~`, 낱자모가 섞인 뜻은 뺍니다.
- `omitTags`: 북한·연변 표기, 방언, 옛말, 비하 표시가 있는 뜻은 표시 없는 뜻이 하나도 없을 때만 씁니다.
- `regionalSpelling`: `련속`처럼 표시 없이 섞인 북한식 표기는 같은 단어에 표준 표기 `연속`이 있을 때 `omitTags`와 똑같이 다룹니다. 짝이 없으면 CSV로 고칩니다.
- `sameGloss`: 띄어쓰기나 `독일 사람`·`독일인`처럼 표기만 다른 뜻은 하나로 합칩니다.
- `laterTags`: 드문 말, 속어, 조동사 쓰임 같은 뜻은 뒤로 보냅니다.
- 한 뜻의 셋째 동의어는 다른 뜻보다 뒤에 둡니다.
- 명사는 그 단어가 든 복합어의 번역, 동사·형용사·부사는 같은 뿌리의 다른 표제어 번역(`kidnapper` 납치범 → `kidnap` 납치하다)과 보정 CSV에 쓰인 말을 근거로 앞에 둡니다. 고유명사나 전문어인 복합어 때문에 흔한 뜻이 밀린 말(`apple` 애플, `hobby` 새홀리기)은 `everyday.csv`에서 고칩니다.

배포본 `release/ko.sqlite.xz`는 전체 원본을 받은 뒤 `python3 coverage.py build`와 `python3 coverage.py release`로 다시 만듭니다.

`build`는 같은 단어일 때만 활용형을 원형에 잇습니다. 완곡한 말·애칭·`-er` 명사처럼 활용이 아닌 관계(`loving`/`fucking`, `wager`/`wage`), 지금 안 쓰는 활용형과 글자가 같은 다른 단어(`paste`/`pasta`), 그 단어의 항목에는 없고 원형의 활용표에만 잘못 적힌 것(`dubious`/`automatic`)은 `unrelated`에 따로 남깁니다. 예전 버전에서 그 이름으로 담은 단어를 되찾는 데 씁니다.

`python3 meanings.py --language ko --bundle /출력/경로`는 고정 배포본으로부터 `meanings.json`, `expressions.json`(묶음의 종류 `families` 포함), `DATA-LICENSE.md`를 한 디렉터리에 씁니다.

### 확장용 표현 목록

`build-expressions`는 Kaikki 원본의 뜻별 분류와 기존 SQLite 색인의 한국어 번역·활용형을 합쳐 `data/expressions.json`을 만든다. 기본 경로는 `--source`, `--index`, `--output`으로 바꿀 수 있다. 구버전 파일은 이 명령으로 다시 생성한다.

- `schemaVersion: 3`, `source`: 데이터 형식 버전과 출처·라이선스·변경 내역.
- `entries`: `[묶음 이름, Kaikki 품사, 한국어 번역 또는 null, 구문 유형, 목적어 허용 유형, 직역 후보 유무]`. 구문 유형은 불변화사(`particle`), 전치사(`preposition`), 사이에 직접목적어를 두는 전치사(`preposition-object`), 두 문형이 가능한 항목(`particle-or-preposition`), 기타 동사 표현(`verb`), 고정구(`fixed`), 감탄사와 동형인 서술형 형용사구(`predicative`)다.
- 관용·연어 근거가 있는 뜻과 구동사·전치사동사 문형으로 제한한다. 원자료의 반복 용례가 뒷받침하는 고정 보어도 포함한다. 발화 공식·담화 표지·문법 구성 및 직역뿐인 항목은 내보내지 않는다. 묶음 이름에 사전의 대소문자를 보존하고 끝의 가변 목적어 자리는 뺀다. 영어 뜻 본문은 내보내지 않는다.
- `forms`: `[동사 첫 단어의 원형, 활용형, …]` 배열. 활용형을 표현 표제어에 중복 저장하지 않는다.
- 파일과 [DATA-LICENSE.md](DATA-LICENSE.md)를 확장의 `probe/data/`에 함께 넣는다. 데이터는 확장 코드 라이선스와 별개다.

### 코퍼스 연관도 포함 빌드

[Tatoeba 다운로드](https://tatoeba.org/en/downloads)에서 영어 문장 압축 파일 `eng_sentences.tsv.bz2`를 받는다. `count`는 기본 사전, 비교할 기존 사전, SQLite 명사구 후보의 빈도만 기록한다. `build`는 기본 표현 목록에 관측 2회 이상·PMI 12 이상인 명사구 후보를 추가한다. 연관도 후보에는 영어 구문 파서가 필요하며 기존 구문 유형은 바뀌지 않는다. 원문 파일은 목록 배포에 필요하지 않다.

```sh
python3 coverage.py build-expressions --output data/expressions-base.json
python3 association.py count /경로/eng_sentences.tsv.bz2 data/ko.sqlite data/association-counts.json data/expressions-base.json
python3 association.py build data/ko.sqlite data/expressions-base.json data/association-counts.json data/expressions.json
```

- `association.scores`: 정규화 표제어별 `[관측 빈도, PMI]`. `corpus-compound`는 두 단어가 UD `compound` 또는 `amod`로 연결된 명사구에, `corpus-nominal`은 사전에 등재된 명사–전치사–명사구에 적용된다. 어느 쪽도 사전 등재나 구문 검사 없이 표시하지 않는다.
