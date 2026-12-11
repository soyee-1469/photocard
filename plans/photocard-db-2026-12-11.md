# 포토카드 DB 구조: 개발 넘김본 (2026-12-11)

> 이 문서가 **가장 최신**이다. 12-04 문서 두 개(`photocard-db-app-2026-12-04.md`, `photocard-db-franchise-2026-12-04.md`)를 바탕으로, 그 뒤 12-11까지 바뀐 것을 합쳤다.
> 표 상세가 이 문서에 없으면 12-04 문서를 그대로 따른다. 둘이 다르면 **이 문서가 맞다**.

## 0. 지금 코드 상태

| 항목 | 지금 | 실제 운영에서 |
|---|---|---|
| 화면 | 순수 HTML · CSS · JavaScript (프레임워크·빌드 없음) | 그대로 써도 되고, React 등으로 옮겨도 된다. 화면 동작은 목업이 기준 |
| 데이터 | 브라우저 localStorage. **모든 읽기·쓰기가 `service/shared/data.js` 한 곳**을 거친다 | `data.js` 안쪽만 서버 API로 바꾼다 (`Data.ready / get / put / drawCards`) |
| 서버·DB | 없음 | Postgres(예: Supabase) + 서버 API 추천 |
| 로그인·권한 | 브라우저 안에서만 확인 (보안 아님) | **서버가 매 요청마다 확인**해야 한다 (8장) |
| 파일 | 없음 (계약서 칸은 "서버 연결 후 사용") | 파일 저장소 필요: 카드 이미지, 가수 사진, 계약서 |

목업 저장 키 ↔ 테이블 대응은 `service/shared/data.js` 맨 위 `TABLES` 주석과 10장에 있다.

---

## 1. 전체 구조

```text
[앱]        users ─< purchases(뽑기) ─< user_cards ─< shipment_items >─ shipments
            artists ─< albums ─< packs(행사) ─< cards ─< card_stock_moves
            products ─< product_packs >─ packs
            intake_batches ─< intake_rows        app_purchases (앱 판매용 매입, 신규)

[본사 계정]  profiles(role=super_admin | admin | franchise_owner) ─< hq_permissions (신규)

[가맹]      profiles(대표) ─< franchises(매장) ─< franchise_machines ─< franchise_machine_days
                                              ─< franchise_orders ─< franchise_order_lines
                                                                  ─< franchise_order_machines (신규)
            franchise_groups(발주 그룹) ─(선택)→ artists
            franchise_contracts (신규, 대표 1:1)
            franchise_notices ─< franchise_notice_targets, franchise_notice_reads (신규)
            franchise_artist_requests (신규)
            supplier_payments (포카 결제)
            franchise_stock_moves (재고 기록)
```

---

## 2. 12-04 이후 바뀐 것 한눈에

| # | 바뀐 것 | 테이블 | 결정일 |
|---|---|---|---|
| 1 | 본사 직원 계정과 **영역별 권한** (금액 보기 포함) | `hq_permissions` 신규, `profiles.role` 값 추가 | 12-11 |
| 2 | 가맹 대표 **계약 정보** + 만료 30일 전 알림 | `franchise_contracts` 신규 | 12-11 |
| 3 | **매장 공지** (본사 → 전체/일부 매장, 대표 → 내 매장), 유형, 매장 단위 확인 | `franchise_notices` 외 2개 신규 | 12-11 |
| 4 | **가수 요청** (매장 → 본사, 오픈 시 모든 매장) | `franchise_artist_requests` 신규 | 12-11 |
| 5 | **앱 판매용 매입 기록** (산 한 건 = 한 줄, 카드별 금액 없음) | `app_purchases` 신규 | 12-11 |
| 6 | 발주 그룹을 **앱 가수 기준**으로 (`app_artist_id` 다시 사용). 앱에 없는 그룹은 따로 추가 | `franchise_groups.artist_id` | 12-11 |
| 7 | **신규 그룹은 공급가를 넣어야 발주 받기** (기본 8,000원 자동 입력 없앰) | `franchise_groups` 규칙 | 12-11 |
| 8 | **발주 금액은 매장이 발주한 때 공급가로 고정** (본사 확인 때 다시 계산하지 않음) | `franchise_order_lines.unit_price` | 12-11 |
| 9 | 기기별 발주 (기기마다 몇 장) | `franchise_order_machines` 신규 | 12-10 |
| 10 | **자동 수령** (출고 후 N일, 기본 7일. 3일째부터 매장 알림) | `franchise_settings.auto_receive_days`, `franchise_orders.auto_received_at` | 12-11 |
| 11 | 기기 하루 입력에 **실물 재고(count)** 추가. 저장하면 남은 재고를 그 숫자로 맞추고 차이를 기록 | `franchise_machine_days.counted` | 12-11 |
| 12 | 마감 날짜 기본값: 어제를 안 적었으면 어제 | (화면 규칙) | 12-11 |
| 13 | 매장 판매가 통화 = 매장 나라 통화 (12개국). 공급가·발주는 늘 KRW | `franchises.country` → 통화 | 12-11 |
| 14 | 매장별 운영/멈춤 (멈추면 그 매장 계정만 로그인 불가) | `franchises.status` | 12-11 |

