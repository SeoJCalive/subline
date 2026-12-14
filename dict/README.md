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

### 확장용 표현 목록

`build-expressions`는 Kaikki 원본의 뜻별 분류와 기존 SQLite 색인의 한국어 번역·활용형을 합쳐 `data/expressions.json`을 만든다. 기본 경로는 `--source`, `--index`, `--output`으로 바꿀 수 있다. 버전 1 파일은 이 명령으로 다시 생성한다.

- `schemaVersion: 2`, `source`: 데이터 형식 버전과 출처·라이선스·변경 내역.
- `entries`: `[표제어, Kaikki 품사, 한국어 번역 또는 null, 구문 유형, 목적어 허용 유형, 직역 후보 유무, 근거 등급]`. 구문 유형은 불변화사(`particle`), 전치사(`preposition`), 사이에 직접목적어를 두는 전치사(`preposition-object`), 두 문형이 가능한 항목(`particle-or-preposition`), 부정사 표지(`infinitive`), 기타 동사 표현(`verb`), 정형 발화(`formula`), 고정구(`fixed`)다.
- 근거 등급은 위키낱말사전의 구동사·전치사동사·관용구 분류(3), 정형 발화 및 비표지 타동사+전치사 후보(2), 일부 다단어 동사구·전치사구(1) 순이다. 등급은 관측 빈도나 문맥별 뜻의 확률이 아니다. 지원할 영어 뜻이 있는 항목만 남기며 영어 뜻 본문은 내보내지 않는다.
- `forms`: `[동사 첫 단어의 원형, 활용형, …]` 배열. 활용형을 표현 표제어에 중복 저장하지 않는다.
- 파일과 [DATA-LICENSE.md](DATA-LICENSE.md)를 확장의 `probe/data/`에 함께 넣는다. 데이터는 확장 코드 라이선스와 별개다.
