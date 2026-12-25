# 설치와 빌드

아직 크롬 웹스토어에 등록되어 있지 않아 저장소를 내려받아 로컬에서 빌드한 뒤 크롬에 불러와 사용합니다.

**필요 환경:** Chrome 116 이상, Git, Node.js(npm), Python 3.9 이상, Bash, `curl`, `tar`, `unzip`, `flock`(util-linux)

## 빌드

빌드 과정에서 모델과 토크나이저는 이 저장소의 [`parser-v1` 릴리스](https://github.com/SeoJCalive/subline/releases/tag/parser-v1)에서, 런타임 파일은 npm 레지스트리에서 내려받습니다. 압축 사전 데이터는 저장소의 [`dict/`](../dict/)에 포함되어 있습니다.

저장소 접근 권한이 있는 상태에서 빈 작업 디렉터리에 다음 명령을 실행합니다.

```sh
git clone https://github.com/SeoJCalive/subline.git
cd subline
bash experiments/skeleton/fetch-extension.sh
archive=$(flock .git/subline-zip.lock python3 extension/build.py dist) &&
  unzip -qo "$archive" -d dist/subline
```

## 크롬에 불러오기

1. Chrome에서 `chrome://extensions`를 열고 **개발자 모드**를 켭니다.
2. **압축해제된 확장 프로그램을 로드합니다**를 눌러 `subline/dist/subline` 폴더를 선택합니다.
3. 넷플릭스 웹 플레이어에서 영어 자막을 켭니다. 확장을 설치하거나 다시 켜기 전에 이미 열어 둔 영상 탭은 새로고침합니다.

## 새 버전으로 바꾸기

1. 처음 내려받은 `subline` 폴더에서 `git pull`을 하고, 위의 `bash …`부터 끝까지 다시 실행합니다.
2. `chrome://extensions`의 SubLine에서 새로고침(`↻`)을 누르고, 열어 둔 영상 탭도 새로고침합니다.

담은 단어와 설정은 그대로 남습니다. 확장을 삭제하거나 다른 폴더에서 불러오면 남지 않습니다.

[자막과 설정](settings.md) · [로컬 검사 실행](../CONTRIBUTING.md#로컬-검사-실행)
