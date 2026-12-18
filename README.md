# 리센느 월드 투어 테마 (팬 제작, 검토용 시안)

리센느 캐릭터 MAY · MINAMI · LIV · ZENA · WONI를 도트로 담은 [Herdr](https://herdr.dev) 테마입니다.
Herdr는 개발자가 여러 프로젝트와 AI 작업(에이전트)을 한 화면에서 관리하는 프로그램이고, 이 테마는 그 화면을 리센느의 월드 투어처럼 꾸몄습니다.

- 비영리 제작물입니다. 판매·광고·후원 등 수익 목적이 없습니다.
- 지금은 검토용 시안으로 `develop` 브랜치에만 있고, 정식 버전(`main`)에는 넣지 않았습니다.
- 확인을 받은 뒤에만 정식으로 배포 예정입니다. 공개가 어렵다고 하시면 private하게 개인으로만 사용 할 생각입니다.

| | |
| --- | --- |
| **1. 전체 화면**<br>![전체 화면](docs/media/mascot/01-overview.gif) | **2. 리더와 크루**<br>![리더와 크루](docs/media/mascot/02-leader-and-crew.gif) |
| **3. 일하는 멤버**<br>![일하는 멤버](docs/media/mascot/03-mascot-at-work.gif) | **4. 도움이 필요한 멤버**<br>![도움이 필요한 멤버](docs/media/mascot/04-mascot-needs-you.gif) |
| **5. 탭**<br>![탭](docs/media/mascot/05-mascot-tabs.gif) | |

원본 영상(mp4): [01 전체 화면](docs/media/video/mascot/01-overview.mp4) · [02 리더와 크루](docs/media/video/mascot/02-leader-and-crew.mp4) · [03 일하는 멤버](docs/media/video/mascot/03-mascot-at-work.mp4) · [04 도움이 필요한 멤버](docs/media/video/mascot/04-mascot-needs-you.mp4) · [05 탭](docs/media/video/mascot/05-mascot-tabs.mp4)

## 이렇게 쓰고 있습니다

시연 영상은 실제 업무 화면이 아닌 시연용 창과 예제 프로젝트(`concert-app`, `ticket-api`, `fan-site`)로 촬영했습니다.

1. **전체 화면**: 터미널 뒤에는 투어 지도 전체(한국부터 월드까지)가, 창의 나머지에는 흐린 밤하늘이 깔립니다. 창 크기와 상관없이 지도의 모든 장소가 보입니다. 왼쪽에는 지금 일하는 멤버(PARTY)와 작업 공간 목록, 위쪽에는 멤버 얼굴이 붙은 탭이 보입니다.
2. **리더와 크루**: 작업 공간마다 왕관을 쓴 리더 멤버가 정해지고, 그 안에서 일하는 AI 에이전트는 나머지 네 멤버가 한 명씩 차례로 맡습니다. 네 명이 다 나온 뒤부터 다시 돌아가며 맡습니다.
3. **일하는 멤버**: 에이전트가 파일을 읽으면 책을, 명령을 실행하면 작은 터미널을, 작업을 마치면 색종이를 띄우며 멤버가 하는 일을 보여 줍니다. 카드 뒤 배경은 투어 지도의 한 장소이며 한 시간마다 바뀝니다.
4. **도움이 필요한 멤버**: 에이전트가 사용자의 허락을 기다리면 멤버 옆에 "!" 말풍선이 뜨고, 왼쪽 목록의 "Needs you"에 올라옵니다.
5. **탭**: 탭마다 맡은 멤버의 얼굴이 붙습니다. 탭 이름을 멤버 이름(예: `ZENA`, `제나`)으로 지으면 그 멤버가 맡습니다.

## 들어간 이미지

| 이미지 | 위치 | 설명 |
| --- | --- | --- |
| 멤버 도트 5종 | `mods/mascot-party/poses`, `faces` | 리센느 공식 캐릭터를 참고해 그린 도트 이미지 |
| 멤버 동작 | `mods/mascot-party/sprites` | 위 도트에 책·연필·터미널 같은 작은 소품을 더해 만든 움직임 |
| 월드 투어 지도 | `backgrounds/mascot-tour-wide.png` | 생성형 AI로 만든 배경 |
| 터미널 뒤 지도 · 밤하늘 | `backgrounds/mascot-tour-map.png`, `mascot-tour-sky.png` | 위 지도에서 만든 것: 지도는 터미널 영역에 통째로 맞추고(가장자리 페이드), 나머지는 흐린 밤하늘 |
| 카드 배경 · 밤하늘 띠 | `mods/mascot-party/backdrops`, `tour` | 위 지도에서 잘라 낸 부분 |

캐릭터와 이름에 대한 권리는 리센느 측에 있습니다. 필요한 출처 표기나 이용 조건이 있으면 그대로 반영하겠습니다.

## 문의

이 저장소의 [Issues](https://github.com/treemiddle/herdr-spaces-tree/issues)에 남겨 주시면 확인하겠습니다.

---

Herdr Spaces Tree 자체(설치, 기능, 사용법)는 [main 브랜치 README](https://github.com/treemiddle/herdr-spaces-tree/blob/main/README.md)를 보세요.
