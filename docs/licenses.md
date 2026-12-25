# 라이선스와 출처

확장 코드, 사전 데이터, 번들 모델과 런타임에는 각각 다른 라이선스가 적용됩니다.

## SubLine 코드

확장 코드 및 `dict/` Python 스크립트<br>
MIT ([LICENSE](../LICENSE), [extension/LICENSE](../extension/LICENSE))

## 사전·표현 데이터

영어 위키낱말사전 기여자 원자료(Wiktextract / Kaikki 추출본), SubLine 기여자의 보정 데이터 (선택적 연관도 집계 원자료 Tatoeba 기여자의 영어 문장은 CC BY 2.0 FR 및 일부 CC0 1.0이며, 배포 목록에는 원문 없이 빈도와 PMI만 포함)<br>
CC BY-SA 4.0 ([dict/DATA-LICENSE.md](../dict/DATA-LICENSE.md))

Kengdic과 WordNet 데이터는 사용하지 않습니다.

## 어휘 빈도 목록

New General Service List 1.2 (Browne, Culligan, Phillips, 표제어 순위 목록 추출)<br>
CC BY-SA 4.0 ([extension/NGSL.LICENSE](../extension/NGSL.LICENSE))

## 구문 분석 모델

SubLine이 학습한 `subline-parser-v1` — ONNX 그래프(`parser.onnx`, `relations.onnx`, `google/electra-small-discriminator`에서 시작해 UD English EWT, Tatoeba, Project Gutenberg로 학습) / 토크나이저(`google/bert_uncased_L-4_H-256_A-4` 기반)<br>
ONNX CC BY-SA 4.0 · 인코더와 토크나이저 [Apache 2.0](../extension/Apache-2.0) ([MODEL_LICENSE.md](../experiments/skeleton/extension/MODEL_LICENSE.md))

모델 실행 코드는 WritingLint 0.3.3 (Nikhil Verma)<br>
MIT (빌드 결과에 `assets/WritingLint.LICENSE` 포함)

Apache 2.0 전문은 저장소에 포함되어 있어 `/usr/share/common-licenses/Apache-2.0` 파일이 없어도 됩니다.

## ONNX Runtime Web 1.27.0

Microsoft Corporation (빌드 ZIP에 `ONNXRuntime.LICENSE`, `ONNXRuntime.ThirdPartyNotices.txt` 포함)<br>
MIT ([ONNXRuntime.LICENSE](../experiments/skeleton/extension/ONNXRuntime.LICENSE), [저장소의 제3자 고지](../experiments/skeleton/extension/ONNXRuntime.ThirdPartyNotices.txt), [상류 제3자 고지](https://raw.githubusercontent.com/microsoft/onnxruntime/v1.27.0/ThirdPartyNotices.txt))

## compromise

Spencer Kelly<br>
MIT ([compromise.LICENSE](../probe/vendor/compromise.LICENSE))
