# 사전 데이터 출처 및 이용 조건

- 원저자: [영어 위키낱말사전](https://en.wiktionary.org/) 기여자. 개별 항목의 편집 이력은 해당 항목의 역사에서 확인할 수 있다.
- 추출 및 제공: Tatu Ylönen의 [Wiktextract](https://github.com/tatuylonen/wiktextract), [Kaikki 원자료](https://kaikki.org/dictionary/rawdata.html).
- 콘텐츠 이용 조건: [위키낱말사전 저작권 고지](https://en.wiktionary.org/wiki/Wiktionary:Copyrights), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). 이 조건은 코드나 추출 도구 자체의 라이선스와 별개다. 개별 항목의 별도 고지가 있으면 그 고지도 따른다.
- 이 파이프라인의 변경: 영어 항목만 골라 표제어·품사를 정규화하고, 한국어 번역·활용형을 추출해 SQLite 색인으로 재편집한다. 번역을 새로 쓰거나 문맥 적합성을 판단하지 않는다.
- `expressions.json`은 Kaikki 뜻별 분류에서 만든 표현 틀과 가공 색인의 다단어 표제어·한국어 번역·동사 활용형을 결합한 별도 CC BY-SA 4.0 데이터다. 파일에 출처·라이선스·원본 메타데이터·변경 내역을 넣는다. 영어 뜻 본문은 포함하지 않는다.
- 가공 색인이나 표현 목록을 배포할 때는 확장에 동봉하는 경우에도 이 고지와 적용되는 CC BY-SA 조건 및 다운로드 메타데이터를 함께 제공한다. 개별 표제어의 출처는 `https://en.wiktionary.org/wiki/` 뒤에 해당 표제어를 붙여 찾을 수 있다. 원본 뜻 오류는 위키낱말사전, 추출 오류는 Wiktextract에 신고한다.
- 선택적 표현 연관도는 [Tatoeba 영어 문장 내보내기](https://tatoeba.org/en/downloads)의 Tatoeba 기여자 자료를 집계한 값이다. 원문은 [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/), 일부는 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)이다. 배포 목록에는 원문 문장·문장 ID·음성을 넣지 않고 사전 후보의 집계 빈도와 PMI만 넣는다. 생성물의 `association.source`에 다운로드 URL과 SHA-256을 기록한다. 코드는 이 원자료 조건과 별개다.
- Kengdic 및 WordNet 데이터는 사용하지 않는다.
