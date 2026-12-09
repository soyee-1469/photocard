# 포토카드 DB 구조: 앱·본사 관리자 (2026-12-04)

백엔드 개발자가 화면만 보고 추측하지 않도록, 앱과 본사 관리자 화면이 쓰는 데이터를 테이블·컬럼·상태값·버튼 동작까지 적은 문서다.

- **범위:** 가수·앨범·행사·카드, 판매 상품, 뽑기 확률, 구매·뽑기, 보유 카드, TP, 배송, 배너·공지·앱 화면 설정, 입고, 인기 상품 집계.
- **범위 밖:** 가맹점·발주·매장 재고·기기 매출·관리자 계정은 `plans/photocard-db-franchise-2026-12-04.md`.
- **화면 위치:** 앱 `service/app/`, 본사 관리자 `service/register/`, 둘이 같이 쓰는 저장 계층 `service/shared/data.js`.
- **이 코드의 성격:** 브라우저 저장소(localStorage)에만 저장하는 목업이다. DB는 따로 만들고, 앱은 이 코드를 가져가 앱용으로 고쳐 쓴다. 그래서 이 문서는 "화면이 이렇게 동작한다"와 "DB에는 이렇게 있어야 한다"를 나눠 적는다. 둘이 다른 곳은 1.3에 모았다.
- **로그인:** 앱은 토마톡 메신저 안에서 열리므로 로그인 화면을 따로 만들지 않았다. 사용자는 토마톡 계정으로 식별한다. 본사 관리자·가맹점 로그인은 별도다(가맹 문서 3.1).
- **DB:** Postgres 기준으로 적었다. 이전 초안 `plans/photocard-db-plan.md`와 시드 `service/db/seed/`의 테이블 이름을 그대로 따랐다.

표기: `PK` 기본키 · `FK→` 참조 · `필수` NOT NULL · 금액은 정수 TP(1 TP = 1원).

---

## 1. 먼저 읽기

### 1.1 카탈로그 구조

```text
가수(artists) ─< 앨범(albums) ─< 행사(packs) ─< 카드(cards, P번호)
판매 상품(products) ─< product_packs >─ 행사(packs)
```

- **행사(pack)** 는 앨범 안의 묶음이다. 예: `앨범 수록`, `에버라인 럭키드로우`, `사운드웨이브 예판 특전`. 카드는 반드시 한 행사에 속한다.
- **카드** 한 줄은 디자인 1종이다. 같은 디자인 여러 장은 `stock`(남은 장수)으로 센다. 실물을 한 장씩 따로 관리하지 않는다. 키는 P번호(`P003`)이고 실물 라벨과 같다.
- **판매 상품** 은 손님이 사는 단위다. **가수 1명 × 구분(일반 / 레어)** 마다 하나씩 자동으로 만들어진다.
  - 일반 상품 = 그 가수의 `tier = normal` 행사 전부.
  - 레어 상품 = 그 가수의 `tier = rare` 또는 `special` 행사 전부.
  - 관리자가 상품에 행사를 직접 넣고 빼는 화면은 없다. 행사의 `구분`을 바꾸면 들어가는 상품이 바뀐다.
- 가격·판매 상태·앱 노출은 **상품**이 갖는다. 행사에는 가격이 없다.

### 1.2 뽑기 한 번의 흐름

```text
상품 상세 → [1장 뽑기] / [N장 연속 뽑기]   N = min(5, 남은 재고 합계)
  → 결제 시트: 금액 = 상품 가격 × 장수, 지갑 TP 확인 (모자라면 TP 교환으로)
  → [결제하기]
      서버 한 트랜잭션:
        ① 판매 상태·재고·장수 확인
        ② TP 잔액 확인
        ③ 카드 고르기 (3.6 확률 규칙, 재고 0장 제외)   ─ 장수만큼 반복, 뽑을 때마다 재고 −1
        ④ 구매 기록 + 보유 카드 생성 + TP 차감 + 판매 집계
  → 개봉 연출 → 결과
```

- 뽑기는 취소·환불이 없다(앱 FAQ·약관에 명시).
- 같은 카드가 한 번에 여러 장 나올 수 있다(재고가 남아 있는 동안).
- 등급은 카드에 저장하지만 앱에서는 보여 주지 않는다(`SHOW_RARITY = false`).

### 1.3 목업과 실제 DB가 달라야 하는 곳

화면만 보면 알 수 없는 부분이다. **왼쪽은 지금 코드, 오른쪽이 DB에서 해야 하는 것**이다.

| 항목 | 지금 목업 | DB에서는 |
| --- | --- | --- |
| 사용자 | 사용자 개념이 없다. 한 브라우저 = 한 사람 | 모든 구매·보유 카드·배송·찜·주소에 `user_id`(토마톡 계정) |
| 보유 카드 | **저장하지 않는다.** 새로고침하면 사라지고 예시 6장으로 돌아간다 | `user_cards`에 한 장 = 한 행으로 저장 |
| 찜 | 저장하지 않는다 | `wishes` |
| 뽑기 | 브라우저에서 고르고 재고를 줄인다 | 서버 한 트랜잭션(7장 1번) |
| 재고 저장 | 관리자 `저장하기`가 카탈로그 전체를 덮어쓴다. 관리자 화면을 연 뒤 일어난 뽑기의 재고 차감이 지워질 수 있다 | 재고는 증감(±)으로만 바꾼다. 전체 덮어쓰기 금지 |
| 주문번호 | 구매 `PU_시각`, 배송 `SH_개수+1` | 서버에서 발급. 겹치지 않게 |
| 이미지 | 줄여서 data URL로 저장 데이터 안에 넣는다 | Storage에 파일, DB에는 경로만 |
| 날짜 | 관리자는 UTC 날짜, 앱은 현지 날짜 | `timestamptz`로 저장, 표시는 KST |
| 배송 신청 | 화면은 다 만들어져 있고 **들어가는 링크만 뺐다.** 보유 카드 상세에 `배송 신청 · 준비중` 버튼만 있다 | 테이블은 지금 만든다. 2차 오픈 |
| 배송비 | `배송비 결제` 버튼이 TP를 차감하지 않는다 | 미정(8장) |
| 입고 반영 | 확인 기록만 남기고 재고·카드·이미지는 바뀌지 않는다 | 서버에서 반영(7장 5번) |
| TP 원장 | 저장된 원장이 없다. 화면을 그릴 때 교환·구매 기록을 모아 만든다 | `tp_ledger`에 한 줄씩 |
| 지갑 | 지갑 3개·잔액·거래 내역이 모두 예시 값 | TOTT·SOL·지갑 주소는 토마톡 지갑 쪽 데이터. 포토카드 DB는 TP만 |

---

## 2. 테이블 목록과 관계

| 테이블 | 한 줄 설명 |
| --- | --- |
| `users` | 앱 사용자. 토마톡 계정과 1:1 |
| `artists` | 가수(그룹 / 개인) |
| `artist_members` | 그룹 멤버 |
| `albums` | 가수의 앨범 |
| `packs` | 행사. 앨범 안의 판매 묶음, 구분·특전 종류·판매처 |
| `cards` | 카드 디자인 1종. P번호, 등급, 남은 장수, 가중치 |
| `card_stock_moves` | 카드 재고가 바뀐 기록(입고·뽑기·조정) |
| `products` | 판매 상품(가수 × 일반/레어) |
| `product_packs` | 상품에 들어가는 행사 |
| `draw_settings` | 뽑기 확률 설정(단일 행) |
| `purchases` | 구매(결제 1건) |
| `user_cards` | 보유 카드. 뽑은 카드 한 장 = 한 행 |
| `tp_ledger` | TP 증감 기록 |
| `tp_exchanges` | TOTT → TP 교환 기록 |
| `wishes` | 찜 |
| `addresses` | 배송지 |
| `shipments` | 배송 신청 1건 (2차) |
| `shipment_items` | 배송 신청에 담긴 보유 카드 |
| `shipment_histories` | 배송 상태 변경 이력 |
| `shipping_policy` | 배송 정책(단일 행) |
| `shipping_pack_bands` | 포장 무게 구간 |
| `shipping_zones` | 나라별 배송 방법·요금 |
| `banners` | 배너 |
| `notices` | 공지 |
| `app_display_settings` | 앱 화면 설정(단일 행) |
| `rate_settings` | 시세·환율 설정(단일 행) |
| `product_events` | 상품 조회·뽑기 클릭·판매 집계 |
| `intake_batches` / `intake_rows` | 입고 반영 기록 |
| `inquiries` | 1:1 문의 (화면만 있고 진입 없음, 미정) |

