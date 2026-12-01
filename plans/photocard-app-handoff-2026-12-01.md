# 포토카드 앱 전달 (2026-12-01)

개발자용 변경 정리. 기준 커밋 `e2064f4`(11/30 마지막 전달분) 이후 45개 커밋. 커밋 수는 많지만 비교 링크의 "Files changed" 탭에는 최종 결과만 합쳐서 보인다.

- 전체 변경 비교: https://github.com/soyee-1469/photocard/compare/e2064f4...main
- 라이브 시안: https://photocard-kappa-nine.vercel.app/service/app/
- 새 관리자(1단계): https://photocard-kappa-nine.vercel.app/service/admin/

> 저장은 전부 브라우저 localStorage다. 서버가 붙을 때 바꿀 곳은 아래 "서버 연결 지점"에 모았다.

## 1. 상품 구조: 일반 랜덤 / 레어 랜덤

| | 일반 랜덤 (Normal) | 레어 랜덤 (Rare) |
|---|---|---|
| 구성 | 가수별 포토카드(앨범 + 투어·팬미팅·콜라보 카드 포함) | 가수별 특전 카드(럭키드로우, 예판특전, MD 특전 등) |
| 데이터 | `STOCK_PRODUCTS` (`line` 없음 = random) | `RARE_PRODUCTS` (`line: "rare"`, id `<artist>-rare`) |
| 가격(TP=원) | BLACKPINK·SEVENTEEN·TWICE 8,000 / BTS 9,000 / CORTIS 12,000 | 11,000 / 12,000 / 13,000 |
| 홈 위치 | 아래 "일반 랜덤" 선반 캐러셀 | 위 "레어 랜덤" 가로 레일(최대 10개, 한 방향으로 계속 자동 넘김) + 전체보기 2열 |
| 이미지 띠 | NORMAL | RARE |

- 생성: `service/scripts/build-stock-catalog.py` → `service/shared/stock-catalog.js`. 특전(`구분=특전`)은 `RARE_PRODUCTS`로만 가고 일반 상품에 섞이지 않는다.
- 등급: `NORMAL` 일반 / `RARE` 레어(=특전) / `SUPER_RARE` **스페셜**(예정, 재고 없음). 기능명세의 일반·희귀(Rare)·스페셜(Special)과 대응. 예전 저장값 `SPECIAL`(특전)은 `RARE`로 바뀌므로, 스페셜의 내부 값은 일부러 `SUPER_RARE`로 둔다.
- 특전 스캔 82장 추가: `assets/photocards/` (레어 상품 카드 사진).
- 선반 커버: 앨범 비율 그대로 자른 투명 PNG `assets/covers/<GROUP>/shelf/*.png`, `SHELF_GROUPS[].shelfCovers`. 선반에서는 모두 같은 높이(118px)로 그린다. 실물 크기 차이는 실측값을 받은 뒤 다시 넣는다(지금 이미지는 시안용이라 크기 차이가 실제가 아니었음).
- 앞으로 가수별 상품은 **일반 / 레어 / 스페셜** 세 가지만 등록된다(스페셜 화면 모양은 준비됨, 데이터·관리자 등록은 아직).

## 2. 화면 규칙 (손님 앱 `service/app/`)

**레어는 구성 숫자를 숨긴다**
- 종수·남은 장수·카드 번호를 보이지 않는다: 목록, 상세, 결제 시트, 펼침, 결과 모두.
- 남은 재고 ≤ 기준(기본 5, 상품별 `lowStock`)이면 RARE 띠 아래 "소량 재고".
- 상세 문구 "특전 카드 중 랜덤 1장", 결과 제목 "<가수> 특전".

**품절**
- 상품의 모든 카드가 0장이 되면 품절(관리자 상태가 판매중이어도). 일반·레어 모두 마지막 1장까지 판다(예전 "2종 미만 판매중지" 규칙 삭제, `MIN_DRAWABLE_KINDS = 1`).
- 상세 구성의 카드별 품절 표시: **일반은 보인다**(흑백 + "품절"), **레어는 숨긴다**(`SHOW_RARE_CARD_SOLDOUT = false`). 상세 안내 문구도 두지 않는다(2026-12-01 결정으로 뺌). 일부 카드 소진 가능성은 이용약관 제4조(v1.1)에만 있다.
  - 운영 결정(2026-12-01): 우선 이대로 간다. 나중에 문제가 되면 상세 구성에서 **앞면(흐린 사진)을 빼고 뒷면만** 보여 주고, **"N종 중 1종 랜덤"**처럼 종수 기준 문구로 바꾼다.
