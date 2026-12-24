# 변경 기록

## 미출시

- 학습 자막이 넷플릭스의 이동 막대와 단추를 덮지 않고, 조작부가 나와도 자리를 옮기지 않습니다. 음성·자막 메뉴, 회차 목록, 일시정지 광고가 뜨면 원래 자막처럼 그 뒤로 갑니다.
- 단어를 누르거나 단어 창을 닫은 뒤에도 스페이스와 화살표가 바로 영상에 듣습니다. Tab으로 고른 단어에는 자막이 바뀌거나 스스로 옮길 때까지 머뭅니다.
- 단어 창의 `명사 뜻 안 띄움` 같은 까닭은 그 설정 하나만 바꾸면 자막에 뜻이 나올 때만 보입니다.
- 미리보기는 글자를 키워도 보통 크기의 영상과 같은 `/`와 이름을 보여 주고, 키운 줄만 커집니다. 자리가 모자라면 줄을 나눕니다. 미리보기에서 연 단어 창에도 `연습용 · 목록에 안 담김`이 보입니다.
- 단어 예외를 한꺼번에 바꿀 때 뜻 없는 단어가 섞여 있어도 나머지에는 `항상 뜻 보기`를 적용합니다.
- `뜻 앞에 품사 표시`를 켜면 묶음의 뜻 앞에는 모두 `표현`이 붙습니다.
- 사전 파일을 열 수 없어도 문장 구조, `/`, 밑줄은 나옵니다. 뜻과 시제 뜻만 빠지고, 설정 머리줄에 `사전 열기 실패 · 영상 탭 새로고침`이 보이며 단어 창은 `사전을 열지 못했습니다.`라고 알립니다.
- Enter를 떼지 않고 있어도 단추와 링크는 한 번만 눌립니다. 단어 창이 열리자마자 닫히거나 `+`가 담기와 빼기를 되풀이하거나 검색칸 Enter가 첫 결과를 담던 것을 고쳤습니다.
- 전체 초기화 뒤 영상에서 다시 담은 단어에 초기화 전의 담은 때가 붙던 것을 고쳤습니다.
- 예전 버전에서 담거나 뜻을 숨긴 단어가 새 이름으로 이어집니다. `Your Majesty`의 `majesty`는 `His Majesty`에서도 같은 단어이고, `loads of`에서 담은 `load`, `ex-wife`에서 담은 `ex`, `I'm`에서 담은 `i`는 문장에 그 말뿐일 때 `loads of`, `ex-wife`, `i'm`으로 옮겨집니다. 문장, 담은 때, 줄 수는 그대로입니다.
- 목적어가 있으면 `turn out the lights`는 `끄다`, `hid the letter`는 `숨기다`, `burn it`은 `태우다`가 먼저 나옵니다. `Ugh, gross!`와 `Oh, sweet.`처럼 외치는 형용사의 뜻도 나옵니다.
- 구동사의 뜻도 목적어가 있는지에 따라 맞는 것부터 나옵니다. `Warm up the soup.`은 `데우다`, `The sky cleared up.`은 `개다`입니다. `We are done.`의 `done`은 `끝난`, `Have you seen him?`의 `have`는 `했다`, `rock 'n' roll`은 `로큰롤`로 나오고, `Come on!`과 `Look out!`에도 밑줄과 뜻이 붙습니다. `must`의 뜻은 `해야 한다`로 다듬었습니다.
- 시제 이름: `Pay attention.`, `Play music.`, `Back off!`에 `명령`이 붙습니다. `She's gone.`은 `She is gone.`과 이름과 뜻이 같고, 그 뜻은 물건에도 맞는 `없어짐`입니다. `All he does is watch TV.`는 `is`와 `watch`를 따로 끊고, `You're mean.`의 `mean`은 `못된`으로 나옵니다.
- 시제 이름: `Line up!`, `Back the car up.`, `And call security.`에 `명령`이 붙고, `She's gone, man.`과 `She's gone but I'm here.`의 `gone`도 보어입니다.
- 뜻: `The war was lost.`의 `lost`는 `진`, `They burned down the barn.`은 `불태우다`, `Get her up.`은 `일으키다`가 먼저 나옵니다. `Everybody look out!`에도 밑줄과 뜻이 붙습니다.
- 업데이트한 뒤 `is`와 함께 담아 둔 `was`, `were`가 뜻 없이 남던 것을 고쳤습니다.
- 다음 화로 넘어가면 앞 화에서 연 단어 창이 닫힙니다.
- `construct`나 `constructor`를 검색하면 검색이 멈추고 앞 검색의 결과가 남던 것을 고쳤습니다.
- 맞는 단어를 모두 보여 주면서도 `이상`이 붙거나, 더 있는데 40개를 채우지 않던 검색 결과를 고쳤습니다. 사전을 열지 못하면 내 단어가 찾아져도 그 사실을 알립니다.
- `take back`, `work out`, `crash`의 뜻과 진행형·완료형의 일부 판정을 바로잡았습니다. 글자 그대로도 쓰이는 표현에는 그 뜻을 함께 보여 줍니다.

