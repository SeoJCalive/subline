# SubLine 사전 누락률 검증

영어 위키낱말사전 원본에서 SubLine의 영어 자막 어휘에 해당 품사의 한국어 뜻이 있는지 확인한다. 뜻의 문맥 적합성은 판정하지 않는다. Python 3.9 이상이 필요하다.

```sh
python3 coverage.py download
python3 coverage.py build
python3 coverage.py measure /경로/화별.json
python3 coverage.py measure /경로/화별.json --labels /경로/뜻-대상.csv
```

- 전체 원본은 2026-10-01 Wiktionary 덤프 추출본 기준 압축 약 3.08 GB다. 내려받기와 색인은 Git에서 제외된 `data/`에 둔다. 다운로드 URL·응답 시각·파일 크기·SHA-256은 원본 옆 `.source.json`과 색인에 남는다.
- 작은 원본 표본: `python3 coverage.py download --sample-bytes 2097152 --output data/sample.jsonl.gz` → `python3 coverage.py build --source data/sample.jsonl.gz --index data/sample.sqlite`. 측정할 때도 `--index data/sample.sqlite`를 사용한다. `partial_sample: true`인 결과는 전체 사전 커버리지로 해석하지 않는다.
- 사람 지정 CSV: `cue_id,surface,pos,lemma`. 뜻을 띄울 등장마다 한 행(묶음은 한 행), Kaikki 품사 코드를 사용한다. `lemma`를 비우면 색인 활용형으로 역변환한다. 자동 선택은 JSON의 내용어·묶음 후보를 쓴다.
- `types`는 표제어·품사 쌍, `tokens`는 등장 횟수다. `missing_headword`는 표제어 없음, `missing_pos`는 표제어가 있으나 해당 품사 없음, `missing_korean`은 해당 품사에 한국어 뜻 없음이다. 세 경우를 합산해 `missing_rate`를 낸다. 분모가 0이면 `null`이다. 활용형 후보가 복수이고 문맥 기본형 단서가 없으면 표면형을 세고 해당 등장 수를 `ambiguous_occurrences`에 표시한다.
- 출처·이용 조건: [DATA-LICENSE.md](DATA-LICENSE.md). 로컬 검증: `python3 test_coverage.py`.