- 레어 품절: 검정 "품절" 띠 + 흑백. 일반 선반: "품절" 글자만.

**연속 뽑기**
- 최대 5장, 남은 재고가 적으면 그 장수까지(`multiCount`). 1장 남으면 1장 뽑기만.
- 개봉 포장 수: 뽑기 전 재고가 5장 미만이면 그 장수만큼 부채꼴, 아니면 5개 부채꼴/10개 원형.
- 2~4장 펼침 배치 추가(`SPREAD_SMALL`).
- 버그 수정: 관리자 저장본이 있을 때 뽑기가 재고를 줄이지 않아 같은 1장짜리 카드가 두 번 나오던 문제. 이제 한 배열에서 줄이고 저장(`draw` → `saveRegisterStock`).

**목록·가수 페이지**
- 홈 레어 레일·전체보기 카드: 아래 줄에 "특전 N종"(특전 묶음 수)만. 특전 이름 뱃지는 상세 구성에서만.
- 홈 일반 선반: 가격 아래 "포토카드 N종". 예전 "N종 랜덤" 줄은 뺌(품절·판매중지일 때만 그 자리에 표시).
- 일반도 **전체보기**(`normal-list`) 추가. 홈 일반 목록은 5개씩 보이고 "더보기"로 5개씩 더. 레어 전체보기는 6개씩 "더보기". 두 전체보기 모두 상단에 "총 N개".
- 상단 가수 프로필 → **가수 페이지**(`artistPage`): 상품마다 가로 배너 한 줄(일반 → 레어 → 스페셜). 왼쪽 등급·이름·가격·"포토카드 N종 / 특전 포토카드 N종", 오른쪽 그림(일반은 홈과 같은 선반 캐러셀, 레어는 특전 뒷면 부채꼴). 가수명은 상단에만.
- 레어 부채꼴: 양옆 카드를 작게 해서 가운데 카드가 앞에 보이게. 레어 목록 카드는 부채꼴을 20% 아래로.
- 문구: '앨범 포토카드' 표현 삭제(일반에 투어·팬미팅·콜라보 카드가 있음), '한 번에 한 장' 삭제.

**그 밖**
- 홈 섹션 제목 "레어 랜덤 / 일반 랜덤", 강약(제목 22 > 가수명 18 > 가격 15), 띠·뱃지는 어두운 반투명으로 차분하게.
- 관리자 "미노출" 상품은 홈·전체보기에서 빠짐(`shownOnHome`), 홈 순서는 `pack.sort`(`homeOrder`).
- 공지: 목록 → 상세로 열림, 노출 기간·상단 고정 반영. 기본 공지 "토마톡 포토카드 오픈 안내"(`shared/common.js` `DEFAULT_NOTICES`, 내용을 고치면 `rev`를 올리면 저장된 옛 기본 공지가 바뀐다).
- 이용약관 v1.1: 제4조에 일반/레어 구분, 남은 카드 중 무작위, 일부 카드 소진 가능, 품절, 연속 뽑기 장수.
- 교환 확인 시트(교환하기 → 한 번 더 확인), 지갑 이름 표시.
- 보유 카드·레어 목록 줄 간격 확대.

## 3. 새 관리자 1단계 (`service/admin/`)

기존 관리자(`service/register/`)는 그대로 두고 옆에 새로 만들었다. 같은 저장소 키(`REGISTER_KEY`)를 쓰므로 저장하면 같은 브라우저의 손님 앱에 바로 반영된다.

