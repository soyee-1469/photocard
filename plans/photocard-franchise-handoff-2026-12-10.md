# 가맹 관리자 개발 전달: 화면 + DB 구조 (2026-12-10)

> **지난 문서다.** 최신은 `photocard-franchise-handoff-2026-12-11.md` (판매 장수 입력 방식, 초대 링크, 공지 · 계약 · 가수 요청 · 자동 수령 반영).

이 문서가 **가맹(본사 · 가맹 대표 · 매장) 쪽 최신 기준**이다. `photocard-db-franchise-2026-12-04.md`는 배경 설명(운영 구조, 발주 흐름, 입금 · 부족분 처리 상세)용으로만 보고, 내용이 다르면 이 문서를 따른다.

- **화면:** https://photocard-kappa-nine.vercel.app/service/register/ (코드 `service/register/franchise.js`)
- **지금 상태:** 브라우저 저장소(localStorage)에만 저장하는 목업이다. 비밀번호는 목업용 간단 해시로만 확인한다. 서버 · 권한 검사는 개발팀이 만든다.
- **화면 캡처:** `plans/franchise-screens-2026-12-10/` (아래 표의 파일 이름)
- **DB 기준:** Supabase(Postgres). `PK` 기본키 · `FK→` 참조 · 금액은 정수.

## 0. 목업 아이디 (로그인 화면에서 누르면 바로 들어감)

| 아이디 | 계정 | 초기 비밀번호 |
|---|---|---|
| `본사` (또는 `admin`) | 본사 관리자 | 확인 안 함 |
| `aowner` | 가맹 대표 A (하노이점 1곳) | 1234 |
| `astore1` | A의 매장 계정 (하노이점) | 1234 |
| `bowner` | 가맹 대표 B (호찌민 3곳) | 1234 |
| `bstore1` · `bstore2` · `bstore3` | B의 매장 계정 (호찌민 1 · 2 · 3호점) | 1234 |

첫 로그인 때 초기 비밀번호로 들어오면 **새 비밀번호 정하기** 화면이 나온다.

---

## 1. 화면 목록

### 1.1 공통

| 화면 | 캡처 | 하는 일 | 쓰는 테이블 |
|---|---|---|---|
| 로그인 | `00-login` | 아이디 + 비밀번호. 본사 / 가맹 대표 / 매장을 아이디로 구분한다 | `profiles`, `franchises` |
| 첫 로그인 | `01-first-login-owner` | 초기 비밀번호로 들어오면 새 비밀번호(8자 이상, 초기와 달라야 함)를 정한다. 가맹 대표는 이름 · 연락처 · 이메일도 넣는다. 매장 계정은 비밀번호만 정한다 | `profiles` 또는 `franchises`의 `pw_hash`, `account_status` |

### 1.2 본사

| 메뉴 | 캡처 | 하는 일 | 쓰는 테이블 |
|---|---|---|---|
| 매출 달력 (메뉴 없음 · 대시보드 '달력으로 보기') | `25-hq-sales-calendar` | 날짜마다 앱 뽑기(금액 · 장수), 가맹 발주 금액, 매장 기기 판매 장수 | 앱 뽑기 결제(`photocard-db-plan.md`), `franchise_orders`, `franchise_sales_daily` |
| 가맹점 발주 관리 | `20-hq-orders` | 발주 목록 + 오른쪽 상세. 단계별 버튼(아래 3장) | `franchise_orders`, `franchise_order_lines` |
| 가맹점 발주 관리 > 포카 결제 | (탭) | 본사가 포카에 낸 돈을 결제 한 건씩 적고, 묶을 발주를 체크(선택). 위에 **한 달 합계**: 가맹 발주 금액 − 포카 결제 − 배송비 = 이번 달 남은 돈 | `supplier_payments`, `supplier_payment_orders` |
| 가맹점 관리 | `21-hq-franchises` | 가맹 대표 계약(아이디 + 초기 비밀번호 발급), 계약 기기 수(4대 단위), 계정 멈춤, 비밀번호 초기화 | `profiles`, `franchises` |
| 매장 재고 | `22-hq-store-stock` | 매장별 그룹 재고, 본사가 직접 고치기(사유 필수) | `franchise_stock`, `franchise_stock_moves` |
| 기기 판매 | `23-hq-device-sales` | 매장별 · 날짜별 판매 장수, 미입력 날짜 | `franchise_sales_daily` |
| 발주 설정 | `24-hq-order-settings` | 발주 그룹(사진 · 1장 단가 · 발주 받기 on/off), 처리 방식(들어올 때마다 / 주 1회) | `franchise_groups`, `franchise_settings` |