---

## 3. 본사 계정과 권한 (신규)

### 3.1 `profiles.role` 값

| 값 | 누구 | 볼 수 있는 것 |
|---|---|---|
| `super_admin` | 본사 최고 관리자 (admin) | 전부. **본사 계정 관리는 이 역할만** |
| `admin` | 본사 직원 (staff01 등) | 대시보드 + `hq_permissions`에 있는 영역만 |
| `franchise_owner` | 가맹 대표 | 자기 매장들 |
| (매장 계정) | 매장 직원 | `franchises.login_id`로 로그인. 자기 매장만 |
| `user` | 앱 손님 | 앱 |

### 3.2 `hq_permissions`

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `profile_id` | FK→profiles | 본사 직원 |
| `area` | text | `app_stock` 앱 재고 · `app_orders` 앱 주문 · `franchise` 가맹점(발주·매장·공지·계약) · `goods` 상품(가수·카드·판매 상품·인기) · `look` 앱 꾸미기(화면·배너·앱 공지) · `setting` 설정(배송 정책·삭제한 내역) · `money` 금액 보기 |
| PK | (`profile_id`, `area`) | |

- `money`가 없으면: 앱 매입 기록, 포카 결제, 대시보드의 앱 매입 금액을 **API에서 내려 주지 않는다** (화면에서 숨기는 것만으로는 안 됨).
- 계정 생성: 아이디 + 권한을 정하면 `pending`. **초대 링크**(7일, 한 번만)로 직원이 비밀번호를 정하면 `active`. 본사는 비밀번호를 모른다. 잊으면 새 링크(이전 링크·비밀번호 무효).
- **가맹 대표 · 매장 계정도 같은 초대 링크 방식이다** (12-10 문서의 '초기 비밀번호 발급'을 대신한다). `profiles.invite_token_hash`, `invite_expires_at` (매장 계정은 `franchises`에 같은 칸).
- 지금 대시보드는 권한과 상관없이 모두 본다. 가맹 입금액·택배비는 `money` 없이도 보인다 (미정, 9장).

---

## 4. 가맹 (12-04 문서에서 바뀐 표와 신규 표)

### 4.1 `franchise_groups` (발주 그룹) — 바뀜

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `artist_id` | FK→artists, **nullable** | **앱 가수와 연결 (12-11 다시 사용).** 있으면 이름·사진은 앱 가수 것을 쓴다. 없으면 "앱에 없는 그룹" |
| `name_ko`, `image_path` | text | `artist_id`가 없을 때만 쓴다 |
| `unit_price` | int | **공급가 (원, 1장당).** 0이면 발주 못 받음 |
| `orderable` | boolean | 발주 받기 |
| `price_changed_at` | timestamptz | 공급가 마지막 변경 (변경 기록 화면은 아직 없음) |
| `sort`, `deleted_at` | | |