- 전치사·대명사·접속사·감탄사·수사·한정사의 뜻을 단어 창과 목록에서 볼 수 있습니다. 자막에는 `그 외 품사`를 켤 때만 나옵니다. 뜻 없이 담아 둔 단어도 목록과 내보내기에서 뜻이 채워집니다.
- 한국어 뜻의 순서를 가나다순에서 원본 사전의 순서로 바꿨습니다. 북한 표기, 방언, 옛말, 비하 표현은 다른 뜻이 있으면 보이지 않고, 뜻에 섞여 나오던 `~`, `/`, 낱자모와 똑같은 둘째 뜻을 없앴습니다.
- 자주 나오는 단어의 뜻을 자막에 많이 나오는 순서로 검토했습니다. `yeah`는 `응`, `nobody`는 `아무도`, `inflammation`은 `염증`으로 나옵니다. `him`, `yours`, `would`, `won't`, `gonna`, `whimper`처럼 뜻이 없던 말을 채웠습니다. `artistic`(예술적인), `loving`(다정한), `stamina`(체력)처럼 글자가 비슷한 다른 단어의 뜻으로 나오던 말은 제 뜻과 제 이름으로 나옵니다. 목록의 `store`는 `가게`, `ring`은 `반지`, `please`는 `제발`부터 나옵니다. `apple`(사과), `goose`(거위), `hobby`(취미), `song`(노래)처럼 흔한 뜻이 뒤로 밀려 있던 말도 제 순서로 나오고, `[rock music plays]`의 `rock`(록)과 `scored a goal`의 `goal`(골)처럼 다른 뜻이 맞는 자리는 함께 오는 말로 가립니다. 문장에서 쓰인 품사의 뜻이 사전에 없을 때 명사 뜻부터 늘어놓던 것을 가장 가까운 품사의 뜻으로 바꿨습니다. `Give it back.`의 `back`은 `뒤로`, `It's like you have superpowers.`의 `like`는 `처럼`, `There is a problem.`의 `there`는 `있다`, `[door closes]`의 `closes`는 `닫다`부터 나옵니다. `special care`(보살핌), `not that easy`(그렇게)처럼 그 품사의 뜻이 빠져 있던 말도 채웠습니다.
- 단어 수준·문법·표현·단어 뜻·모양: 미리보기 → `저장`(첫 설정은 `저장하고 마치기`). 저장 직후에만 `적용됨`이 잠깐 보입니다. 저장 전 `설정 되돌리기`(바뀐 탭에 점이 붙습니다) 또는 팝업 닫기 → 변경 취소. 언어·테마는 시스템 설정 창에서 따로 저장합니다.
- 외울 단어·단어 예외: `여러 개 고르기` → 개별 선택 또는 `전체 선택`(검색 중이면 내 목록의 검색 결과만) → `선택 빼기` → 확인. 단어 예외에는 `단어 예외 변경`도 있습니다. 단어 관련 동작은 바로 적용됩니다.
- `외울 단어` 탭에 최근 외울 단어 5개와 개별 빼기(`−`)를 보여 주고, 담은 단어가 없으면 담는 방법을 안내하고 그 안내에서 사전을 바로 엽니다. 팝업 높이는 담은 단어 수와 관계없이 그대로입니다. 목록·단어 창·동작 미리보기는 담기를 `+`, 빼기를 `−`로 표시합니다.
- 짝꿍 표현을 꺼도 미리보기에 같은 모양의 표시가 남던 문제를 고쳤습니다. 짝꿍 표현 예문이 `look after`처럼 구동사로도 읽히는 문장이어서 구동사 설정의 밑줄과 뜻이 보였습니다. 이제 `They took a break.`을 쓰며, 짝꿍 표현만 켜고 끕니다. `시제 뜻`, `전치사`, `그 외 품사`도 켜고 끌 때 차이가 보이는 예문(`She stood beside him.`, `She knows everyone.` 등)으로 바뀝니다.
- 단어 예외와 외울 단어는 설정 위에 뜨는 같은 모양의 창에서 검색하고 단어순·최신순·오래된순으로 정렬합니다. 검색창은 사전 전체에서 찾아 바로 등록하고, 이미 등록한 단어도 그 줄에서 단어 예외를 바꾸거나 `빼기`로 뺍니다. 일치하는 단어가 목록과 사전에 두 번 나오지 않고, 앞부분이 같은 단어 외에 표현 속 단어와 일부 글자로도 찾습니다. 저장 형식은 바뀌지 않습니다.
- 설정 탭마다 자막 미리보기와 `동작 미리보기`가 있습니다. 어느 탭에서나 저장 전 변경까지 지금 설정대로 보입니다. `단어 창`의 `Shift + 클릭`과 `뜻 클릭`을 각각 재생해 같은 창에서 전체 뜻과 단어 예외, 담기·빼기를 확인할 수 있습니다. 담은 단어의 노란 표시는 외울 단어 탭에서만 미리 봅니다. 미리보기에서 누른 것은 `연습용 · 목록에 안 담김`이라 실제 목록에 저장되지 않습니다.
- 영상 자막과 미리보기에서 `given up`처럼 붙어 있는 표현의 밑줄과 담기 표시가 한 덩어리로 이어집니다.
- 표현의 밑줄, 뜻, 단어 창, 담기, 단어 예외가 같은 결과를 씁니다. `spill the beans`처럼 밑줄만 있거나 뜻만 있던 표현이 없어지고, 켠 종류의 뜻은 `안 띄움`이 아닌 어느 단어 수준에서든 똑같이 나옵니다.
- `pull over`, `put down`처럼 자동으로 찾지 않는 구동사와 `Think it over.`, `Let me go!`, `Give me back my bag.`, `Come right back.`, `Come on over.`처럼 떨어져 있는 표현도 담거나 `항상 뜻 보기`로 정하면 자막에 표시합니다. `took out a knife`는 `꺼내다`로 나옵니다.
- 자막에서 본 뜻이 단어 창과 외울 단어에서도 맨 앞에 옵니다. 단어 창과 담은 단어에는 사전의 나머지 뜻도 모두 있어 `He opened the safe.`의 `safe` 창에서 `금고` 뒤의 `안전한`을 펼쳐 볼 수 있고, 품사는 그 품사의 뜻 앞에 적습니다. 앞의 뜻만 담아 둔 단어도 목록과 내보내기에서 나머지가 채워집니다. `뜻 개수`는 자막에 보이는 수만 정합니다. `charge my phone`과 `charge my tablet`처럼 같은 쓰임은 같은 뜻으로 나옵니다.
- `can't`, `mother-in-law`를 한 단어로 담고, `can't` 같은 줄임말은 단어 창과 목록에서 같은 뜻으로 보여 줍니다. `'cause`, `'til`, `o'`, `coulda`, `doin'`처럼 줄여 적은 말은 `because`, `until`, `of`, `could've`, `do`의 뜻으로 나오고 그 이름으로 담깁니다. 이미 담은 `em`이나 `coulda`는 `them`과 `could've`로 옮겨집니다. `laptop`, `haircut`처럼 한 낱말인 말은 `lap top`으로 띄어 쓴 자막에서도 `laptop`으로 나오고 담깁니다. `lap top`이나 `cell phone`으로 담은 단어와 예외도 `laptop`, `cellphone`으로 옮겨집니다. `C-coffee`처럼 더듬는 말은 `coffee`로 읽습니다. `creaks`, `creaked`, `creaking`은 문장이나 `[creaking]` 같은 소리 설명 어디에서 담아도 한 단어 `creak`입니다. `ca`, `creaking`처럼 예전 이름으로 담거나 예외로 정한 단어는 업데이트할 때 `can't`, `creak`로 바뀝니다. `artistic`을 담아 `autistic`이 된 단어도 담은 문장을 보고 `artistic`으로 되돌립니다. `Byers`, `Mr. Burns`, `[Manning]` 같은 이름은 보이는 그대로 담깁니다.
- `[whimpering]`, `[indistinct chatter]`처럼 괄호 안에 있고 뜻이 없는 단어도 `그 외 품사`가 아니라 제 품사로 나옵니다.
- 문장 뼈대: `There is a problem.`, `Who's that?`에 주어가 둘 붙거나 부르는 말과 `(nurse)` 같은 화자 표시에 이름이 붙던 문제를 고쳤습니다.
- 문장 뼈대: `I turned on the radio.`, `He put on a hat.`, `barking up the wrong tree`처럼 구동사 뒤 명사구에도 `Turn on the TV.`와 같은 `목적어`가 붙습니다.
- 뜻: `try on`이 `입어 보다 · 입어보다`처럼 띄어쓰기만 다른 같은 뜻을 나란히 보여 주던 것을 `shake off`와 함께 한 가지로 맞췄습니다.
- 시제 이름: `have come`·`was hit`·`She cut it.`처럼 꼴이 같은 동사의 시제를 문장 구조로 가리고, 가릴 수 없으면 시제를 적지 않습니다. 수동은 조동사와 함께 있어도 나오며 언제나 이름 맨 앞에 옵니다. `Turn the light off.`의 `off`에 따로 붙던 `동사`를 없앴습니다.
- 시제 이름: `What's happened?`가 수동이 아니라 현재완료로 나오고, 파서가 `'s`를 구두점으로 읽은 `Here's your coat.`에도 동사 이름이 붙습니다. 끝나지 않은 앞 자막에 `You look beautiful.`처럼 주어로 시작하는 문장이 이어져도 `You`가 목적어가 되지 않습니다.
- 뜻: `any more exciting`·`no more difficult`의 `more`는 `더 이상`이 아닌 낱말로 읽고, `Nut-proof`·`sex-wise`의 `proof`·`wise`와 `took the liberty`·`hit a lick`의 낱말 뜻은 붙이지 않습니다. `let go`에 `해고하다`, `kitten`에 `새끼 고양이`를 더했고 `mountain`·`reincarnation`에 붙어 나오던 옛말 두 개를 풀었습니다.
- 뜻: `He left a will.`의 `will`, `Open the can.`의 `can`처럼 조동사와 꼴이 같은 명사의 뜻도 단어 수준에 맞으면 저절로 나옵니다.
- 뜻: `nail`의 `못`, `board`의 `위원회`, `plant`의 `공장`처럼 비슷한 말에 밀려 보이지 않던 뜻이 다시 나옵니다. `He served in Iraq.`는 `복무하다`, `Light a match.`는 `성냥`, `My car is charging.`은 `충전하다`가 맨 앞에 옵니다.
- 뜻: `Head home.`·`It doesn't matter.`·`She's on leave.`·`a patient man`·`I'm broke.`의 뜻을 문장에 맞는 품사로 읽습니다. `He ran into the wall.`의 `부딪히다`가 돌아왔고 `Put on the table.`·`She laid in the bed.`에 구동사의 뜻이 붙지 않습니다.
- 뜻: `let one's guard down`, `ring the bell`, `get one's act together`, `I've got your back.`에 표현의 뜻이 나옵니다. 단어 수준이 `모두`이면 `peer pressure`는 두 낱말의 뜻을, `A taxi pulled up.`은 `pull up`의 뜻을 보여 줍니다.
- 예전에 `glasses`에서 담은 `glass`는 업데이트하면 `glasses`로 옮겨지고, `Mr. Raikes`의 단어 창 제목은 `raikes`입니다.
- 문장 뼈대: `She's quit.`·`What's gone wrong?`는 현재완료, `It's made of wood.`는 수동으로 나오고 `You'd love this place.`의 `'d`는 `would`로 읽습니다. `Someone cut the wire.`처럼 주어가 `someone`·`everybody`여도 과거를 가리고, `Are you there?`·`Is that your car?`·`What the hell happened?`는 주어를 하나만 붙입니다. `(Nurse)`·`(JOHN)`처럼 대문자가 든 괄호는 화자 표시로 보고 건너뜁니다.
- 문장 뼈대: `He's hurt.`는 수동, `I'd been waiting.`은 과거완료진행으로 나오고, `Everybody put your hands up!`처럼 명령일 수 있는 말에는 과거를 적지 않습니다. `No, it's no problem.`에는 주어를 하나만 붙이고, `Steve, come on.`·`I told her, Frank.`의 부르는 말에는 이름을 붙이지 않습니다. 사람 이름 `Will`을 동사로 읽지 않으며, `If the melon's still inside you`처럼 명사 뒤에 오는 `'s`에도 동사 이름이 붙습니다.
- 끊어 읽기: 동사의 이름과 `/`가 같은 덩어리를 가리킵니다. `I'm not taking / your survey.`, `I / just wanted`, `Do / you / really think`처럼 동사 바로 앞에서 그 동사를 꾸미는 말은 모든 시제에서 동사에 붙고, 주어가 끼면 거기서만 나뉩니다. `has sunk in`, `go back out`의 뒷말도 동사에 붙습니다. `She is painting houses.`의 `houses`는 목적어로, `It is interesting.`·`They were gone.`은 진행·수동이 아니라 보어로 나옵니다.
- 끊어 읽기: `/`가 한 구문의 속을 끊지 않습니다. `so many questions`, `right now`, `a while ago`, `Aunt Agnes`의 꾸미는 말은 꾸밈받는 말에 붙고 이름도 그 전체에 붙습니다. `even if`·`as long as`·`what if`는 한 접속사로, `Oh, my God`은 한 감탄사로 이어지며, 쉼표 없이 이은 `You and your mum`은 주어 하나입니다. `It is not / a trap.`의 `not`은 앞의 동사에 붙습니다. `Take / a seat`처럼 동사와 목적어 사이의 `/`는 그대로입니다.
- 문장 구조의 이름: `Trust me.`, `Tell him to go.`처럼 목적어가 하나뿐이면 `목적어`입니다. 다른 목적어나 전하는 말이 함께 있는 `I told you this.`, `Tell me why.`의 `you`와 `me`만 `간접목적어`입니다. `He is at home.`과 `He's at home.`, `I've been to Paris.`는 모두 `전치사구`입니다. `All right, let's go.`의 `All right`에는 `well`, `okay`처럼 이름을 붙이지 않습니다. `He ground his teeth.`는 `과거`, 단서가 없는 `They ground the corn.`은 `동사`만, `That's been going for hours.`는 `현재완료진행`으로 나옵니다.
- 뜻: `What are you looking for?`, `the problem we are dealing with`처럼 목적어가 앞으로 간 구동사에도 밑줄과 뜻이 나옵니다. `Boys, come on.`은 `Come on.`처럼 `어서`, `Hold on a minute.`은 `잠깐 기다리다`, `It brings back memories.`는 `떠올리게 하다`로 나옵니다.
- 문장 구조의 이름: `The man next door`는 주어 하나이고 `They moved in next door.`의 `next door`는 부사어입니다. `He ended up a hero.`처럼 구동사 뒤에서 주어가 무엇이 되었는지 말하는 명사는 보어입니다.
- `I'd no idea.`, `I'd... I'd go.`처럼 `'d` 뒤에 동사가 없는 자막에 학습 자막이 얹히지 않던 문제를 고쳤습니다.
- 시제 이름: `Just want to talk.`은 `현재`, `Just be quiet.`과 `Just don't touch it.`은 `명령`입니다. `Sit down and listen.`의 `listen`처럼 `and`, `or`로 이은 명령도 `명령`입니다. `The bill's paid.`와 `How'd you like it?`처럼 문장만으로 못 가르면 시제를 적지 않습니다. `It's exhausting.`은 진행이 아니라 보어이고, `Tom's driving.`에도 이름이 붙습니다. `No one's following.`처럼 주어가 부정이면 시제 뜻을 붙이지 않습니다.
- 문장 구조의 이름: `What the hell is this place?`의 `this place`와 `The answer is, money.`의 `The answer`는 주어입니다. `Get the hell out!`은 한 동사이고, `Remind me why I'm here.`의 `me`는 `간접목적어`입니다.
- 끊어 읽기: `Get / in here!`, `Once upon a time`, `Now and then`, `once in a while`의 속을 끊지 않습니다.
- 끊어 읽기: `/`를 여는 따옴표와 줄임 표시 앞에 놓습니다. `He said, / "I / can't wait."`, `Get / 'em / anywhere.`처럼 부호가 제 낱말에 붙어 있습니다.
- 뜻 없는 표현(`closed the door`, `hit the wall`)에는 밑줄을 긋지 않고, 단어 수준에서 `모두`를 고르면 그 안의 `door` 같은 쉬운 낱말 뜻을 보여 줍니다.
- 좁거나 낮은 화면과 팝업 미리보기에서 영어보다 주석을 먼저 줄입니다. 줄은 되도록 구문 사이에서 나누고, 두 줄에 걸친 구문의 이름은 한 번만 보입니다.
- `FBI가 왔어요.`처럼 영어 글자가 섞인 다른 언어 자막에는 학습 자막을 얹지 않습니다.
- 표현 고르기: `He is a black sheep.`, `air our dirty laundry`처럼 관사나 소유격 뒤에 오는 표현과 `dining table`, `cutting board`, `flying saucer` 같은 합성어의 뜻이 나옵니다. `I'll take it easy today.`처럼 문장 안에 들어간 말에는 `쉬엄쉬엄하다` 같은 동사 뜻이 붙고, `He stepped down.`의 단어 창에는 `step down`의 뜻도 보입니다. `He broke his leg.`, `He ran out of the house.`, `I ate a piece of cake.`처럼 글자 그대로인 말에는 표현의 뜻을 붙이지 않습니다. 관용구를 꺼도 그 자리에 `let out of` 같은 다른 표현이 잡히지 않습니다.
- 꺼 둔 표현 속 낱말: 표현의 뜻에 남아 있는 낱말 뜻만 보여 줍니다. `make fun of`의 `fun`처럼 뜻이 달라지는 낱말을 누르면 그 표현의 창이 열립니다.
- 낱말 뜻: 함께 오는 말이 뜻을 정하면 그 뜻이 자막 맨 앞에, 나머지 뜻이 뒤에 보입니다. `catch the last ferry`는 `타다`, `charge him with fraud`는 `기소하다`, `my late father`는 `작고한`입니다. `I'll miss this place.`는 시제가 바뀌어도 `그리워하다`이고, 단서가 모자란 `He served ten years.`에는 `복역하다 · 복무하다`가 함께 나옵니다. 고르는 기준은 `dict/choices.csv`에 한 줄씩 적혀 있어 누구나 제안할 수 있습니다. 문장의 꼴로 갈리는 뜻도 가립니다: `He opened the safe.`는 `금고`, `General Webb`은 `장군`, `He is missing.`은 `실종된`, `You're freaking her out!`은 `기겁하게 하다`, `He ground his teeth.`는 `갈다`(`grind`)입니다. `She is painting houses.`처럼 이름이 현재진행이면 `painting`의 뜻도 동사(`칠하다`)이고, `His hobby is fishing.`은 명사 그대로입니다. 동사의 뜻이 사전에 없으면 자막에 명사 뜻을 대신 보이지 않고, `double-edged`의 `edged`에 `조금씩 움직이다`를 붙이지 않습니다. `I-I love you.`에는 주어를 하나만, `The b-bomb`에는 `주어`를 붙입니다.
- 낱말 뜻: `It hurts.`는 `아프다`, `Turn it down!`은 `줄이다`, `He swung the bat.`는 `방망이`, `glasses`는 `안경`이 먼저 나옵니다. `Pop, wait!`와 `Daddy, look!`처럼 가족을 부르는 말에는 가족의 뜻이 나오고, `Ask Chase.`와 `Dr. Strange`처럼 이름인 말에는 자막에 보통 뜻을 붙이지 않습니다.
- 표현 고르기: `Turn on the TV.`, `Put on your coat.`, `They called off the wedding.`처럼 뒤에 오는 명사에 따라 빠지던 구동사와 `sleep like a log`, `I'm all ears.`, `hide and seek`의 뜻이 나옵니다. `turned down the road`와 `looked up at the sky`에는 붙지 않습니다. `Go over the plan.`처럼 가리기 어려운 말은 단어 창에 표현의 뜻도 보입니다.
- `He's found it.`처럼 줄임말 뒤에 `found`, `bore`가 오는 자막에 학습 자막이 얹히지 않던 문제를 고쳤습니다.
- `짝꿍 표현`과 `관용구`를 뜻으로 나눕니다. `take a shower`, `police officer`처럼 낱말을 이으면 알 수 있으면 짝꿍 표현, `of course`, `make fun of`처럼 통째로 외워야 하면 관용구입니다. `pay attention`과 `pay attention to`처럼 뒤에 전치사가 붙어도 종류가 같습니다. 꺼 둔 설정은 그대로이고, 그 설정을 따르는 표현이 바뀝니다.
- 짝꿍 표현의 밑줄과 뜻을 처음부터 보여 줍니다. 스스로 켜거나 꺼서 저장한 설정은 그대로입니다. `All right`는 대답(`좋아`), 확인하는 말(`알겠지`), 강조(`정말로`), 상태(`괜찮은`)를 가려 보여 주고, 칭찬하는 `Well done`에는 `완전히 익힌`을 붙이지 않습니다.
- 외울 단어 내보내기(CSV·Anki)를 외울 단어 목록 창의 맨 아래로 옮겼습니다. 나가는 단어 수가 단추 옆에 보이고, 담은 단어가 없으면 단추가 꺼집니다.
- 시제 이름 옆의 뜻이 예문 한 문장이 아니라 모든 자막에 나옵니다. 완료·진행·수동이 든 이름마다 뜻이 하나씩 있고(`현재완료 · 지금과 이어진 일`), `used to`(`예전엔 그랬음`), `have been to`(`가 본 적 있음`)처럼 제 뜻이 있는 표현에는 그 뜻이 붙습니다. 이름은 `시제 뜻`이고 `시제·문법 이름`에 딸린 설정입니다. 꺼 둔 설정은 그대로입니다.
- 자막에 뜻을 얼마나 띄울지를 `단어 수준` 한 줄(`모두`·`초급`·`중급`·`고급`·`원어민`·`안 띄움`)에서 고릅니다. `단어 뜻`에 따로 있던 뜻 켜고 끄기와 쉬운 낱말 켜기는 `안 띄움`과 `모두`가 되었고, 쓰던 설정은 업데이트할 때 옮겨집니다. `항상 뜻 보기`로 정한 단어는 `안 띄움`에서도 나옵니다.