```text
artists ─< artist_members
artists ─< albums ─< packs ─< cards ─< card_stock_moves
artists ─< products ─< product_packs >─ packs
users ─< purchases ─< user_cards >─ cards
users ─< tp_ledger / tp_exchanges / wishes / addresses
users ─< shipments ─< shipment_items >─ user_cards
shipments ─< shipment_histories
intake_batches ─< intake_rows >─ cards
banners / notices / *_settings / shipping_* (독립)
```

---

## 3. 테이블 상세: 카탈로그

### 3.1 `artists`

| 컬럼 | 타입 | 필수 | 설명 · 예시 |
| --- | --- | --- | --- |
| `id` | text PK | 필수 | `cortis`, `bts`. 새로 만들면 uuid |
| `kind` | text | 필수 | `group` 그룹 · `solo` 개인 |
| `name_ko`, `name_en` | text | 하나 이상 | `코르티스`, `CORTIS`. 앱은 한국어 화면에서 ko, 아니면 en을 쓴다 |
| `aliases` | text | | 검색 별칭. 쉼표로 구분 |
| `profile_image_path` | text | | 프로필 사진. 없으면 첫 행사 커버를 쓴다 |
| `group_id` | FK→artists | | 개인의 소속 그룹. 지금은 화면에 없고 검색에만 쓴다 |
| `sort` | int | | 지금은 등록 순서 |
| `deleted_at` | timestamptz | | |

- `미분류`는 id `holding`인 한 행으로 둔다.
- 삭제 조건: 이 가수의 행사가 하나도 없고(지운 것 포함) 이름 있는 앨범도 없을 때만.

### 3.2 `artist_members`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `artist_id` | FK→artists | 필수 | |
| `name` | text | 필수 | 그룹은 멤버 이름. 개인은 본인 1행(가수 이름과 같이 바뀜) |
| `sort` | int | | |

- 카드의 멤버는 이 목록에서만 고른다. 그룹에는 `단체`(그룹 전체 컷)와 `미확인`(빈 값) 선택지가 더 있다.
- 멤버 이름을 바꾸면 그 멤버의 카드가 모두 따라 바뀐다. 목업은 이름 문자열로 연결하지만 DB는 `cards.member_id`로 연결하면 따로 처리할 것이 없다.
- 삭제 조건: 그 멤버를 쓰는 카드가 없을 때만.

### 3.3 `albums`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | text PK | 필수 | `cortis-greengreen` |
| `artist_id` | FK→artists | 필수 | |
| `name_ko`, `name_en` | text | 하나 이상 | |
| `cover_path` | text | | 앨범 자켓. 이 앨범의 모든 행사가 같은 커버를 쓴다 |
| `sort` | int | | |

- 목업은 앨범 `name` 문자열로 행사와 잇는다. DB는 `packs.album_id`.
- 삭제 조건: 이 앨범의 행사가 없을 때만.

### 3.4 `packs` (행사)

| 컬럼 | 타입 | 필수 | 설명 · 값 |
| --- | --- | --- | --- |
| `id` | text PK | 필수 | `cortis-greengreen-everline-ld` |
| `artist_id` | FK→artists | 필수 | |
| `album_id` | FK→albums | 필수 | |
| `event_name_ko`, `event_name_en` | text | 아래 | 행사명. `event_type = album`일 때만 비울 수 있다(화면에 `행사 없음`) |
| `event_type` | text | 필수 | `album` 앨범 수록 · `pob` 사전예약 특전 · `fansign` 팬사인/영상통화 · `japan` 일본반 특전 · `unknown` 기타. 관리자에서 새로 만들면 `pob`로 들어가고 고치는 화면이 없다 |
| `tier` | text | 필수 | **구분.** `normal` 일반 · `rare` 레어(특전) · `special` 스페셜. 어느 상품에 들어갈지를 정한다 |
| `perk_type` | text | | **특전 종류.** 없음(앨범 수록) · `럭키드로우` · `예판특전` · `특전` · `MD 특전` · `공용 특전` · `팬사인` · `팬미팅` · `콜라보` · `기타` |
| `seller` | text | | **판매처.** `에버라인`, `YES24` |
| `sort` | int | | |
| `created_at`, `updated_at`, `deleted_at` | | | |

- 앱에 보이는 배지 문구는 저장하지 않고 만든다: 특전 종류가 `특전`이면 `판매처 특전`, 그 밖에는 `판매처 특전종류`. 판매처가 없으면 특전 종류만.
- 같은 가수 + 앨범 안에서 행사명은 겹치면 안 된다.
- 목업의 행사에는 `price`, `status`, `home`, `guides`, `facts`, `perks`, `sheetNotes`, `displayName`, `summary`도 저장돼 있다. 예전 구조의 흔적이고 지금 화면에서 고칠 수 없다. **옮기지 않는다.**

### 3.5 `cards`

| 컬럼 | 타입 | 필수 | 설명 · 값 |
| --- | --- | --- | --- |
| `code` | text PK | 필수 | **P번호.** `P003`. 실물 라벨과 같다. 서버가 발급(7장 4번) |
| `pack_id` | FK→packs | 필수 | 속한 행사. 관리자에서 다른 행사로 옮길 수 있다 |
| `no` | text | | 행사 안 카드 번호. `01` |
| `member_id` | FK→artist_members | | 비어 있으면 `미확인` |
| `is_group_shot` | boolean | | 멤버 `단체`(그룹만) |
| `rarity` | text | 필수 | `NORMAL` 일반 · `RARE` 레어 · `SUPER_RARE` 스페셜. 옛 저장값 `SPECIAL`은 `RARE`로 옮긴다 |
| `version` | text | | `unset` 미정 · `standard` 일반 · `compact` 컴팩트 · `weverse` 위버스 · `japan` 일본반 · `pob` 특전 |
| `front_image_path`, `back_image_path` | text | | 앞면 / 뒷면 |
| `stock` | int | | **지금 남은 장수.** 받은 수량이 아니다. null = 미입력. 0 = 뽑기에서 빠짐 |
| `weight` | numeric | 필수, 기본 1 | **카드 가중치.** 이 카드만 따로 조정. 2면 두 배로 잘 나온다. 1~1000. 0 이하·빈 값은 1로 본다 |
| `received_at` | date | | 입고일(재고표) |
| `market_price`, `market_source`, `market_checked_at`, `confidence`, `memo` | | | 시세·확신도·메모. 운영 참고용. **앱에 내보내지 않는다** |
| `created_at`, `updated_at`, `deleted_at` | | | |

- `stock`이 null인 카드만 있는 상품은 재고 제한 없이 뽑힌다(목업 동작). 운영에서는 모든 카드에 재고를 넣는 것을 전제로 한다.
- 목업 관리자에서 새로 등록한 카드는 P번호가 아니라 `가수-앨범-0001` 모양의 코드를 받는다. DB에서는 입고와 같은 P번호 발급으로 통일한다.
- 카드 삭제는 숨김(`deleted_at`)으로 한다. 이미 뽑힌 카드를 지우면 보유 카드가 깨진다(목업에는 이 확인이 없다).