**규칙**
- 본사 발주 설정 화면은 **앱 가수 전체**를 보여 주고, 발주 그룹이 아닌 가수는 "안 받음"으로 흐리게 보인다. 스위치를 켜면 `franchise_groups` 행이 생기고 공급가 칸이 빈 채로 열린다.
- `unit_price > 0`이 되는 순간 `orderable = true`. 0이나 빈칸으로 바꾸면 `orderable = false`.
- `franchise_settings.default_unit_price`는 **더 이상 쓰지 않는다** (자동 8,000원 없앰).
- 기기 설정의 가수 목록에는 `orderable = true`만 고를 수 있다. 멈춘 그룹은 "지금 발주 멈춤"으로 보이지만 고를 수 없다 (이미 넣어 둔 기기는 그대로).

### 4.2 `franchises` (매장) — 추가 칸

| 컬럼 | 설명 |
|---|---|
| `country` | 판매가 통화를 정한다: VN ₫, KR 원, JP ¥, US $, TH ฿, ID Rp, PH ₱, MY RM, SG S$, TW NT$, HK HK$, CN ¥. **환율 계산 없음**, 단위만 붙인다 |
| `status` | `active` 운영 중 · `inactive` 멈춤 (그 매장 계정 로그인 막기. 대표와 다른 매장은 그대로) |

기기는 아래 `franchise_machines`로 뺀다 (목업은 `franchises.machines[]`).

### 4.3 `franchise_machines`

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `franchise_id` | FK | |
| `no` | smallint | 기기 번호 1~ (매장 안에서 unique) |
| `name` | text | 설치 위치 (예: 입구, 계산대 옆) |
| `group_id` | FK→franchise_groups | 기기에 넣는 가수 (1대 = 1팀) |
| `price` | int | **판매가 (매장 통화, 1장당).** 대표·매장이 정한다 |
| `cap` | int | 최대 장수 (기본 40) |

판매가 이력은 12-04 문서의 `franchise_machine_prices` 그대로.

### 4.4 `franchise_machine_days` (하루 마감) — 바뀜

한 행 = 매장 × 날짜 × 기기.

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `franchise_id`, `date`, `machine_no` | PK | `date` = **마감 날짜** (판매가 일어난 마지막 날) |
| `group_id`, `price` | | 그때 값을 복사해 둔다 |
| `sold` | int, nullable | **판매 장수.** `null` = 미입력, `0` = 판매 없음 (둘은 다르다) |
| `fill` | int | 그날 넣은 장수 (수령·직접 입고) |
| `counted` | int, nullable | **실물 재고 (12-11 신규).** 센 날만 |
| `closed_at` | timestamptz | 마감 시각 (매장 하루에 하나. 목업 `machineDays[store][date].at`) |
| `entered_by` | FK→profiles | |

**계산 (서버에서 같은 식으로)**
- 남은 재고 = 직전 마감 남은 + 그 뒤 입고 − 판매.
- `counted`가 있으면 남은 재고를 `counted`로 맞추고, 차이(`counted − 계산값`)를 `franchise_stock_moves`에 `reason = '재고 확인 차이'`로 남긴다.
- 판매 장수는 **기기 안 장수보다 클 수 없다** (서버에서도 거절). 음수·소수 거절.
- 직전 마감 다음 날부터 이번 마감 날까지가 **판매 기간**이다. 며칠 빠뜨리면 한 번에 합쳐 적는다 ("12/10~12/11 판매 장수").
- 이미 마감한 날을 고쳐 저장할 수 있다. 빈 기기를 다시 묻지 않는다.

**미정:** 합쳐 적은 판매를 날짜별 매출에 어떻게 잡을지 (9장).

### 4.5 `franchise_orders` / `franchise_order_lines` — 바뀜

`franchise_orders`에 추가:

| 컬럼 | 설명 |
|---|---|
| `ship_to` | jsonb. 받는 사람·연락처·국가·주·시·주소·상세·우편번호 (발주 때 복사) |
| `auto_received_at` | timestamptz. 자동 수령으로 처리됐으면 채운다 |
| `store_got` | jsonb `{group_id: 장수}`. 매장이 실제로 받은 장수 |
| `receipt` | jsonb `{group_id: {got, defect}}`. 본사 입고 검수 |
| `split_root` | 나눠 보내기 묶음 (12-04 그대로) |