### 1.3 가맹 대표 · 매장

가맹 대표는 자기 매장을 모두 보고, 위쪽 `매장` 선택으로 매장을 바꾼다. 매장 계정은 **자기 매장 하나만** 본다.

| 메뉴 | 누가 | 캡처 | 하는 일 | 쓰는 테이블 |
|---|---|---|---|---|
| 내 매장 전체 | 대표(매장 2곳 이상) | `10-owner-my-all` | 매장마다 오늘 마감 여부, 오늘 · 이번 달 매출, 곧 비는 기기, 수령 대기 | 아래 테이블 모아 보기 |
| 매장 관리 | 대표 | `11-owner-my-stores` | 내 정보, 매장 추가(매장 아이디 + 초기 비밀번호 발급), 매장 비밀번호 초기화, 매장 계정 멈춤 | `franchises` |
| 대시보드 | 둘 다 | `13-store-dash` | 오늘 할 일(마감 · 빠진 날 · 곧 비는 기기 · 수령 대기), 매출, 기기 현황, 진행 중 발주 | |
| 기기 관리 | 둘 다 | `14-store-machines`, `15-store-machine-edit-stockin` | 기기 타일을 누르면 **기기 이름 · 가수 · 최대 장수 · 판매가**를 정하고, **입고 넣기**(직접 넣은 장수, 잘못 넣었으면 −)를 한다. 아래에 하루 재고 · 매출 표, 기간 조회, 엑셀 | `franchise_machines`, `franchise_machine_fills`, `franchise_machine_days` |
| 발주하기 | 둘 다 | `16-store-order` | **기기별로** 장수를 적어 발주(가수를 정한 기기만). 추천 수량(2주치)과 '가득' 버튼. 배송지는 가입 주소, 그 발주만 바꿀 수 있다 | `franchise_orders`, `franchise_order_lines`, `franchise_order_machines` |
| 배송 관리 | 둘 다 | `17-store-ship` | 내 발주 진행. 배송중이면 **기기별로 넣은 장수**를 적고 수령 처리 | `franchise_orders`, `franchise_machine_fills`, `franchise_stock_moves` |
| ~~재고 현황~~ | | `18-store-stock`(예전) | **삭제(2026-12-10)**: 기기 관리와 같은 내용이라 합쳤다. 히스토리는 기기 관리 맨 아래 '재고 히스토리' | |
| 판매 입력 | 둘 다 | `19-store-sales-input` | 매일 마감: 기기마다 **지금 남은 장수**만 적는다. 판매 · 매출은 자동 계산 | `franchise_machine_days` |

---

## 2. 테이블

```text
profiles(본사 · 가맹 대표) ─< franchises(매장, 매장 계정 포함) ─< franchise_machines
franchises ─< franchise_machine_days      (매일 남은 장수)
franchises ─< franchise_machine_fills     (기기 입고: 발주 수령 · 직접 입고)
franchises ─< franchise_orders ─< franchise_order_lines >─ franchise_groups
                             └─< franchise_order_machines (기기별 발주 계획)
franchises ─< franchise_stock / franchise_stock_moves / franchise_sales_daily
```

