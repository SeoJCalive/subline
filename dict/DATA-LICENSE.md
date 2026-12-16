# 사전 데이터 출처 및 이용 조건

- 원저자: [영어 위키낱말사전](https://en.wiktionary.org/) 기여자. 개별 항목의 편집 이력은 해당 항목의 역사에서 확인할 수 있다.
- 추출 및 제공: Tatu Ylönen의 [Wiktextract](https://github.com/tatuylonen/wiktextract), [Kaikki 원자료](https://kaikki.org/dictionary/rawdata.html).
- 콘텐츠 이용 조건: [위키낱말사전 저작권 고지](https://en.wiktionary.org/wiki/Wiktionary:Copyrights), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). 이 조건은 코드나 추출 도구 자체의 라이선스와 별개다. 개별 항목의 별도 고지가 있으면 그 고지도 따른다.
- 이 파이프라인의 변경: 영어 항목만 골라 표제어·품사를 정규화하고, 한국어 번역·활용형을 추출해 SQLite 색인으로 재편집한다. 번역을 새로 쓰거나 문맥 적합성을 판단하지 않는다.
- `expressions.json`은 Kaikki 뜻별 분류에서 만든 표현 틀과 가공 색인의 다단어 표제어·한국어 번역·동사 활용형을 결합한 별도 CC BY-SA 4.0 데이터다. 파일에 출처·라이선스·원본 메타데이터·변경 내역을 넣는다. 영어 뜻 본문은 포함하지 않는다.
- 가공 색인이나 표현 목록을 배포할 때는 확장에 동봉하는 경우에도 이 고지와 적용되는 CC BY-SA 조건 및 다운로드 메타데이터를 함께 제공한다. 개별 표제어의 출처는 `https://en.wiktionary.org/wiki/` 뒤에 해당 표제어를 붙여 찾을 수 있다. 원본 뜻 오류는 위키낱말사전, 추출 오류는 Wiktextract에 신고한다.
- 선택적 표현 연관도는 [Tatoeba 영어 문장 내보내기](https://tatoeba.org/en/downloads)의 Tatoeba 기여자 자료를 집계한 값이다. 원문은 [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/), 일부는 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)이다. 배포 목록에는 원문 문장·문장 ID·음성을 넣지 않고 사전 후보의 집계 빈도와 PMI만 넣는다. 생성물의 `association.source`에 다운로드 URL과 SHA-256을 기록한다. 코드는 이 원자료 조건과 별개다.
- `expressions-v6.json`: `python3 frames.py data/expressions-v5.json data/ko.sqlite data/expressions-v6.json`으로 만든다. 위의 Wiktionary·Kaikki와 Tatoeba 출처·고지를 유지한다. SubLine 기여자가 직접 작성한 영어 학습 문형을 추가하고 발화 공식과 일부 명사구를 제외했다. 새 동사의 활용형은 같은 Wiktionary 색인에서 가져왔다. 원문 자막·검증용 정답·추가 번역은 포함하지 않는다. 추가한 문형과 수정된 데이터는 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode.en)으로 제공한다. 사전과 MIT 코드는 별도 저작물이다.
- 브라우저 구문 분석에는 [WritingLint 0.3.3 배포본](https://registry.npmjs.org/writinglint-parser-node/-/writinglint-parser-node-0.3.3.tgz)의 `compact-int8-v1`을 사용한다. Nikhil Verma 및 WritingLint 기여자의 ONNX 그래프(UD English EWT 기반)는 CC BY-SA 4.0, Google BERT 계열 토크나이저는 [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)이다. 원본 그래프·토크나이저를 수정하지 않았다. 확장에 동봉할 때 원 배포본의 `MODEL_LICENSE.md`(기여자·변경 이력)와 해당 라이선스·저작권 고지를 함께 제공한다.
- `meanings.csv`와 `supplement.csv`는 SubLine 기여자가 작성한 짧은 한국어 풀이·표시 순서다. 두 파일과 `meanings.json`은 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode.en)으로 제공한다. 원본 색인의 한국어 번역 중 짧은 한글 풀이와 활용형을 골라, 기본형·품사별로 위 두 파일의 풀이를 우선 적용했다. 자막 원문·작품 정보는 포함하지 않는다. `source`에 위키 원본 메타데이터와 보정 파일별 SHA-256을 포함한다.
- 가공 자료는 상업적으로도 재배포할 수 있다. 출처·저작자·조건 링크·변경 사실을 유지하고, 다시 가공해 공유할 때도 동일하거나 호환되는 허용 조건을 적용한다. 수령인의 재사용을 제한하는 추가 약관이나 기술적 조치를 붙이지 않는다. 코드의 MIT 조건과는 별개다.
- `meanings.json`의 단일 명사 후보는 같은 Wiktionary 색인에서 그 단어로 시작하거나 끝나는 다단어 표제어의 한국어 번역에 해당 풀이가 얼마나 자주 포함되는지에 따라 재정렬했다. 동률은 기존 순서, 수동 보정은 항상 우선이다. SubLine 기여자가 작성한 문맥별 짧은 한국어 풀이도 위 CC BY-SA 4.0으로 제공한다. 별도 학습 사전의 문구나 자막은 사용하지 않는다.
- `supplement.csv`의 회화·직함·학교·공공 업무 어휘 및 구동사 보강도 SubLine 기여자가 작성한 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 자료다. 배포 중인 SubLine의 구동사 문형과 위 v6 표제어·집계 정보를 참고해 짧은 한국어 풀이를 추가하고 순서를 조정했다. 자막이나 평가용 문장을 배포 자료에 넣지 않았다.
- `supplement.csv`의 추가 어휘·다의어와 문맥별 풀이도 SubLine 기여자가 작성한 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 자료다. 검토 대상은 확장에 동봉한 NGSL 목록과 기존 사전·v6 표현 목록에서 골랐다. NGSL의 출처와 조건은 확장의 `NGSL.LICENSE`에 있다. 보정표에 빈도 순위나 자막 예문을 넣지 않았다.
- Kengdic 및 WordNet 데이터는 사용하지 않는다.