`franchise_order_lines.unit_price`:
- **발주를 만들 때 그때 공급가로 채우고, 다시 계산하지 않는다** (12-11). 본사가 공급가를 바꾸면 다음 발주부터.
- 예전 발주 중 비어 있는 것만 확인 때 채운다.

### 4.6 `franchise_order_machines` (신규, 기기별 발주)

| 컬럼 | 설명 |
|---|---|
| `order_id` | FK |
| `machine_no`, `machine_name` | 발주 때 값 |
| `group_id` | |
| `qty` | 그 기기에 넣을 장수 |

수령하면 이 표대로 각 기기 `fill`에 더한다. 매장이 실제로 넣은 기기·장수로 고칠 수 있다.

### 4.7 자동 수령 (규칙)

- `franchise_settings.auto_receive_days`: `0`(안 함) · 3 · 5 · 7(기본) · 10 · 14.
- `shipped` 상태로 `shipped_on + N일`이 지나면 서버 작업(하루 1번)이 **발주한 그대로** 수령 처리: 상태 `done`, `auto_received_at` 채움, `franchise_order_machines`대로 기기 `fill` 추가.
- 출고 3일째부터 매장 할 일에 "출고 N일째 · M일 뒤 자동 수령" 표시.

### 4.8 `franchise_contracts` (신규)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `owner_id` | FK→profiles, unique | 가맹 대표 1명당 1행 |
| `signed_on` | date | 계약일 (목록의 "계약일". "등록일"은 `profiles.created_at`) |
| `start_on`, `end_on` | date | 계약 기간 |
| `memo` | text | |
| `files` | jsonb | 계약서 파일 경로 목록. **파일 저장소가 생기면** 쓴다 |

- 계약 기기 수는 따로 저장하지 않는다. 매장별 기기 수 합계로 보여 준다.
- `end_on` 30일 전부터 본사 할 일에 "계약 만료 예정 D-n".

### 4.9 매장 공지 (신규 3개)

앱 공지(`notices`, 손님용)와 **다른 표**다.

`franchise_notices`

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `sender_kind` | text | `hq` 본사 · `owner` 가맹 대표 |
| `sender_id` | FK→profiles | 작성자 |
| `type` | text | `normal` 일반 · `important` 중요 · `urgent` 긴급 |
| `title`, `body` | text | 둘 다 필수. 줄바꿈 유지 |
| `to_all` | boolean | true = 보낸 사람이 볼 수 있는 **모든** 매장 (본사면 전체, 대표면 자기 매장 전체) |
| `created_at`, `deleted_at` | | |

`franchise_notice_targets` — `to_all = false`일 때만: (`notice_id`, `franchise_id`)

`franchise_notice_reads` — **매장 단위 확인**:

| 컬럼 | 설명 |
|---|---|
| (`notice_id`, `franchise_id`) PK | 한 매장은 한 번만 센다 (대표와 직원이 둘 다 눌러도 1) |
| `read_at` | 처음 확인한 때 |
| `read_by` | 누른 계정 |

규칙
- 페이지를 여는 것만으로 확인 처리하지 않는다. **[확인했어요]를 눌러야** 확인이다.
- 대표는 자기가 보낸 공지만 관리한다. 본사는 전체를 본다.
- 본사 요약의 "미확인 매장 수"는 공지 수가 아니라 **매장 수**로 센다 (중복 없음).
- 외부 푸시·메일 발송은 없다 (요청서 결정).

### 4.10 `franchise_artist_requests` (신규, 가수 요청)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `franchise_id` | FK | 요청한 매장 |
| `name` | text | 매장이 적은 가수 이름 |
| `memo` | text | 예: 손님 문의 많음 |
| `requested_by`, `requested_at` | | |
| `status` | text | `open` 검토 중 · `done` 오픈됨 · `no` 어려움 |
| `group_id` | FK→franchise_groups | 오픈했으면 연결 |
| `reason` | text | 어려움 사유 |
| `done_at` | timestamptz | |