### 2.1 `profiles` (본사 관리자 · 가맹 대표)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `role` | text | `super_admin` · `admin` · `franchise_owner` · `user`(앱) |
| `login_id` | text unique | 만든 뒤 수정 불가. 매장 아이디와도 겹치면 안 된다(로그인 화면이 하나) |
| `pw_hash` | text | 본인이 정한 비밀번호 해시(bcrypt 등) |
| `temp_pw_hash`, `temp_pw_issued_at` | text, timestamptz | 초기 비밀번호. 본사가 발급하면 채우고, 새 비밀번호를 정하면 비운다. 평문 저장 금지 |
| `account_status` | text | `pending` 첫 로그인 대기 · `active` · `inactive` 멈춤 |
| `name`, `phone`, `email` | text | 대표는 첫 로그인 때 직접 넣는다(이메일 형식 검사) |
| `last_login_at`, `created_at` | timestamptz | |

### 2.2 `franchises` (매장 + 매장 계정)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `owner_id` | FK→profiles | 가맹 대표 |
| `name` | text | `호찌민 1호점` |
| `country`, `province`, `city`, `address`, `address_detail`, `postcode`, `phone` | text | 주소(해외 형식). 국가로 통화를 정한다(VN→VND, KR→KRW) |
| `device_count` | int | 계약 기기 수. **4대 단위**(0, 4, 8 …). 본사와 대표가 고친다 |
| `status` | text | `active` · `inactive` (매장 운영) |
| `login_id` | text unique, null 가능 | **매장 계정** 아이디. 대표가 만든다. 비어 있으면 매장 계정 없이 대표만 쓴다 |
| `pw_hash`, `temp_pw_hash`, `temp_pw_issued_at` | text | 매장 계정 비밀번호(위와 같은 규칙) |
| `account_status` | text | `pending` · `active` · `inactive` |
| `last_login_at`, `created_at`, `deleted_at` | timestamptz | 삭제는 `deleted_at`만 채운다(지난 발주가 참조) |

### 2.3 `franchise_machines` (기기) — 새로 추가

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `franchise_id` | FK→franchises | unique(`franchise_id`, `no`) |
| `no` | int | 1 ~ `device_count`. 계약 기기 수가 늘면 빈 기기 행이 생긴다 |
| `name` | text | 기기 이름(예: 입구, 계산대 옆). 12자 |
| `group_id` | FK→franchise_groups, null | 이 기기에 넣는 가수. 비어 있으면 '가수 정하기' |
| `cap` | int | 최대 장수(가득 채웠을 때). 0이면 미정 |
| `price` | int | 판매가(1장, 매장 나라 통화) |
| `updated_at` | timestamptz | |

`franchise_machine_prices`(`machine_id`, `price`, `from_date`, `created_at`): 판매가 이력. 지난 매출은 그때 가격으로 남는다(아래 `franchise_machine_days.price` 스냅샷).

**가수를 바꾸면:** 그 기기에 남은 카드는 0으로 정리한다. 그 장수만큼 그 그룹의 매장 재고에서도 빼고(`stock_moves.reason = machine_group_clear`), 오늘 마감 기록의 남은 장수도 0으로 적는다. 화면은 바꾸기 전에 오늘 마감을 먼저 적으라고 안내한다.

### 2.4 `franchise_machine_fills` (기기 입고) — 새로 추가, 개발 제안

목업은 하루 기록(`machineDays`)의 `fill` 칸에 더하기만 한다. DB에서는 누가 · 왜 넣었는지 남도록 **한 번 넣을 때 한 줄**로 두기를 권한다.

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `franchise_id`, `machine_no` | | |
| `group_id` | FK | 넣을 때의 기기 가수(스냅샷) |
| `fill_date` | date | 넣은 날(매장 기준 오늘) |
| `qty` | int | +넣음 / −고침. −는 그날 넣은 합과 지금 남은 장수를 넘을 수 없다 |
| `source` | text | `order` 발주 수령 · `manual` 기기 관리에서 직접 입고 |
| `order_id` | FK→franchise_orders, null | `source = order`일 때 |
| `created_by`, `created_at` | | |