### 3.6 `draw_settings` (뽑기 확률, 단일 행)

관리자 `뽑기 확률` 메뉴에서 고친다. 모든 상품에 같이 적용된다.

| 컬럼 | 타입 | 기본 | 설명 |
| --- | --- | --- | --- |
| `rarity_weight_normal` | numeric | 1 | 일반 등급 가중치. 0 이상 |
| `rarity_weight_rare` | numeric | 1 | 레어 등급 가중치 |
| `rarity_weight_super_rare` | numeric | 1 | 스페셜 등급 가중치 |
| `by_stock` | boolean | false | 남은 장수 반영. false = 종류별 같은 확률, true = 남은 장수가 많을수록 잘 나옴 |
| `updated_at`, `updated_by` | | | |

**확률 계산식** (`service/shared/data.js`의 `drawChances`, 앱 뽑기와 관리자 미리보기가 같이 쓴다):

```text
대상      = 상품에 묶인 행사의 카드 중 재고 1장 이상인 것
카드의 몫 = cards.weight × 그 카드 등급의 가중치 × (by_stock이면 남은 장수, 아니면 1)
확률      = 카드의 몫 ÷ 대상 카드의 몫 합계
```

- 가중치는 모두 1000까지만 받는다(등급 가중치 0~1000, 카드 가중치 1~1000). 상한이 없으면 몫의 합계가 숫자 범위를 넘어 확률이 0인 카드가 뽑힌다. DB에도 CHECK 제약을 건다.
- 확률이 0인 카드는 어떤 경우에도 고르지 않는다(소수 오차로 끝까지 못 골랐을 때도 확률이 있는 마지막 카드를 고른다).
- 등급 가중치가 0이면 그 등급은 나오지 않는다. 대상 카드의 몫이 전부 0이면 같은 확률로 돌아간다.
- 여러 장을 뽑을 때는 한 장 뽑을 때마다 재고를 줄이고 다시 계산한다.
- 예: 일반 1종(9장), 레어 1종(1장)
  - 기본값 → 50% / 50%
  - `by_stock` 켬 → 90% / 10%
  - 레어 가중치 3 → 25% / 75%

### 3.7 `card_stock_moves`

목업에는 없다. 재고가 왜 바뀌었는지 추적하려면 필요하다.

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `card_code` | FK→cards | 필수 | |
| `delta` | int | 필수 | + 입고 / − 뽑기 |
| `stock_after` | int | 필수 | |
| `reason` | text | 필수 | `intake` 입고 · `draw` 뽑기 · `admin_edit` 관리자 수정 |
| `ref` | text | | 입고 묶음 id, 구매 id |
| `created_by`, `created_at` | | 필수 | |

### 3.8 `products`

| 컬럼 | 타입 | 필수 | 설명 · 값 |
| --- | --- | --- | --- |
| `id` | text PK | 필수 | `cortis-random`(일반), `cortis-rare`(레어) |
| `artist_id` | FK→artists | 필수 | unique (artist_id, 구분 묶음) |
| `tier` | text | 필수 | `normal` · `rare`. 화면 이름은 `{가수} 일반 랜덤` / `{가수} 레어 랜덤`으로 만든다(저장하지 않음) |
| `price_tp` | int | 필수 | 1장 가격. 0 이상, 화면 입력은 100 단위 |
| `status` | text | 필수 | `on` 판매중 · `out` 품절 · `stop` 판매중지 · `draft` 등록중. 4장 |
| `home` | boolean | 필수 | 앱에 노출. false면 앱에 안 나온다 |
| `sort` | int | 필수 | 일반끼리, 레어끼리 따로 정렬 |
| `low_stock_qty` | int | | 레어만. `소량 재고` 표시 기준. null이면 앱 화면 설정의 기본값 |
| `shelf_cover_paths` | text[] | | 일반만. 선반 이미지 최대 5장(투명 PNG/WebP). 비면 자동(행사 커버) |
| `hero_back_paths` | text[] | | 레어만. 대표 이미지로 쓸 카드 뒷면 최대 3장. 비면 자동(행사마다 1장) |
| `created_at`, `updated_at`, `deleted_at` | | | |

- 새 가수의 상품은 `draft`, 미노출, 가격 0으로 자동 생성된다.
- 지금 화면에는 **판매 전 검사가 없다.** 가격 0이나 카드 없는 상품도 판매중으로 바꿀 수 있다. 서버에서 막을지는 8장.
- 상품 상세의 안내 문구(`guides`, `facts`, `perks`, `sheetNotes`, `summary`)는 앱 코드의 기본값을 쓴다. 관리자에서 고치는 화면이 없어서 테이블에 넣지 않았다.

### 3.9 `product_packs`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `product_id` | FK→products | 필수 | PK = (product_id, pack_id) |
| `pack_id` | FK→packs | 필수 | |

행사를 만들거나 구분을 바꾸거나 지울 때 서버가 맞춰 준다(1.1의 규칙). 관리자가 직접 고치지 않는다.

---

## 4. 테이블 상세: 사용자·구매·배송·콘텐츠

### 4.1 `users`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `tomatok_user_id` | text, unique | 필수 | 토마톡 계정 식별값. 앱이 토마톡에서 받아 온다 |
| `push_agreed`, `marketing_agreed` | boolean | | 처음 실행 때 동의. 환경설정에서 바꿈 |
| `agreed_at` | timestamptz | | |
| `guide_rewarded_at` | timestamptz | | 이용 가이드 보상(+1000 TP)을 준 시각. 한 번만 |
| `created_at`, `last_seen_at` | | | |

### 4.2 `purchases`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `order_no` | text, unique | 필수 | 화면 표시용. 서버 발급 |
| `user_id` | FK→users | 필수 | |
| `product_id` | FK→products | 필수 | |
| `product_name` | text | 필수 | 스냅샷. `코르티스 일반 랜덤` |
| `count` | int | 필수 | 뽑은 장수. 1~5 |
| `unit_price_tp` | int | 필수 | 스냅샷 |
| `total_tp` | int | 필수 | `unit_price_tp × count` |
| `wallet_id` | text | 필수 | 결제한 지갑 |
| `status` | text | 필수 | `paid`만 있다. 취소·환불 없음 |
| `purchased_at` | timestamptz | 필수 | |

### 4.3 `user_cards` (보유 카드)

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | text PK | 필수 | **보유 번호.** 화면에 `UC_12`처럼 보이고 워터마크에도 찍힌다. 서버 발급 |
| `user_id` | FK→users | 필수 | |
| `card_code` | FK→cards | 필수 | 어떤 디자인인지 |
| `purchase_id` | FK→purchases | 필수 | 어느 구매에서 나왔는지 |
| `draw_seq` | int | 필수 | 그 구매 안에서 몇 번째로 나왔는지 |
| `status` | text | 필수 | 4장. `stored` 보관 중이 기본 |
| `acquired_at` | timestamptz | 필수 | |

- 같은 디자인을 두 번 뽑으면 행이 두 개다. 화면은 같은 디자인을 묶어 `보유 수량 2장`으로 보여 준다.
- 구매 내역 화면의 카드 목록, 추첨 기록은 이 표에서 `purchase_id`로 읽는다. 따로 `draws` 테이블을 두지 않는다.
- 목업의 구매 기록에는 카드의 가수·앨범·번호·멤버·앞면이 복사돼 있다. DB에서는 `card_code`로 읽되, 카드가 숨김 처리돼도 보유 카드는 계속 보여야 한다.

### 4.4 `tp_ledger`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `user_id` | FK→users | 필수 | |
| `wallet_id` | text | 필수 | TP는 지갑마다 따로 있다 |
| `delta` | int | 필수 | + 들어옴 / − 나감 |
| `balance_after` | int | 필수 | |
| `reason` | text | 필수 | `exchange` TP 교환 · `purchase` 포토카드 구매 · `guide_reward` 가이드 보상 · `admin` 관리자 조정 |
| `ref_id` | text | | 교환 id, 구매 id |
| `created_at` | timestamptz | 필수 | |