규칙
- 본사 화면은 **같은 이름 요청을 한 카드로 묶는다** (매장별 메모·날짜 목록).
- **오픈** = 공급가 입력 + 그룹을 발주 받기로 → **모든 매장**에 공지(일반) 자동 발송. 같은 이름의 열린 요청 모두 `done`.
- **어려움** = 사유 필수 → **요청한 매장에만** 공지.

### 4.11 `supplier_payments` (포카 결제) — 12-04 그대로 + 칸 확인

| 컬럼 | 설명 |
|---|---|
| `id`, `paid_on`, `amount`, `memo`, `created_at` | |
| `order_ids` | 이 결제로 낸 발주들 (목업 `orderIds[]`. DB에서는 연결 표 권장) |

남은 카드(포카에서 더 온 것, 발주 취소분)는 관리자에 넣지 않는다. **스캔 입고로 앱 재고**에 넣고 메모 "가맹점 발주 여분" (12-11 결정).

---

## 5. 앱 (12-04 문서에서 바뀐 것)

### 5.1 `app_purchases` (신규, 앱 판매용 매입)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `bought_on` | date | 산 날 |
| `source` | text | `포카` · `기타` (목업 값 그대로. DB에서는 `poka` · `other` 권장) |
| `qty` | int | 장수 |
| `amount` | int | 낸 금액 (원). **카드별 금액은 없다** |
| `intake_batch_id` | FK→intake_batches, nullable | 연결한 입고 폴더 |
| `memo` | text | |
| `created_at`, `deleted_at` | | |

- 대시보드 월별 표에 "앱 매입 금액" 열 (`money` 권한).
- 가맹 발주용 포카 결제(`supplier_payments`)와 **섞지 않는다**.

### 5.2 화면에서만 바뀐 것 (DB 변경 없음)

- 앱 주문 관리: 뽑기 결제 탭이 처음, 나온 카드(사진·P번호·멤버), 달력 탭(날짜별 뽑기 장수·TP·배송 신청 수).
- 배송 주문 목록: 카드 칸 = 총 장수 + 그룹별 장수 ("12장 · 방탄소년단 6 · 블랙핑크 4 외 1그룹").
- 가수별 재고의 고객 보관 카드는 **상품 → P번호가 든 행사 → 이름** 순서로 가수를 찾는다 (이름만으로 맞추지 않는다).

---

## 6. 상태값 (가맹 발주)

| 값 | 화면 | 다음 |
|---|---|---|
| `requested` | 발주 신청 | 본사 확인(수량 조정 가능) → `confirmed`, 반려 → `rejected` |
| `confirmed` | 발주 대기 (입금 대기) | 입금 확인 → `supplier` |
| `supplier` | 발주 대기 (포카 주문) | 본사 도착·검수 → `received` |
| `received` | 발주 대기 (본사 입고) | 송장 입력 → `shipped` |
| `shipped` | 배송중 | 매장 수령 또는 자동 수령 → `done` |
| `done` | 매장 수령 완료 | |
| `rejected` / `canceled` | 반려 / 취소 | 취소는 `shipped` 전까지만 |

---

## 7. 화면 ↔ 테이블 (12-11 기준 메뉴)

| 화면 | 읽는 표 | 쓰는 표 |
|---|---|---|
| 본사 › 설정 › 본사 계정 | profiles(admin), hq_permissions | 같음 |
| 본사 › 가맹점 관리 › 가맹 대표 상세 › 계약 | franchise_contracts | 같음 |
| 본사 › 가맹점 관리 › 매장 공지 | franchise_notices, targets, reads | notices, targets |
| 본사 › 가맹점 발주 관리 › 발주 설정 | artists, franchise_groups, franchise_artist_requests, franchise_settings | 같음 + franchise_notices(자동) |
| 본사 › 가맹점 발주 관리 › 입금 내역 | franchise_orders (입금일·입금 메모 칸 분리) | franchise_orders |
| 본사 › 앱 재고 관리 › 매입 기록 | app_purchases, intake_batches | app_purchases |
| 매장 › 대시보드 | 위 전부 중 자기 매장 + 공지(🔔) | franchise_notice_reads |
| 매장 › 기기 관리 | franchise_machines, franchise_machine_days | 같음 + franchise_stock_moves |
| 매장 › 발주 | franchise_groups, franchise_machines, 예측 | franchise_orders, lines, order_machines, artist_requests |