넣으면 같은 트랜잭션에서 `franchise_stock`(그룹 재고)도 같은 만큼 바꾸고 `stock_moves`를 남긴다(`order_in` 또는 `machine_in`). 그날 마감을 이미 적었으면 그날 남은 장수에도 더해서 판매로 잡히지 않게 한다.

### 2.5 `franchise_machine_days` (매일 마감: 남은 장수) — 새로 추가

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `franchise_id`, `close_date`, `machine_no` | PK | 미래 날짜 불가 |
| `left_qty` | int | **지금 남은 장수**(매장이 센 숫자). 비우면 그날 그 기기는 미입력 |
| `group_id`, `price` | | 저장할 때의 기기 가수 · 판매가 스냅샷 |
| `entered_by`, `entered_at` | | |

계산(저장하지 않음):

- **지금 남은** = 마지막 마감의 `left_qty` + 그 뒤 `fills` 합
- **판매** = 지난 마감 때 남은 + 그 사이 입고 − 이번 `left_qty` (0 미만이면 저장 거부: "남은 장수가 전날 남은 + 입고보다 많아요")
- **매출** = 판매 × `price`(스냅샷)
- 판매 · 매출은 **입력한 날**로 잡는다. 며칠 빠뜨리면 다음 입력 날에 합쳐진다(화면에 'n일치' 표시, 최근 7일 빠진 날 경고).
- 저장하면 그룹별 판매 합을 `franchise_sales_daily`에 쓰고, 차이만큼 `franchise_stock`에서 뺀다(`device_sale` / 다시 저장하면 `device_sale_fix`).
- 소진 예측: 최근 14일 판매 합 ÷ 일수 = 하루 평균. 남은 ÷ 하루 평균 = 며칠 뒤 빔. 추천 발주 = 하루 평균 × 14 − 지금 남은(최대 장수까지만). '곧 비는 기기' = 최대 장수의 20% 이하(최대 미정이면 10장 이하)이거나 5일 안에 빔.

### 2.6 `franchise_orders` · `franchise_order_lines` (바뀐 것만)

12-04 문서 3.5 · 3.6을 기준으로 아래만 바꾼다.

| 변경 | 내용 |
|---|---|
| `franchise_orders.supplier_ordered_on` | **date**. 포카 주문 단계에서 본사가 **주문일**을 고른다(기본 오늘, 미래 불가). 예전엔 버튼 누른 날로 자동 |
| `franchise_orders.swap_memo` | **삭제**. 본사 재고와 교환 기능을 뺐다(수기 관리) |
| `franchise_order_lines.qty_defect`, `qty_keep`, `qty_sub` | **삭제**. 검수 때 그룹별 **보낼 장수** 한 칸만 적는다 → `qty_received` = `qty_shipped` |
| `franchise_order_machines` (새 테이블) | `order_id`, `machine_no`, `machine_name`, `group_id`, `qty`. 매장이 기기별로 적은 발주 계획. **본사는 보지 않는다**(본사는 lines의 그룹 합계만 보고 보낸다). 매장 수령 때 기기별 넣을 장수의 기본값으로 쓴다 |

매장 수령 처리: 기기별 넣은 장수를 적는다(기본값 = 기기별 발주 계획, 남으면 같은 가수 기기 중 빈 자리가 많은 기기). 그 가수를 넣은 기기가 없는 그룹은 그룹 재고로만 받는다. 저장하면 `franchise_machine_fills`(source `order`) + `franchise_stock` 증가 + `order.status = done`.

### 2.6.1 `supplier_payments` · `supplier_payment_orders` (포카 결제) — 새로 추가

본사가 포카에 낸 돈. 발주 하나만 따로 낼 수도, **여러 가맹점 발주를 한 번에** 낼 수도 있어서 발주 칸이 아니라 결제를 따로 둔다.