- `시스템 설정` → `데이터` → `전체 초기화`: 확인 후 설정은 기본값으로, 외울 단어·단어 예외는 모두 삭제. 되돌릴 수 없습니다.
- 목록 창과 단어 창의 `×`(닫기), CSV·Anki 내보내기 아이콘과 툴팁.
- 최근 외울 단어와 두 목록 창에서 한 줄에 다 들어가지 않는 표현과 뜻을 화살표로 펼쳐 볼 수 있습니다. 검색 결과와 여러 개 고르는 중에도 같습니다.
- CSV와 Anki 파일의 차례가 외울 단어 창에서 고른 정렬과 같습니다. CSV에서 `- Are you there?`처럼 `- `로 시작하는 대사가 엑셀에서 `#NAME?`로 바뀌지 않습니다.
- 목록 창에서 `Esc`를 누를 때마다 고르기, 검색어, 창이 하나씩 끝납니다. 목록·시스템 설정·확인 창을 `Esc`로 닫아도 팝업은 남습니다. 뺀 줄이 사라진 뒤 다시 담은 단어에는 예전 문장과 날짜가 붙지 않습니다.
- `저장 전` 표시와 켜진 `저장`은 고른 값이 저장된 값과 다를 때만 있습니다. 문법 색과 동사 색을 서로 다른 화면에서 바꿔 저장해도 둘 다 남습니다.
- 미리보기: 항목을 누르면 어느 단어 수준에서나 그 차이가 보이는 예문이 나오고, `단어 수준`과 `단어 뜻` 탭에서도 `/`가 보입니다. 품사를 꺼서 단어 수준을 바꿔도 예문에 뜻이 없으면 그 까닭을 보여 줍니다.
- 자막 상태는 앞에 본 탭과 관계없이 열려 있는 넷플릭스 영상을 따릅니다. 확장을 꺼 둔 사이 다른 사이트로 옮긴 탭에 새로고침하라고 하지 않습니다.
- 설정 화면: `모양` 탭의 줄 이름이 꺾이거나 첫 도움말이 제목을 가리지 않고, 학습 자막을 끄면 색 칸과 이름까지 같이 흐려집니다. 낮은 영상의 단어 창에서도 담기 단추가 다 보이고, 자리가 더 모자라면 이름과 첫 뜻이 먼저 보입니다.