잔액은 숫자를 직접 고치지 않고 이 표의 합으로 본다. 기록은 지우지 않는다.

### 4.5 `tp_exchanges`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `user_id`, `wallet_id` | | 필수 | |
| `tott` | numeric | 필수 | 낸 TOTT. 최소 50 |
| `tp` | int | 필수 | 받은 TP = `round(tott × tott_krw)` |
| `tott_krw` | numeric | 필수 | 적용한 시세 스냅샷 |
| `created_at` | timestamptz | 필수 | |

- 한 방향이다. TP를 TOTT로 되돌리거나 다른 지갑으로 옮길 수 없다(앱 문구에 명시).
- TOTT 잔액 차감은 토마톡 지갑 쪽에서 일어난다. 연동 방식은 8장.
- 앱의 `채우기`(SOL → TOTT), `받기`, `보내기`, NFT는 토마톡 지갑 기능이다. 포토카드 DB에 넣지 않는다.

### 4.6 `wishes`, `addresses`

| `wishes` | 타입 | 설명 |
| --- | --- | --- |
| `user_id`, `product_id` | PK | 찜한 상품 |
| `created_at` | timestamptz | |

| `addresses` | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `user_id` | FK→users | 필수 | |
| `region` | text | 필수 | `domestic` 국내 · `abroad` 해외 |
| `is_default` | boolean | 필수 | 국내·해외 각각 기본 배송지 1개 |
| `receiver`, `phone` | text | 필수 | |
| `email` | text | 해외 필수 | |
| `country` | text | 해외 필수 | 배송 정책에 있는 나라 중에서 고른다 |
| `postcode` | text | 필수 | 국내는 주소 검색으로 채운다 |
| `address` | text | 필수 | |
| `address_detail` | text | 국내 필수 | |
| `city` | text | 해외 필수 | |
| `province` | text | | |

### 4.7 `shipments`, `shipment_items`, `shipment_histories` (2차)

앱의 배송 신청 화면은 완성돼 있고 진입 링크만 빠져 있다. 본사 관리자의 `주문관리 > 배송 주문`은 지금도 동작한다.

| `shipments` | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `order_no` | text, unique | 필수 | 서버 발급 |
| `user_id` | FK→users | 필수 | |
| `status` | text | 필수 | 4장 |
| `country` | text | 필수 | `대한민국`이면 국내 |
| `receiver`, `phone`, `email`, `postcode`, `address`, `address_detail`, `city`, `province` | text | | **배송지 스냅샷.** 목업은 주소를 한 줄로 합쳐 저장해서 관리자의 상세주소 칸이 늘 비어 있다. DB에서는 나눠 저장한다 |
| `method` | text | | 배송 방법 스냅샷(정책의 나라별 방법) |
| `fee_text` | text | | 화면에 보여 준 배송비 문구. `3,500원`, `미정` |
| `fee_amount` | int | | 숫자로 계산된 경우 |
| `carrier` | text | | 국내: CJ대한통운 · 우체국 · 기타 / 해외: DHL · FedEx · UPS · EMS · 기타 |
| `carrier_name` | text | | `기타`일 때 직접 적은 이름 |
| `tracking` | text | | 송장번호 |
| `is_held` | boolean | 필수 | **배송 보류.** 준비·발송·송장 업로드가 막힌다 |
| `exception` | text | | `delay` 배송지연 · `return` 반송. 둘 중 하나만 |
| `memo` | text | | 관리자 메모. 고객에게 안 보인다 |
| `requested_at`, `shipped_at`, `delivered_at` | timestamptz | | 목업에는 완료 시각이 없다. 추가한다 |

| `shipment_items` | 타입 | 설명 |
| --- | --- | --- |
| `shipment_id`, `user_card_id` | PK | 담긴 보유 카드. 한 보유 카드는 한 배송에만 |

| `shipment_histories` | 타입 | 설명 |
| --- | --- | --- |
| `shipment_id`, `status`, `changed_by`, `created_at` | | 상태·보류·예외 변경 이력. 목업에는 없다 |

### 4.8 `shipping_policy`, `shipping_pack_bands`, `shipping_zones`

| `shipping_policy` (단일 행) | 타입 | 설명 |
| --- | --- | --- |
| `max_cards` | int | 한 번에 보낼 수 있는 최대 장수. 기본 50 |
| `card_weight_g` | numeric | 카드 1장 무게 |
| `keep_days` | int | 보관 기간. **관리자에서 입력만 받고 앱 어디에도 쓰지 않는다** |

| `shipping_pack_bands` | 타입 | 설명 |
| --- | --- | --- |
| `label`, `from_cards`, `to_cards` | | 고정 3구간: 1~10장, 11~30장, 31~50장 |
| `weight_g` | numeric | 그 구간의 포장 무게. 이것만 고칠 수 있다 |

| `shipping_zones` | 타입 | 설명 |
| --- | --- | --- |
| `country` | text | 나라 이름. 국내 요금을 쓰려면 `대한민국` 행이 있어야 한다 |
| `zone_label` | text | A, B … |
| `method` | text | 배송 방법 |
| `supports_tracking` | boolean | 추적 가능 |
| `fee_w100`, `fee_w250`, `fee_w500` | text | 100g / 250g / 500g 이하 요금. 숫자 또는 문구 |
| `eta_days` | text | 예상 배송일 |

**배송비 계산** (앱): 무게 = 장수 × `card_weight_g` + 그 장수 구간의 `weight_g`. 무게가 100 / 250 / 500g 이하인 첫 칸의 요금을 쓴다. 500g을 넘거나 값이 없으면 `미정`.

### 4.9 `banners`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `place` | text | 필수 | `top` 상단(2.05:1) · `mid` 중간(1024:191). 추가할 때 정하고 바꿀 수 없다 |
| `image_path` | text | | |
| `line1`, `line2` | text | | 큰 문구 / 작은 문구. 비면 상품 이름 |
| `product_id` | FK→products | | 누르면 열리는 상품 |
| `link_type` | text | | `product` · `artist` · `all` · `album` · `notice` · `url` · `none` |
| `is_on` | boolean | 필수 | 노출 |
| `starts_on`, `ends_on` | date | | 노출 기간 |
| `sort` | int | 필수 | `place` 안에서 정렬 |

**(2026-12-07 결정) 배너는 한 종류다.** 앱 홈의 이용 방법 안내 아래 가로 띠 배너만 쓰고, 상단 배너는 만들지 않는다(관리자에서도 뺐다). 지금 앱은 이 배너만 보여 주고, `is_on`과 이미지만 본다. `link_type`, 노출 기간, 상단 배너는 관리자에서 입력만 받고 앱이 쓰지 않는다. 또 관리자의 `누르면 열리는 상품`은 행사 목록에서 고르는데 앱은 상품 id로 찾아서 어긋난다. DB에서는 상품으로 통일한다.

### 4.10 `notices`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `scope` | text | 필수 | `포토카드` · `TomaTok` |
| `category` | text | 필수 | `전체` · `TomaTok` · `포토카드` · `배송` · `입고` · `점검` · `결제` · `기타` |
| `title` | text | 필수 | |
| `body`, `body_en` | text | | 본문 / 영문 본문 |
| `pack_id` | FK→packs | | 관련 행사(선택) |
| `starts_on`, `ends_on` | date | | 비면 기한 없음 |
| `is_pinned` | boolean | 필수 | 상단 고정 |
| `is_popup` | boolean | 필수 | 팝업. 앱이 아직 쓰지 않는다 |
| `created_at`, `deleted_at` | | | |