- **상품**: 일반 랜덤 / 레어 특전 탭, 홈 순서(▲▼), 가격·판매 상태·노출, 레어 "소량 재고" 기준
  - 일반: 선반 이미지 올리기·순서·빼기(`pack.shelfCovers`)
  - 레어: 대표 이미지(특전 뒷면 3장) 고르기(`pack.heroBacks`)
  - 구성 묶음: 특전 종류·판매처 → 앱 뱃지와 구성 묶음(`pack.units`, 같은 id로 재고표 유닛을 덮어씀)
  - 카드: P번호, 앞뒤 사진, 멤버, 등급, 재고, 묶음, 추가·삭제
- **인기 상품**: 상품별 조회·뽑기 클릭·판매 장수·전환율, 기간(오늘/7일/30일/전체). 손님 개인 정보 없이 합계만.
- **화면 설정**: 홈·가수 페이지 문구(레어/일반 제목·설명, 스페셜 이름, "소량 재고" 문구), 표시 켜기·끄기(특전 N종, 포토카드 N종, 가수 페이지 N종, 일반·레어 상세 카드별 품절, 홈 레어 자동 넘김), 소량 재고 기본 기준, 홈 레어 최대 개수(기본 10, 나머지는 전체보기), 자동 넘김 간격(초), 홈 일반 목록 한 번에 N개(기본 5, 더보기), 레어 전체보기 한 번에 N개(기본 6, 2열이라 짝수), 홈 섹션 순서, 가수 페이지 순서. 저장 키 `photocard-display-v1`, 기본값·읽기는 `shared/common.js` `DEFAULT_DISPLAY` / `displaySetting()`.

## 4. 데이터 변경 요약

`pack`(상품) 필드 추가: `line`("random"|"rare"), `sort`, `units[]`, `shelfCovers[]`, `heroBacks[]`, `lowStock`
`unit`(구성 묶음): `{ id, name, badge(특전 종류), eventName(판매처), eventType }` — 앱 뱃지 문구 규칙은 `rareBadgeLabels`
집계 이벤트(`photocard-stats-v1`): `{ t, type: "view"|"buy"|"sale", id: productId, n }`

localStorage 키: `photocard-register-v5`(상품·카드·재고), `photocard-stats-v1`(집계), `photocard-notices-v1`(공지), 그 밖 기존 키 그대로.

## 5. 서버 연결 지점

| 할 일 | 위치 |
|---|---|
| 관리자 읽기·쓰기 → API | `service/admin/store.js` `loadStore` / `saveStore` / `loadStats` |
| 손님 앱 상품·재고 읽기 → API | `service/app/app.js` `registerStore` / `registerPack` / `catalog` |
| 뽑기(재고 차감) → 서버에서 원자적으로 | `draw` / `saveRegisterStock` (지금은 클라이언트에서 무작위 + 차감) |
| 인기 집계 이벤트 → API | `service/shared/common.js` `trackStat` |
| 관리자 묶음 덮어쓰기 조회 | `shared/common.js` `adminUnitOf` |
| 공지 | `shared/common.js` `readNoticeStore` |

뽑기 무작위와 재고 차감은 반드시 서버로 옮겨야 한다(지금은 데모용).

## 6. 스위치(상수)

| 상수 | 값 | 뜻 |
|---|---|---|
| (화면 설정) `showRareCardSoldout` / `showNormalCardSoldout` | false / true | 상세 카드별 품절 표시. 상수 대신 관리자 화면 설정으로 옮김 |
| `RARE_LOW` | 5 | 레어 "소량 재고" 기준의 마지막 기본값(상품별 `lowStock` → 화면 설정 `lowStock` → 이 값) |
| `MULTI_MAX` | 5 | 연속 뽑기 최대 장수 |
| `MIN_DRAWABLE_KINDS` | 1 | 이 종류 수 미만이면 판매중지 |
| `SHOW_RARITY` | false | 손님에게 등급 뱃지 표시 |

## 7. 남은 결정·할 일