- 설정 화면, 목록 창, 영상 위 단어 창이 하나의 색·모서리·그림자 체계를 쓰고, 라이트·다크 테마를 지원합니다. 머리줄 오른쪽 `시스템 설정`의 `테마`에서 자동(시스템 설정 따름, 기본값)·라이트·다크를 고르며, 선택은 `option:theme`에 저장됩니다. 저장값이 없는 기존 사용자는 자동으로 표시되고 기존 설정·저장 단어·단어 예외는 바뀌지 않습니다. 영상 위 자막 글자 색은 테마와 무관합니다.
- 머리줄 오른쪽에 `시스템 설정` 창을 추가했습니다. 화면 언어와 테마를 `모양` 탭과 머리줄에서 옮겼고, 버전과 라이선스·사전 출처를 함께 보여 줍니다. 첫 설정 화면에서도 같은 단추로 열 수 있습니다. 저장 형식은 바뀌지 않습니다.
- 같은 일은 같은 말로 바꿨습니다. 외울 단어는 `담기`·`빼기`, 꺼진 상태는 `학습 자막 꺼짐`, 단어 예외 선택은 `항상 뜻 보기`·`설정대로 뜻 보기`·`뜻 숨기기` 순서입니다. 단어 창에서 담거나 빼고 단어 예외를 바꾸면 바로 적용되고 창은 열려 있습니다. 학습 자막을 끄면 자막 설정과 미리보기가 흐려지고, 자막 읽기·사전 열기 실패는 붉은 점으로 구분합니다. Anki 내보내기 파일 이름은 `SubLine-외울단어-Anki.txt`입니다.
- 새로 추가한 단어 예외는 기존 규칙과 별도로 `ruleAdded:단어`에, 외울 단어는 `saved:단어`의 `addedAt`에 추가 시각(밀리초)을 저장합니다. 기존 항목은 변경하지 않고 시간순 정렬에서 시각이 있는 항목 뒤에 단어순으로 표시합니다. CSV·Anki 내보내기에는 시각을 포함하지 않습니다.

## 0.1.0

- PC 크롬 계열 브라우저의 넷플릭스 영어 자막 위에 동사·시제와 문장 구조를 표시합니다. 원문에 끊어 읽기 경계(`/`)를 넣고 구동사와 관용구에 기본으로 밑줄을 표시합니다.
- 단어 수준에 맞춰 한국어 뜻을 표시합니다. 단어나 표현의 전체 뜻을 열고, 개별 항목의 뜻을 항상 표시하거나 숨길 수 있습니다.
- 자막에서 외울 단어와 표현을 담고, 뜻과 자막 문장을 CSV 또는 Anki용 탭 구분 텍스트로 내보낼 수 있습니다.
- 설정 화면의 예문으로 표시 항목, 글꼴·크기·색, 자막 위치를 미리 확인할 수 있습니다. 자막 분석과 사전 조회는 브라우저 안에서 이루어집니다.
- 저장소 하나를 내려받아 한국어 사전을 포함한 확장 ZIP을 빌드할 수 있습니다.