앱은 오늘이 기간 안인 공지만, 고정 먼저 → 시작일 최신 순으로 보여 준다. 읽음 표시는 없다. 기획 명세는 **고정 최대 3개**인데 화면에는 제한이 없다(8장).

### 4.11 `app_display_settings` (단일 행)

관리자 `앱 화면 설정`. 저장하면 앱 홈·가수 화면에 바로 반영된다.

| 컬럼 | 기본 | 설명 |
| --- | --- | --- |
| `rare_title`, `rare_sub` | `레어 랜덤`, `특전 카드만 나와요` | 레어 구역 제목·설명 |
| `normal_title`, `normal_sub` | `일반 랜덤`, `아티스트별 포토카드 중 랜덤으로 한 장씩 나와요` | 일반 구역 제목·설명 |
| `super_title` | `스페셜 랜덤` | |
| `low_stock_label`, `low_stock_qty` | `소량 재고`, 5 | 레어 상품의 남은 장수가 이 값 이하면 표시 |
| `show_rare_kinds`, `show_normal_kinds`, `show_artist_kinds` | true | 종 수 표시 |
| `show_normal_card_soldout`, `show_rare_card_soldout` | true, false | 상세에서 품절 카드 표시 |
| `rare_home_max` | 10 | 홈 레어 최대 개수(1~30) |
| `normal_page_size` | 5 | 홈 일반 한 번에 보이는 수(1~20) |
| `rare_page_size` | 6 | 레어 전체보기 한 번에 보이는 수(짝수, 2~30) |
| `rare_auto_slide`, `rare_slide_seconds` | true, 3 | 레어 자동 넘김(2~15초) |
| `home_order` | `rare-first` | 홈 순서. `rare-first` · `normal-first` |
| `artist_order` | `normal-first` | 가수 화면 순서 |

숫자 범위는 지금 입력 칸에만 걸려 있다. 서버에서도 확인한다.

### 4.12 `rate_settings` (단일 행)

| 컬럼 | 기본 | 설명 |
| --- | --- | --- |
| `api_url` | | 시세를 받아 오는 주소. `{tottKrw, usdKrw, at}`을 돌려줘야 한다 |
| `tott_krw` | 1 | 받아 오지 못할 때 쓰는 기본값. 1 TOTT = 몇 원(= 몇 TP) |
| `usd_krw` | 1400 | 〃 |

앱은 5분마다, 그리고 화면으로 돌아올 때 다시 받아 온다.

### 4.13 `product_events` (인기 상품 집계)

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | bigserial PK | |
| `product_id` | FK→products | |
| `type` | text | `view` 상세 열림 · `buy` 뽑기 버튼 누름 · `sale` 결제 완료 |
| `n` | int | `view` 1, `buy` 누른 장수, `sale` 실제 뽑힌 장수 |
| `created_at` | timestamptz | |

상품 단위 합계만 본다. 고객별 추적은 하지 않는다(`user_id`를 넣지 않는다). 목업은 최근 20000건만 남긴다.

### 4.14 `intake_batches`, `intake_rows` (입고)

| `intake_batches` | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | |
| `folder_name` | text, unique | 올린 폴더 이름. **같은 폴더는 한 번만 반영** |
| `added_qty` | int | 재고 추가 합계 |
| `new_cards` | int | 신규 카드 수 |
| `applied_by`, `applied_at` | | |

| `intake_rows` | 타입 | 설명 |
| --- | --- | --- |
| `batch_id` | FK | |
| `card_code` | FK→cards | 반영된 P번호 |
| `kind` | text | `add` 재고 추가 · `new` 신규 카드 |
| `qty` | int | 이번 입고 수량 |
| `title` | text | 입고표의 제품명 |

### 4.15 `inquiries` (미정)

앱에 1:1 문의 화면 코드는 있지만 들어가는 길이 없고, 관리자에는 답변 화면이 없다. 기획 명세에는 "토마톡으로 문의할지 고민 중"이다. 만든다면: `id, user_id, category(주문·결제 / 뽑기·개봉 / 지갑·TP / 배송 / 기타), title(60자), body(1000자), created_at, answer, answered_at`.

---

## 5. 상태값

### 상품 `products.status`

| 값 | 화면 | 앱에서 |
| --- | --- | --- |
| `on` | 판매중 | 뽑기 가능 |
| `out` | 품절 | 품절 표시 |
| `stop` | 판매중지 | 판매중지 표시 |
| `draft` | 등록중 | 등록중 표시 |

- 관리자는 언제든 어느 값으로나 바꿀 수 있다(전환 제한 없음).
- 앱은 저장값과 별개로, `on`인데 뽑을 수 있는 카드가 없으면 **품절로 보여 준다**(재고가 다시 생기면 자동으로 풀림).
- 앱 코드에는 `soon` 입고예정도 있지만 관리자에서 고를 수 없다.

### 보유 카드 `user_cards.status`와 배송 `shipments.status`

| 값 | 보유 카드 표시 | 배송 표시(앱) | 관리자 표시 |
| --- | --- | --- | --- |
| `stored` | 보관 중 | — | — |
| `shipping_cart` | 배송바구니 | — | — |
| `shipping_requested` | 배송 요청 완료 | 배송 요청 | 신규 요청 |
| `preparing` | 출고 준비 | 준비중 | 배송 준비 |
| `shipped` | 배송 중 | 배송 중 | 배송중 |
| `delivered` | 수령 | 수령 완료 | 배송완료 |

배송에 담긴 보유 카드는 배송 상태를 따라간다. `stored`인 카드만 배송바구니에 담을 수 있다.

**배송 상태 이동** (이 밖의 이동은 막는다. 되돌리기·취소는 없다):

| 이동 | 조건 | 같이 바뀌는 것 |
| --- | --- | --- |
| 신규 요청 → 배송 준비 | 보류 아님 | — |
| 배송 준비 → 배송중 | 보류 아님 + 택배사 + 송장번호(`기타`면 택배사 이름도) | `carrier`, `tracking`, `shipped_at` |
| 신규 요청·배송 준비 → 배송중 | 송장 업로드로만. 배송 준비를 건너뛸 수 있다 | 〃 |
| 배송중 → 배송완료 | 보류 중이어도 가능 | `delivered_at` |

- `is_held`(배송 보류)는 어느 단계에서나 켜고 끌 수 있다.
- `exception`(지연·반송)은 배송중 단계에서만 켤 수 있고, 끄는 것은 언제나 가능하다.
- 관리자의 `문제 주문` 보기 = 보류 또는 지연 또는 반송.

### 그 밖

| 대상 | 값 |
| --- | --- |
| `purchases.status` | `paid`뿐 |
| `packs.tier` | `normal` 일반 · `rare` 레어(특전) · `special` 스페셜 |
| `cards.rarity` | `NORMAL` · `RARE` · `SUPER_RARE` |
| 카드 재고 | null 미입력 · 0 뽑기 제외 |

---

## 6. 화면 ↔ DB 연결 (본사 관리자)

저장 방식(2026-12-04 통일): 항목을 고치는 화면(가수·카드관리·판매 상품·배너·주문·공지·배송정책)은 **고치면 바로 저장**된다. 앱 전체에 바로 영향을 주는 **앱 화면 설정**과 **뽑기 확률** 두 메뉴만 `저장하기`를 눌러야 저장된다. 서버에서는 항목 단위로 저장하면 된다.

메뉴 배치: 대시보드 · 주문관리 · 발주 관리 · 입고는 늘 보이고, 나머지는 `상품` `가맹` `앱 꾸미기` `설정` 묶음을 눌러 펼친다.

### 대시보드