| 테이블 · 컬럼 | 타입 | 설명 |
|---|---|---|
| `supplier_payments.id` | uuid PK | 화면 번호 `SP-YYMMDD-NN` |
| `paid_on` | date | 결제일(미래 불가) |
| `amount` | int | 원 |
| `memo`, `created_by`, `created_at` | | |
| `supplier_payment_orders` | (`payment_id`, `order_id`) PK | 이 결제로 주문한 발주. **0개여도 된다**(한 달 합계만 볼 때) |

- 저장할 때 '체크한 포카에 주문하기 발주를 주문 완료로 같이 넘기기'(기본 켬)면 `prep_step confirmed → supplier`, 주문일 = 결제일.
- 발주 상세의 포카 주문 단계에도 '포카 결제 금액(이 발주만 따로 냈을 때)' 칸이 있다. 적으면 그 발주 하나만 묶은 결제가 생긴다.
- **한 달 합계(화면 위 숫자):** 가맹 발주 금액(그달 발주일 · 확인한 발주) − 포카 결제(그달 결제일) − 배송비(그달 출고일) = 이번 달 남은 돈. 결제한 달과 발주한 달이 어긋날 수 있는 단순 합계다.
- **발주별 이익(묶었을 때만):** 발주의 매입 몫 = 결제 금액 × 그 발주 금액 ÷ 묶은 발주 금액 합(그룹마다 단가가 달라 장수가 아니라 금액 비율). 이익 = 발주 금액 − 매입 몫 − 배송비. 발주 상세에 보인다.
- 세금 · 인건비 같은 회사 전체 순수익은 다루지 않는다(회계 쪽).

### 2.7 `franchise_stock_moves.reason` (추가된 값)

| 값 | 화면 표시 | 언제 |
|---|---|---|
| `order_in` | 발주 수령 | 매장 수령 처리 |
| `machine_in` | 기기 입고 | 기기 관리에서 직접 입고(−면 고침) |
| `machine_group_clear` | 기기 가수 변경 정리 | 기기 가수를 바꿔 남은 카드를 0으로 |
| `device_sale` / `device_sale_fix` | 기기 판매 / 수정 | 마감 저장 |
| `hq_in_fix` / `hq_sale_fix` / `hq_adjust` | 본사 수정 | 본사 매장 재고 화면 |

나머지 테이블(`franchise_groups`, `franchise_stock`, `franchise_sales_daily`, `franchise_settings`)은 12-04 문서 그대로다.

---

## 3. 상태값

**발주** (`franchise_orders.status` + 본사 전용 `prep_step`)

본사 화면은 아래 6단계 탭으로 나눠 보고, 탭 이름과 목록의 '할 일' 이름이 같다(2026-12-10). 가맹 화면은 4단계 그대로.

| status | prep_step | 본사 단계 탭 = 할 일 | 가맹 화면 | 다음으로 넘기는 버튼 |
|---|---|---|---|---|
| `requested` | | 발주 확인 | 발주 신청 | 확인(수량 고침 가능) / 반려 |
| `waiting` | `confirmed` | 포카 주문 대기 | 발주 대기 | 공급사 주문 완료(주문일 · 메모) |
| `waiting` | `supplier` | 본사 입고 대기 | 발주 대기 | 카드 도착 · 검수 완료: 그룹별 **가맹점 주문(보기) · 본사가 받은 장수(`receipt.arrived`) · 가맹점에 보낼 장수(`receipt.got`)**. 보낼 장수는 받은 장수(주문까지)로 자동 채움 |
| `waiting` | `received` | 송장 입력 대기 | 발주 대기 | 송장 입력 → 배송중. **입금 확인이 있어야 함** |
| `shipped` | | 배송중 | 배송중 | 매장이 기기별로 넣고 수령 처리 |
| `done` | | 수령 완료 | 매장 수령 완료 | |

버튼을 눌러 단계가 바뀌면 그 발주를 계속 열어 두고 탭만 새 단계로 옮긴다.
| `rejected` / `canceled` | | 반려 · 취소 | | 취소는 배송 전까지만 |