- 법률 검토(오픈 전 필수): 랜덤 상품 구성·확률 표시(앨범 증정 포카와의 차이 포함), 소진 카드를 목록에 남기는 방식, 레어 수량 숨김, 청약 철회 문구(실물 배송인데 "디지털 콘텐츠"로 적혀 있음), TOTT→TP 구조, 미성년자, 해외 판매. 질문지는 대화에서 정리해 전달함.
- 판매처 미확인 특전: BLACKPINK 셀카(P131·P132) = **위드뮤 예판특전으로 반영함**(뒷면 로고). SEVENTEEN 생일력 = YES24(중간), BLACKPINK 드레스 = 공용 특전(중간), CORTIS P016 = 미확인 — 반영 여부 결정 대기.
- 재고표: 파일명 칸을 실제 스캔 파일명에 맞춤(10개). P136 제니는 실물 6장 확인(스캔은 같은 디자인 5장), P016 성현·P160 슈가 멤버 확정(2026-12-01). 재고표와 파일 사이 남은 불일치 없음.
- 레어 대표 이미지 변경(변경사항 문서 4번): 쓸 이미지 결정 대기.
- 앨범 실측 사이즈(선반 크기 차이용): 재고표에 없음, 받으면 반영.
- 스페셜(SUPER_RARE) 상품 데이터와 관리자 등록.
- 새 가수·새 상품을 관리자에서 처음부터 만드는 기능, 가수 프로필·공지 관리의 새 관리자 이전.
- 관리자 2단계(입고·재고, P번호 기준), 3단계(대시보드 매출, 가맹, 계정·권한).

## 관리자 구조 변경: 행사 + 상품 묶기 (2026-12-01, 배포 전)

- 관리자는 `service/register/` 하나로 합쳤다. `service/admin/`은 `register/?menu=bundles`로 넘기는 안내 페이지만 남겼다.
- 저장 구조(`photocard-register-v5`):
  - `packs` = **행사**(가수 → 앨범 → 행사). 필드 tier(normal/rare/special), badge(특전 종류), seller(판매처), cards.
  - `products` = **판매 상품**. 필드 id, artistId, tier, displayName, price, status, home, sort, packIds[], shelfCovers[], heroBacks[], lowStock.
- 옛 저장본(가수별 상품 = pack)은 관리자를 열 때 `migrateToEvents()`가 카드 unitId로 행사에 나눠 담는다. 재고·사진 수정과 상품 가격·노출·이미지는 그대로 옮긴다. 관리자에서 저장할 때 새 구조로 기록된다.
- 앱:
  - `registerPack(id)`는 상품의 packIds로 묶인 행사의 카드를 모아서 돌려준다.
  - `saveRegisterStock`는 줄어든 재고를 원래 행사의 같은 카드(P번호)에 적는다.
  - 레어 여부는 상품의 tier로 정한다.
  - 관리자에서 새로 만든 일반 상품은 묶인 앨범 커버로 선반을 자동으로 만든다.
- 새 메뉴: 상품 묶기, 인기 상품, 앱 화면 설정(`register/insights.js`). 카드관리의 행사에는 구분, 특전 종류, 판매처 칸이 생겼다.
- DB 시드: `service/db/seed/` (artists, albums, packs, cards, products, product_packs). 재고표 스냅샷에서 `build-stock-catalog.py`가 만든다.

## 데이터 창구 `service/shared/data.js` (2026-12-01)

- 손님 앱과 관리자가 저장하고 읽는 값은 모두 `Data`를 거친다. `app.js`, `register/*.js`, `common.js`에는 localStorage가 남아 있지 않다.
- 서버를 붙일 때는 `data.js`만 바꾼다.
  - `Data.ready()`: TABLES를 서버에서 받아 cache에 채운다. 화면 스크립트는 `Data.boot([...])`가 ready 뒤에 읽어서, 화면 코드는 데이터가 다 온 다음에 돈다.
  - `Data.get` / `put` / `remove(table)`: 표 이름 단위로 읽고 쓴다. 표 목록과 DB 대응은 파일 위쪽 TABLES 주석에 있다.
  - `Data.drawCards({ productId, count, pool })`: 추첨과 재고 차감. 서버에서는 RPC 트랜잭션 하나로 바꾸고 pool은 무시한다.
  - `Data.device`: 기기에만 남기는 값(처음 안내 본 여부, 환율 캐시, 관리자 보기 역할, 1회 이전 표시). 서버로 옮기지 않는다.