2026-12-09에 ① 지금 할 일 ② 어제·오늘 매출 ③ 본사 재고 경고 ④ 최근 7일 잘 팔린 것 ⑤ 월별 매출(접힘) 순서로 바꿨다. 매장 품절·재고 부족과 현황(배송중 건수·품절로 둔 상품 수)은 뺐다. 매출 달력 메뉴가 따로 생겼다. API 기준은 `plans/photocard-api-list-2026-12-09.md` 3.1. 아래는 예전 설명이다. 읽기만. **지금 할 일**(건수가 있는 줄만 보이고, 누르면 그 목록으로 간다): 새 배송 요청 / 배송 준비 중 / 문제 주문(`shipments`), 가맹 발주 신청·입금 확인 대기·포카아이 주문 대기·출고 대기·입고 수량 차이·실사 확인 대기·어제 매출 미입력·매장 품절·재고 부족(가맹 문서), 재고 0장 카드(`cards.stock = 0`). **현황**: 배송중 건수, 품절로 둔 상품 수(`products.status = out`), 이번 달 가맹 발주·기기 매출. 기획 명세의 매출 통계(일·월 결제 금액·건수), 등록 아이돌 수, 등록 카드 수는 아직 화면에 없다.

### 입고

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| `입고표 양식 받기` | 엑셀 양식. 열: 제품번호, 수령일, 구분, 그룹, 앨범/버전, 행사코드, 행사명, 행사 종류, 멤버, 제품명, 등급, 이번 입고 수량, 앞면 파일, 뒷면 파일, 확신도, 시세(원), 시세 출처, 시세 확인일, 메모 |
| 폴더 올리기 | 폴더 안의 입고표(xlsx/csv)와 사진을 읽어 줄마다 검사(7장 5번). 화면에 `추가 / 신규 / 문제`로 보여 준다. 아직 쓰기 없음 |
| `정상 N줄 반영` | 쓰기: 추가 = `cards.stock += 수량` / 신규 = 새 P번호로 `cards` 추가 + 사진 업로드 / `card_stock_moves`(`intake`) / `intake_batches` + `intake_rows`. **지금 목업은 기록만 남기고 재고는 바꾸지 않는다** |
| 올린 기록 | 읽기: `intake_batches` |

### 가수

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 목록·검색 | 읽기: `artists`(이름·별칭·멤버·앨범명으로 검색) |
| 추가 / 삭제 | 쓰기: `artists`. 삭제 조건은 3.1 |
| 사진, 활동(그룹/개인), 이름 KO·EN, 검색 별칭 | 쓰기: `artists` |
| 멤버 추가·이름 수정·빼기 | 쓰기: `artist_members`. 빼기 조건은 3.2 |
| 앨범 추가·자켓·이름 KO·EN·빼기 | 쓰기: `albums`. 빼기 조건은 3.3 |

### 카드관리

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 홈: 가수별 행사 타일(앨범 수, 행사 수, 카드 종 수, 행사별 남은 장수, 들어간 상품) | 읽기: `packs`, `cards`, `product_packs` |
| 새 행사 등록(가수·앨범 선택, 행사명 KO·EN) | 쓰기: `packs`. 같은 이름이 있으면 그 행사를 연다. 서버가 `product_packs`에 넣는다 |
| 행사명, 들어갈 상품(`tier`), 특전 종류, 판매처 | 쓰기: `packs`. 들어갈 상품을 바꾸면 `product_packs`가 바뀐다 |
| 카드 표: 멤버, 등급, 현재 재고 | 쓰기: `cards`. 재고는 0 이상 정수로 맞춘다. `card_stock_moves`(`admin_edit`) |
| `+ 카드 등록` | 쓰기: `cards` 새 행(등급 일반, 재고 미입력, 가중치 1) |
| 카드 수정: 연결 행사, 관리번호, 카드 번호, 멤버, 버전, 등급, 재고, 가중치, 앞면·뒷면 사진 | 쓰기: `cards` |
| 카드 `빼기` | 쓰기: `cards.deleted_at`. 목업은 확인 없이 지운다 |

### 판매 상품

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 목록(일반 / 레어): 순서, 가수, 구분, 가격, 판매, 노출, 행사 수, 재고 합계 | 읽기: `products`, `product_packs`, `cards.stock` 합계 |
| 줄 왼쪽 ⠿ 끌어서 옮기기(2026-12-09, ▲▼ 대신) | 쓰기: `products.sort`(같은 묶음 안의 순서를 새로 매김). 검색 중에는 막는다 |
| 판매 상태, 앱 노출, 가격, 소량 재고 기준(레어) | 쓰기: `products` |
| 구성(들어간 행사) | 읽기만. 고치려면 카드관리에서 |
| 선반 이미지(일반, 최대 5장, 순서 바꾸기, 자동으로 되돌리기) | 쓰기: `products.shelf_cover_paths` |
| 대표 이미지(레어, 뒷면 최대 3장 고르기, 자동으로 되돌리기) | 쓰기: `products.hero_back_paths` |

### 뽑기 확률

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 등급별 가중치 3칸, 남은 장수 반영 | 쓰기: `draw_settings`(`저장하기`를 눌러야 저장) |
| `기본값으로` | 화면 값만 1 / 1 / 1, 끔으로 되돌린다. 저장은 따로 |
| 확률 미리보기(상품 선택 → 카드별 확률, 등급별 합계) | 읽기: 그 상품의 카드. 3.6 계산식으로 화면에서 계산 |

### 인기 상품

읽기: `product_events`를 기간(최근 24시간 / 7일 / 30일 / 전체)으로 묶어 상품별 조회 수, 뽑기 클릭 수, 판매 장수, 전환율(판매 건수 ÷ 조회 수). `예시 숫자 채우기`와 `집계 지우기`는 목업 확인용(`?dev=1`)이라 실제 서비스에는 넣지 않는다.

### 앱 화면 설정

쓰기: `app_display_settings` 전체(`저장하기`). 미리보기의 상품 이름·가격·종 수는 고정된 예시 값이다.

### 주문관리 > 배송 주문

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 검색(주문번호·받는 사람·연락처·이메일·송장·나라), 국내/해외, 국가, 요청일 기간, 단계 탭, 문제 주문 | 읽기: `shipments` |
| 목록: 주문번호, 받는 사람, 카드 수, 요청일, 배송비, 송장, 상태 | 읽기: `shipments` + `shipment_items` 개수 |
| 상세: 배송지, 보낼 카드(보유 번호, P번호, 가수, 앨범, 멤버, 수량), 발송 정보 | 읽기: `shipment_items` → `user_cards` → `cards` |
| `배송 준비 시작`(한 건 / 선택) | 쓰기: `status = preparing`. 보류·다른 단계는 건너뜀 |
| `발송처리`(한 건 / 선택) | 쓰기: `carrier`, `carrier_name`, `tracking`, `shipped_at`, `status = shipped`. 선택 처리에서는 대상 전부에 송장이 있어야 적용 |
| `배송완료` | 쓰기: `status = delivered`, `delivered_at` |
| `배송 보류` / 해제, `배송지연` / `반송` / 해제, 관리자 메모 | 쓰기: `is_held`, `exception`, `memo` |
| `목록 엑셀` / `선택 엑셀` | 시트 2개. 주문목록: 주문번호, 날짜, 회원ID, 받는사람, 전화번호, 이메일, 국가, 우편번호, 주소, 상세주소, 카드수, 배송비, 상태, 택배사, 송장번호 / 카드상세: 주문번호, 보유 번호, 아티스트, 앨범, 행사, 카드번호(P), 멤버, 수량, 획득일 |
| `송장 양식` | CSV: 주문번호, 택배사, 송장번호. 대상은 선택한(없으면 보이는) 신규·준비 단계의 보류 아닌 주문 |
| `송장 업로드` | CSV를 읽어 줄마다 검사(7장 6번) → 확인 화면 → 적용. 지금 목록에 안 보이는 주문은 체크해야 같이 처리 |

- 선택은 **지금 목록에 보이는 주문만** 유효하다. 필터를 바꾸면 선택이 풀린다.
- 엑셀의 회원ID·상세주소·획득일은 지금 늘 비어 있다. DB에서는 채운다.