목업에는 그룹 5개 × 5장 예시 발주가 상태마다 하나씩 들어 있다(PO-xxxxxx-51 ~ 56).

**계정** (`account_status`): `pending` 첫 로그인 대기 → (새 비밀번호 저장) → `active`. `inactive`는 로그인 불가, 데이터는 남긴다.

---

## 4. 서버가 지켜야 하는 규칙

1. **로그인:** `pending`이면 초기 비밀번호로만 들어오고, 새 비밀번호를 정하기 전에는 다른 화면을 열 수 없다. `active`면 `pw_hash`로 확인. 새 비밀번호는 8자 이상, 초기와 달라야 한다.
2. **초기 비밀번호 발급:** 가맹 대표는 본사가, 매장 계정은 그 대표가 발급한다. 발급하면 `pending`으로 돌아가고, 초기 비밀번호는 발급한 사람 화면에 **한 번만** 보인다. 전달 방법(메일 · 문자)은 미정.
3. **멈춤:** 대표 계정이 `inactive`면 그 아래 매장 계정도 로그인할 수 없다.
4. **권한:** 본사는 전부. 대표는 `owner_id = 나`인 매장만. 매장 계정은 자기 매장만. 매번 서버가 확인한다.
5. 매장 계정도 자기 매장의 매출 · 판매가를 보고 고칠 수 있다(매일 재고조사를 하니까). **모든 매장 엑셀만 대표 전용.**
10. **아이디 규칙**: 영문 소문자 + 숫자만, 4~20자(`^[a-z0-9]{4,20}$`). 대문자 · 한글 · 기호 안 됨. 본사 아이디는 `admin`. 매장 아이디를 자동으로 만들 때는 `{대표 아이디에서 owner 뺀 앞부분}store{n}`(예: `bowner` → `bstore1`).
11. **연락처**: 국가 번호를 고르고 번호를 적는다(기본 한국 +82). 저장 값은 `"+82 10-1234-5678"` 한 문자열.
6. 재고 · 판매 계산은 서버가 한다(화면 숫자를 믿지 않는다). 재고는 0 아래로 내려가지 않는다(넘치면 0에서 멈추고 기록 메모에 '모자람'을 남긴다).
7. **기기가 있는 매장의 재고 = 그 그룹을 넣은 기기들의 지금 장수 합계**(2026-12-10). `franchise_stock`을 따로 더하고 빼지 않는다. 기기 장수는 `franchise_machine_days`(마지막 마감의 남은 장수) + 그 뒤 `franchise_machine_fills`로 계산한다. `franchise_stock`은 기기가 없는 예전 매장에만 쓴다. `franchise_stock_moves`는 기록(히스토리)으로만 남긴다.
8. 매일 남은 장수 입력은 **판매 입력 한 곳**에서만 받는다. 기기 관리의 하루 표는 보기 전용.
9. 본사 재고 수정은 기기 매장이면 **기기를 골라서** 고친다(그 기기의 입고에 ±로 들어간다).
7. '오늘'은 **매장 나라 시간** 기준(베트남 매장이면 UTC+7).

---

## 5. 만들지 않는 것 (예전 문서에 있지만 뺐다)

- 검수 때 **불량** 칸 (2026-12-10)
- **본사 재고와 교환**(특전 남김 · 본사 카드 대신 넣기) (2026-12-10, 수기 관리)
- 그룹 4개 묶음 발주 규칙, 매장별 취급 그룹 지정, 월 실사, 디자인별 출고 기록
- 넷플릭스식 PIN 프로필 (아이디 + 비밀번호로 바꿈)

## 6. 아직 정할 것

- 초기 비밀번호 전달 방법(메일 / 문자 / 카카오톡)과 유효 기간
- `franchise_machine_fills`를 별도 테이블로 둘지(권장), 하루 기록에 합쳐 둘지
- 매장 통화별 매출을 본사 화면에서 원화로 환산할지