---

## 8. 서버에서 꼭 지켜야 하는 것

1. **권한은 서버가 매번 확인한다.** 매장 계정은 자기 매장만, 대표는 `owner_id = 나`인 매장만, 본사 직원은 `hq_permissions` 영역만. 금액 칸(`money`)은 응답에서 뺀다.
2. 발주 금액은 **발주 생성 때 `unit_price`를 복사**하고 이후 다시 계산하지 않는다.
3. `franchise_groups.unit_price = 0`이면 그 그룹 발주를 거절한다. `orderable = false`도 거절.
4. 판매 장수: 정수, 0 이상, 기기 안 장수 이하. `null`(미입력)과 `0`(판매 없음)을 구분해 저장.
5. 실물 재고 저장 시 차이를 `franchise_stock_moves`에 남긴다.
6. 자동 수령은 서버 작업(하루 1번). 이미 `done`이면 건드리지 않는다.
7. 공지 확인은 매장 단위 upsert (같은 매장 두 번 눌러도 1행).
8. 가수 요청 오픈은 한 트랜잭션: 그룹 생성·공급가 → 요청들 `done` → 공지 발송.
9. 지우는 것은 `deleted_at` (12-04 규칙 그대로). 발주·주문은 삭제 없이 취소만.

---

## 9. 아직 정해지지 않은 것

| # | 내용 | 제안 |
|---|---|---|
| 1 | 며칠 합쳐 적은 판매를 날짜별 매출에 어떻게 잡을지 | 기간의 날짜에 **고르게 나누기**, 7일 넘게 빠지면 대표에게 알림 |
| 2 | 기기 최대 장수를 넘는 발주 | 막거나 경고 (지금은 그대로 받음) |
| 3 | 공급가 변경 시 매장 알림 · 변경 기록 화면 | `price_changed_at`만 먼저 둠 |
| 4 | 카드(P번호) 단위 노출/미노출 | 지금은 판매 상품 단위만 |
| 5 | 대시보드의 가맹 입금액·택배비를 `money` 권한으로 숨길지 | |
| 6 | 계약서 파일 저장소 | 서버 생기면 `franchise_contracts.files` |

---

## 10. 목업 저장 이름 ↔ 테이블 (가맹 `fr.*`, 키 `photocard-franchise-v1`)

| 목업 | 테이블 |
|---|---|
| `fr.groups[]` {id, ko, unitPrice, orderable, checkedOn, appArtistId} | franchise_groups |
| `fr.franchises[]` (+ `machines[]` {no, name, groupId, price, cap}) | franchises, franchise_machines |
| `fr.owners[]` (+ `contract` {signedOn, start, end, memo, files}) | profiles(role=franchise_owner), franchise_contracts |
| `fr.hqUsers[]` {loginId, name, status, perms[], invite} | profiles(role=admin), hq_permissions |
| `fr.orders[]` (+ `lines[]`, `machines[]`, `receipt`, `storeGot`, `shipTo`, `autoReceived`) | franchise_orders, _lines, _order_machines |
| `fr.machineDays[store][date]` {at, m: {no: {groupId, price, fill, sold, count}}} | franchise_machine_days |
| `fr.sales[store][date]` {lines, at} | franchise_sales_daily (기기 입력에서 계산) |
| `fr.stock[store][group]`, `fr.moves[]` | franchise_stock, franchise_stock_moves |
| `fr.notices[]` {from, type, title, body, to: "all"\|[ids], at, author, readBy, readWho} | franchise_notices, _targets, _reads |
| `fr.artistReqs[]` | franchise_artist_requests |
| `fr.supplierPays[]` {on, amount, memo, orderIds} | supplier_payments |
| `fr.orderDay`, `fr.autoReceiveDays`, `fr.unitPrice`(안 씀) | franchise_settings |
| `fr.demo*` | 목업 전용. DB에 없음 |
| Data `appBuys[]` {on, from, qty, amount, intake, memo} | app_purchases |