### 주문관리 > 뽑기 결제

읽기만: `purchases`(번호, 구매일, 상품, 장수, 금액)와 상세의 카드 목록(`user_cards`). 처리할 일도 엑셀도 없다. 기획 명세의 `판매 관리`(이름·연락처 검색, 아이돌명, 달력)에 해당하는데 아직 그만큼 없다.

### 배너관리 / 공지관리 / 배송정책

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 배너(한 종류): 추가, 이미지, 문구 1·2, 누르면 열리는 상품, 노출, 링크, 노출 기간, 위·아래, 삭제 | 쓰기: `banners` |
| 배너 `처음 목록` | **목업 전용(주소에 `?dev=1`을 붙였을 때만 보인다).** 배너뿐 아니라 가수·행사·카드·상품 수정까지 전부 처음 값으로 되돌린다. 실제 서비스에는 넣지 않는다 |
| 공지: 추가, 범위, 분류, 제목, 관련 행사, 시작·종료, 본문, 영문, 상단 고정, 팝업, 삭제 | 쓰기: `notices`(즉시 저장) |
| 배송정책: 최대 합배송 장수, 카드 1장 무게, 보관 기간, 구간별 포장 무게, 나라별 표(국가 추가·빼기) | 쓰기: `shipping_policy`, `shipping_pack_bands`, `shipping_zones` |
| 시세·환율: 주소, TOTT 시세, 환율 | 쓰기: `rate_settings` |

---

## 7. 화면 ↔ DB 연결 (앱)

| 화면 | 읽기 | 쓰기 |
| --- | --- | --- |
| 처음 실행(푸시·마케팅 동의, 이용 가이드) | — | `users` 동의. 가이드를 끝까지 보면 `tp_ledger` +1000(`guide_reward`), 한 번만. 금액은 임시값 |
| 홈 | 노출 상품(`home`, 숨김·삭제 제외, `sort`), 가수, 중간 배너, `app_display_settings`, 선반·대표 이미지, 종 수, 남은 장수(소량 재고 표시) | — |
| 가수 전체 / 가수 화면 / 레어·일반 전체보기 | 〃 | — |
| 상품 상세 | 상품, 묶인 행사와 카드(앞면, 멤버, 특전 배지), 품절 카드 표시 설정 | `product_events` view, 찜(`wishes`) |
| `1장 뽑기` / `N장 연속 뽑기` | 판매 상태, 뽑을 수 있는 카드 수 | `product_events` buy |
| 결제 시트 | 연결된 지갑과 TP 잔액, 금액, 시세 | `결제하기` → 서버 뽑기(8장 1번): `cards.stock` 차감, `card_stock_moves`, `purchases`, `user_cards`, `tp_ledger`, `product_events` sale |
| 개봉 연출 / 결과 | 방금 뽑은 카드 | — |
| 보유 카드 / 카드 상세 | `user_cards`(가수별, 검색), 같은 디자인 보유 수량, 보유 번호 | `배송 신청 · 준비중` 버튼은 안내만 띄운다 |
| 구매 내역 | `purchases` + 카드(기간: 1주일 / 1개월 / 6개월 / 1년 / 전체) | — |
| 찜 목록 | `wishes` | 찜 해제 |
| 공지사항 | 기간 안의 `notices` | — |
| 이용자 가이드 / FAQ / 이용약관 | 앱에 들어 있는 고정 문구 | — |
| 환경설정 | `users` 동의 | 푸시·마케팅 동의 |
| 지갑 / TP 교환 | TP 잔액, `tp_ledger`, 시세 | `TP 교환`: `tp_exchanges` + `tp_ledger`(`exchange`). 최소 50 TOTT |
| 배송 신청 / 배송 조회 (2차, 진입 없음) | `stored` 보유 카드, `addresses`, 배송 정책·요금 | `addresses`, `shipments` + `shipment_items`, 담긴 `user_cards.status` |

---

## 8. 서버에서 지켜야 하는 규칙

1. **뽑기는 한 트랜잭션.** 판매 상태 확인 → 장수 확인(1~5, 남은 재고 합계 이하) → TP 잔액 확인 → 3.6의 식으로 한 장씩 고르며 재고 −1 → 구매·보유 카드·TP 차감·집계 기록. 어느 하나라도 실패하면 전부 취소한다. 동시에 여러 명이 뽑아도 재고가 0 아래로 내려가면 안 된다. 목업은 요청한 장수보다 적게 뽑혀도 전액을 차감하는데, 서버에서는 그런 경우 결제 자체를 거절한다.
2. **확률은 3.6의 식 하나.** 관리자 미리보기와 실제 뽑기가 같은 결과를 내야 한다. 카드를 고르는 난수는 서버에서 만든다.
3. **재고는 증감으로만.** `cards.stock`을 화면에서 받은 값으로 통째로 덮어쓰지 않는다. 관리자 수정도 "몇 장으로 바꾼다"가 아니라 그 시점 값과의 차이로 기록한다(`card_stock_moves`). 카드관리 맨 위 '가수별 재고(오늘)' 표(2026-12-09)는 이 기록으로 만든다: 가수별로 오늘 `card_stock_moves`를 입고(+)·판매(−, 뽑기)로 나눠 더하고, 지금 재고 = Σ`cards.stock`, 어제까지 재고 = 지금 − 오늘 입고 + 오늘 판매(관리자 수정분은 어제까지 재고 쪽에 들어간다). 목업은 입고 기록의 그룹 이름과 앱 구매의 가수 이름으로 계산한다.
4. **P번호 발급.** 다음 번호 = 지금까지 쓴 가장 큰 번호 + 1, `P` + 3자리 이상. 동시에 입고해도 겹치지 않게 서버에서 한 트랜잭션으로 매긴다. 한 번 쓴 번호는 카드를 숨겨도 다시 쓰지 않는다.
5. **입고 검사.** 반영 전에 줄마다 확인한다.
   - 제품번호가 있으면 이미 있는 카드여야 하고(재고 추가), 없으면 제품명으로 기존 카드를 찾고, 못 찾으면 신규다.
   - 신규는 그룹·멤버·앨범/버전이 필수다.
   - **행사(2026-12-09):** 같은 카드가 두 행사로 갈리지 않게 한다. 재고 추가 줄은 카드가 지금 있는 행사 그대로(행사 칸을 보지 않는다). 신규 줄은 `행사코드`가 `packs.id`와 정확히 같을 때만 그 행사에 넣는다. 비었거나 `NEW`거나 없는 코드면 '행사 확인 필요'로 멈추고, 관리자가 같은 가수의 행사 중 하나를 고르거나 '새 행사 만들기'(행사명·행사 종류·앨범은 입고표 값)를 직접 골라야 반영한다. 이름 비슷한 행사에 자동으로 붙이지 않는다. 서버는 줄마다 `target.packId` 또는 `target.newEvent`를 받는다(같은 폴더 안 같은 newEvent는 행사 하나). 잘못 들어간 카드는 카드 편집의 '들어 있는 행사'로 옮긴다(`cards.pack_id` 변경, P번호는 그대로).
   - 수량은 1 이상 정수이고 앞면 사진 수와 같아야 한다. 뒷면 사진 수도 앞면과 같아야 한다.
   - 적힌 사진 파일이 폴더에 모두 있어야 한다.
   - 한 입고표에 같은 제품번호가 두 번 나오면 안 된다.
   - 같은 폴더 이름은 한 번만 반영한다.
   - 수량은 재고에 **더한다.** 덮어쓰지 않는다.
6. **송장 업로드 검사.** 줄마다 아래 순서로 걸러 낸다: 없는 주문번호 → 파일 안 중복 주문번호 → 송장번호 없음 → 택배사 없음 → 이미 발송됨 → 배송 보류 중 → 발송할 수 없는 단계. 통과한 줄만 배송중으로 바꾼다. 확인 화면을 본 뒤 적용하는 순간 다시 검사한다.
7. **배송 이동과 보류.** 5장의 표대로. 보류 중인 주문은 준비·발송·업로드에서 빠진다.
8. **스냅샷.** 구매의 상품 이름·단가, 배송의 주소·배송 방법·배송비 문구는 그때 값을 복사한다.
9. **상품 구성은 자동.** `product_packs`는 서버가 관리한다(1.1). 가수 × 구분마다 상품은 하나만.
10. **삭제 대신 숨김.** 가수·앨범·행사·카드·상품·공지는 `deleted_at`. 삭제 조건(3.1~3.3)을 서버에서 확인한다.
11. **권한.** 앱 사용자는 자기 구매·보유 카드·TP·주소·찜·배송만 본다. 판매중·노출 상품과 공지·배너는 누구나 본다. 시세·확신도·메모·카드 가중치·등급 가중치는 앱에 내보내지 않는다.
12. **이미지.** Storage에 올리고 경로만 저장한다. 보유 카드 앞면에는 보유 번호 워터마크를 찍어 보여 준다.

---

## 9. 아직 정해지지 않은 것

| # | 항목 | 지금 화면 |
| --- | --- | --- |
| 1 | TP 잔액을 어디에 둘지: 포토카드 DB(`tp_ledger`)인지 토마톡 지갑 시스템인지. TOTT → TP 교환 때 TOTT 차감을 어떻게 연동할지 | 전부 예시 값 |
| 2 | 토마톡 계정·지갑을 앱이 어떻게 받아 오는지(식별값, 연결된 지갑 목록) | 지갑 연결 버튼이 누르면 그냥 연결됨 |
| 3 | 뽑기 확률을 상품마다 다르게 할 필요가 있는지 | 전체 공통 설정 하나 + 카드별 가중치 |
| 4 | 확률을 고객에게 공개해야 하는지(확률형 상품 표시) | 공개 화면 없음 |
| 5 | 판매중으로 바꿀 때 검사(가격 0, 카드 없음, 사진 없음) | 검사 없음 |
| 6 | 배송비를 TP로 받는지, 받는다면 언제 차감하는지 | `배송비 결제` 버튼이 차감하지 않음 |
| 7 | 보관 기간(`keep_days`)을 어디에 쓰는지 | 입력만 받고 안 씀 |
| 8 | 배송 취소·주소 변경을 고객이 할 수 있는지 | 없음 |
| 9 | 공지 상단 고정 최대 3개(기획 명세) | 제한 없음 |
| 10 | 배너의 링크 종류·노출 기간을 앱에 살릴지(상단 배너는 안 만드는 것으로 결정) | 앱은 중간 배너의 노출 여부만 봄 |
| 11 | 1:1 문의를 자체로 만들지, 토마톡 문의로 보낼지 | 앱에 화면 코드만 있고 진입 없음 |
| 12 | 대시보드 매출 통계, 판매 관리의 달력·이름·연락처 검색(기획 명세) | 없음 |
| 13 | 이용 가이드 보상 TP(지금 1000, 코드에 임시값이라고 적혀 있음) | 1000 TP |
| 14 | 구매 환불·취소가 정말 전혀 없는지(결제 오류 때 관리자 조정) | 없음. `tp_ledger`에 `admin` 사유만 마련 |

---

## 10. 목업 데이터 이름 ↔ 테이블

저장 계층은 `service/shared/data.js`의 `Data`이고, 표 이름마다 localStorage 키가 하나씩 있다.

| 목업 (`Data` 표 이름 · 키) | 안의 내용 | 테이블 |
| --- | --- | --- |
| `catalog` · `photocard-register-v5` | `categories[]` (`nameKo`, `nameEn`, `aliases`, `kind`, `profileImage`, `members[]`, `albums[]`) | `artists`, `artist_members`, `albums` |
| 〃 | `packs[]` (`artistId`, `album`, `eventNameKo/En`, `eventType`, `tier`, `badge`, `seller`, `cards[]`) | `packs` (`badge` → `perk_type`) |
| 〃 | `packs[].cards[]` (`code`, `no`, `member`, `rarity`, `version`, `stock`, `weight`, `front`, `back`) | `cards` |
| 〃 | `products[]` (`artistId`, `tier`, `price`, `status`, `home`, `sort`, `packIds[]`, `lowStock`, `shelfCovers[]`, `heroBacks[]`) | `products`, `product_packs` |
| 〃 | `banners[]` (`place`, `image`, `line1`, `line2`, `packId`, `link`, `on`, `start`, `end`, `sort`) | `banners` |
| 〃 | `artistEmblems{}` | `artists.profile_image_path`와 같은 값 |
| `drawRule` · `photocard-draw-rule-v1` | `{rarity:{NORMAL, RARE, SUPER_RARE}, byStock}` | `draw_settings` |
| `orders` · `photocard-orders-v1` | `orders[]` 중 `kind: "purchase"` (`productId`, `productName`, `count`, `price`, `wallet`, `purchasedOn`, `cards[]`) | `purchases`, `user_cards` |
| 〃 | `orders[]` 중 `kind: "ship"` (`status`, `place`, `receiver`, `phone`, `email`, `postcode`, `address`, `feeText`, `method`, `carrier`, `carrierName`, `tracking`, `requestedOn`, `shippedOn`, `memo`, `problem`, `exception`, `cardIds[]`) | `shipments`, `shipment_items` (`problem` → `is_held`, `place` → `country`) |
| 앱 메모리 `state.owned[]` (저장 안 됨) | `id(UC_n)`, `status`, `code`, `rarity`, … | `user_cards` |
| 앱 메모리 `state.wished[]` (저장 안 됨) | 상품 id | `wishes` |
| `wallet` · `photocard-wallet-v4` | `wallets[].tp` | `tp_ledger` 합계 |
| 〃 | `exchanges[]` (`wallet`, `tott`, `tp`, `tpAfter`, `at`) | `tp_exchanges` |
| 〃 | `wallets[].balance`, `sol`, `fills[]`, 지갑 주소 | 토마톡 지갑. 옮기지 않는다 |
| `addresses` · `photocard-addresses-v1` | `region`, `isDefault`, `receiver`, `phone`, `email`, `postcode`, `address`, `addressDetail`, `city`, `province`, `country` | `addresses` |
| `notices` · `photocard-notices-v1` | `scope`, `category`, `title`, `body`, `en`, `packId`, `start`, `end`, `pin`, `popup` | `notices` |
| `display` · `photocard-display-v1` | 4.11의 값들(camelCase) | `app_display_settings` |
| `stats` · `photocard-stats-v1` | `events[]` (`t`, `type`, `id`, `n`) | `product_events` |
| `shippingPolicy` · `photocard-shipping-policy-v1` | `maxCards`, `cardWeight`, `keepDays`, `packBands[]`, `zones[]` | `shipping_policy`, `shipping_pack_bands`, `shipping_zones` |
| `ratesConfig` · `photocard-rates-config-v1` | `api`, `tottKrw`, `usdKrw` | `rate_settings` |
| `photocard-intake-history` | `name`, `at`, `stock`, `fresh`, `titles{}`, `server` | `intake_batches`, `intake_rows` |
| `inquiries` · `photocard-inquiries-v1` | `cat`, `title`, `body`, `at`, `answer`, `answeredAt` | `inquiries` (미정) |
| `photocard-onboard-v1` (기기 전용) | `push`, `marketing`, `decidedAt`, `guideRewardAt` | `users` |
| `franchise` · `photocard-franchise-v1` | 가맹 전체 | 가맹 문서 |

시드 데이터(재고표를 테이블 모양으로 정리한 CSV·JSON)는 `service/db/seed/`에 있다. `artists`, `albums`, `packs`, `cards`, `products`, `product_packs` 여섯 개다.
