# 포토카드 DB 구조: 가맹·발주·계정 (2026-12-04)

> **2026-12-10: 최신 기준은 `photocard-franchise-handoff-2026-12-10.md`이다.** 계정(대표 · 매장 아이디 + 비밀번호), 기기별 재고 · 입고 · 마감, 기기별 발주가 그쪽에 있다. 불량 · 특전 교환(qty_defect, qty_keep, qty_sub, swap_memo)은 없앴다.

> **이름 통일(2026-12-07):** "입고"는 본사 앱 재고가 들어오는 일(본사 재고 입고 (앱용) 메뉴)에만 쓴다. 가맹 발주 카드가 본사에 오는 것은 "도착·검수", 가맹점이 받는 것은 "수령"이다. 본사 발주 목록의 상태 칸은 할 일로 적는다: 발주 확인하기 / 포카아이에 주문하기 / 카드 기다리는 중 / 송장 적고 보내기 / 배송중 / 매장 수령 완료. 저장하는 상태 값(`status`, `prep_step`)은 그대로다.

백엔드 개발자가 관리자 화면만 보고 추측하지 않도록, 가맹 쪽 화면이 쓰는 데이터를 테이블·컬럼·상태값·버튼 동작까지 적은 문서다.

- **범위:** 가맹점, 발주, 입금 확인, 매장 재고, 기기 판매(수량), 발주 설정, 관리자·가맹점 계정.
- **범위 밖:** 앱 쪽(가수·카드·상품·구매·배송)은 `plans/photocard-db-plan.md`가 기준이다. 이 문서는 그 위에 더하는 것만 적는다.
- **화면 위치:** `service/register/` (본사 관리자와 가맹점 화면이 한 곳에 있고, 우측 상단 `보기 전환`으로 바꿔 본다). 가맹 화면 코드는 `service/register/franchise.js`.
- **지금 상태:** 화면은 브라우저 저장소(localStorage)에만 저장하는 목업이다. 로그인·권한·서버 검증은 없다. 9장에 목업 데이터 이름과 테이블 대응표가 있다.
- **DB:** `photocard-db-plan.md`와 같이 Supabase(Postgres) 기준으로 적었다.

표기: `PK` 기본키 · `FK→` 참조 · `필수` NOT NULL · 금액은 정수(원 단위, 소수 없음).

---

## 1. 운영 구조 (먼저 읽기)

본사가 보는 돈의 흐름은 세 갈래이고, **서로 재고와 매출이 섞이지 않는다.**

| 갈래 | 내용 | 통화 | 재고 |
| --- | --- | --- | --- |
| 포토앱 | 고객이 앱에서 TP로 카드를 뽑음 | TP (원 1:1) | 본사 재고, 카드 디자인별 (`cards.stock`) |
| 가맹 발주 | 가맹점이 기기에 넣을 카드를 본사에 주문. 본사가 공급사(포카아이)에 **대신 주문**해서 보내 줌 | KRW (미확정, 8장) | 본사 재고를 쓰지 않음. 쌓아 두지도 않음 |
| 매장 기기 판매 | 가맹점 기기에서 팔린 것. 가맹점이 매일 **수량만** 입력(금액은 받지 않음, 2026-12-07) | — | 매장 재고, 그룹별 수량 |

꼭 알아야 하는 전제:

1. 가맹점은 **그룹(아이돌)별 장수만** 주문한다. 등급·디자인은 고르지 않는다. 본사도 디자인별로 기록하지 않고, 검수한 카드를 그룹별 장수로 보낸다(2026-12-07).
2. 가맹 발주는 앱 재고(`cards.stock`)를 **줄이지 않는다.** 본사 재고와 무관한 대행 주문이다.
3. 기기에는 카드를 포장 없이 뭉치로 넣는다. 매장 재고는 **그룹별 수량**으로만 센다(디자인별로 세지 않는다).
4. 앱 주문은 나라와 상관없이 **전부 본사가 발송**한다. 가맹점은 앱 주문 배송에 관여하지 않는다(2026-12-04 확정). 기획 명세의 `가맹점에 전달하기`, `배송 대행 수익`은 만들지 않는다.
5. 결제 기능은 없다. 가맹점이 시스템 밖에서 따로 송금하고, 본사가 통장을 보고 `입금 확인`만 기록한다.

### 발주 흐름 (2026-12-04 확정)

```text
가맹점: 발주 (그룹별 장수)                         → 발주 신청
   ↓  금액 = 장수 × 그룹 단가, 이때 정해짐
본사: 포카아이에 물건이 있는지 확인 → 확인 / 수량 수정 / 반려   → 발주 대기
   ↓
가맹점: 발주 금액을 따로 입금
본사: 금액이 맞는지 확인하고 입금일 기록        (발주 대기 중 언제든)
본사: 포카아이 주문 → 도착·검수(장수·불량) → 송장 적고 보내기   (발주 대기 안의 본사 진행)
   ↓  입금 확인이 있어야 넘어감
본사: 송장 입력, 발주 완료                          → 배송중
   ↓
가맹점: 받은 장수를 적고 수령 처리 (매장 재고 증가)  → 매장 수령 완료
```

- 입금 확인은 **배송중으로 바꾸는 조건**일 뿐이다. 입금 전에도 포카아이 주문·검수는 진행할 수 있다(입금 후에 주문하는 것은 운영 규칙으로 권장).
- 처리 주기: 지금은 들어올 때마다 처리. 매장이 늘면 주 1회 마감으로 바꾼다(`franchise_settings.order_day`).

---

## 2. 테이블 목록과 관계

| 테이블 | 한 줄 설명 |
| --- | --- |
| `profiles` (확장) | 로그인 계정. 슈퍼 관리자·운영 관리자·가맹점주·앱 사용자 |
| `franchises` | 가맹점(매장). 한 사람이 여러 개 가질 수 있음 |
| `franchise_groups` | 발주 그룹(아이돌). 가맹 전용 목록, 그룹별 단가와 발주 가능 여부 |
| `franchise_group_links` | 만들지 않는다(2026-12-07). 가맹점의 그룹 목록은 재고·발주에서 자동으로 정해진다 |
| `franchise_orders` | 발주 1건 |
| `franchise_order_lines` | 발주의 그룹별 수량·단가·본사 도착·출고·매장 수령 |
| `franchise_stock` | 매장 재고(가맹점 × 그룹 수량) |
| `franchise_stock_moves` | 매장 재고가 바뀐 기록(히스토리) |
| `franchise_sales_daily` | 기기 판매 수량(가맹점 × 날짜 × 그룹) |
| `franchise_settings` | 발주 설정(단일 행) |

```text
profiles ─< franchises ─< franchise_group_links >─ franchise_groups ─(선택)→ artists
franchises ─< franchise_orders ─< franchise_order_lines >─ franchise_groups
franchises ─< franchise_stock >─ franchise_groups
franchises ─< franchise_stock_moves
franchises ─< franchise_sales_daily
```

---

## 3. 테이블 상세

### 3.1 `profiles` (확장)

`photocard-db-plan.md`의 `profiles`에 아래를 더한다.

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `role` | text | 필수 | `super_admin` 슈퍼 관리자 · `admin` 운영 관리자 · `franchise` **가맹점(대표) 계정** · `user` 앱 사용자. 기존 `user/admin`에서 확장. 가맹 대표 계정. 매장 계정은 `franchises.login_id`(아래 계정 구조) |
| `must_change_pw` | boolean | | 초기 비밀번호로 만든 계정이면 true. 첫 로그인 때 새 비밀번호(+ 대표는 이름·연락처·이메일)를 넣어야 들어간다 |
| `login_id` | text, unique | 관리자·가맹점은 필수 | 슈퍼 관리자가 만들어 준다. 만든 뒤에는 수정 불가 |
| `name` | text | | 이름 |
| `phone` | text | | 연락처 |
| `email` | text | | 비밀번호 설정 링크를 받을 주소 후보. 링크를 이메일로 보낼지 문자·카카오톡으로 보낼지는 미정(8장) |
| `account_status` | text | 필수 | `pending` 첫 로그인 대기 · `active` 활성 · `inactive` 비활성 |
| `must_change_password` | boolean | 필수 | 아직 본인이 비밀번호를 정하지 않은 상태. 링크에서 비밀번호를 정하면 false로 |
| `last_login_at` | timestamptz | | 최종 접속 |

- **가맹점 회원가입 화면은 없다(2026-12-07 결정).** 가맹점은 본사와 계약한 곳만 생기므로, 가맹점주가 스스로 가입하지 않는다.
- **삭제한 내역(2026-12-07 추가, 앱·가맹 공통):** 관리자에서 지우는 것(행사, 판매 상품, 카드, 배너, 공지, 가수, 가맹 그룹, 가맹점)은 행을 바로 지우지 않고 `deleted_at`만 채운다. 관리자 "삭제한 내역" 화면에 모이고 언제든 되살릴 수 있다. 자동 삭제는 없다(매일 도는 작업 불필요). 그 화면에서 관리자가 다시 삭제를 눌러야 완전히 지운다(가맹점과 판매 상품은 지난 기록이 참조하므로 행은 남기고 `purged_at`만 채워 내역에서 뺀다). 주문·발주는 삭제가 없고 취소만 있다.
- 가맹점 삭제(2026-12-07 추가): 본사가 가맹점 관리에서 삭제한다. 행을 지우지 않고 `franchises.deleted_at`을 채운다(지난 발주·입금·판매 기록이 참조). 삭제된 가맹점은 로그인 불가, 목록·매장 재고·기기 판매에서 빠지고 지난 발주에는 "(삭제됨)"으로 보인다. 진행 중 발주(반려·취소·수령 완료가 아닌 것)가 있으면 삭제할 수 없다.
- 계정 추가: 본사가 가맹점 관리에서 아이디·이름·연락처·주소를 넣어 만든다 → `pending`. 가맹점주는 본사가 보낸 **비밀번호 설정 링크**에서 비밀번호만 정한다 → `active`.
- 비밀번호 설정 링크: 한 번만 쓸 수 있고 기한이 있다(기한은 개발팀이 정한다. 제안 24시간). 본사는 비밀번호를 알 수 없고, 비밀번호를 메신저로 전달하지 않는다.
- 비밀번호를 잊었을 때: 본사가 같은 링크를 다시 보낸다(`must_change_password = true`). 같은 비밀번호 설정 화면을 쓴다.
- 만들어야 하는 화면: **로그인**, **비밀번호 설정(링크로 여는 화면)** 두 개뿐이다. 주소·연락처 등 가맹점 정보는 본사가 가맹점 관리에서 고친다.
- 목업의 `비밀번호 설정 링크 보내기` 버튼은 보낸 때만 화면에 표시한다. 실제 발송은 서버에서 한다.
- `inactive`는 로그인 불가. 데이터는 지우지 않는다.

**계정 구조(2026-12-09 사용자 결정, 넷플릭스 PIN 방식을 바꿈).**

- 계약하면 **본사가 가맹 대표 아이디를 만들고 초기 비밀번호를 발급**한다. 본사는 로그인 주소 + 아이디 + 초기 비밀번호를 대표에게 알려 준다(메일로도 보낼 수 있다).
- 대표는 처음 로그인할 때 **새 비밀번호와 본인 정보(이름·연락처·이메일)**를 넣는다.
- **매장과 매장 아이디는 대표가 만든다.** 매장마다 아이디 + 초기 비밀번호를 발급해 매장에 알려 준다. 매장 계정은 처음 로그인할 때 새 비밀번호를 정하고, **자기 매장만** 본다.
- 발주는 매장 계정이 직접 하거나, 대표가 매장을 골라 대신 한다. 매장이 2곳 이상이면 대표에게 '내 매장 전체' 표가 생긴다.
- 비밀번호를 잊으면: 대표 → 본사가 초기 비밀번호를 새로 발급, 매장 → 대표가 새로 발급. 대표 계정을 멈추면 그 아래 매장 계정도 로그인할 수 없다.
- 계약 기기 수는 본사와 대표가 고칠 수 있다(4대 단위). 판매가 · 매출은 대표만 본다.
- **권한 확인은 서버가 한다.** `/store/*`는 세션 계정이 볼 수 있는 매장인지(대표면 `owner_id = 나`, 매장 계정이면 그 매장) 매번 확인한다.
- 계약 기기는 매장마다, 4대 단위. 가맹점 목록의 '그룹 수' 칸은 뺐다.

### 3.2 `franchises`

| 컬럼 | 타입 | 필수 | 설명 · 예시 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `owner_id` | uuid FK→profiles | 필수 | **가맹 대표** 계정. 한 대표가 여러 매장을 가질 수 있다 |
| `name` | text | 필수 | `하노이점` |
| `country` | text | 필수 | ISO 국가 코드. `VN`. 매장은 지금 베트남만이지만 주소는 **해외 입력 기준**으로 받는다(국내일 수도 있음) |
| `province` | text | | 주 / 도 / 성 |
| `city` | text | 필수 | 시 / 군 / 구. `Ha Noi` |
| `address` | text | 필수 | 주소 1(번지, 도로명). `12 Hang Bai, Hoan Kiem`. 해외는 영문 |
| `address_detail` | text | | 주소 2(건물, 층, 호수) |
| `postcode` | text | | 우편번호. 없는 나라가 있어 필수 아님 |
| `device_count` | int | 필수, 기본 0 | **계약 기기 수**(2026-12-09). **4대 단위**(0, 4, 8, …)만 허용(서버에서 `device_count % 4 = 0` 검사). 본사 가맹점 목록·상세와 가맹점 대시보드에 보인다. 발주 규칙에는 쓰지 않는다 |
| `status` | text | 필수 | `active` · `inactive` (계정 상태와 별개로 매장 단위 운영 여부) |
| `login_id`, `pw_hash` | text | | 매장 계정(대표가 만든다). 없으면 매장 계정 없이 대표만 쓴다 |
| `account_status` | text | | `pending` 첫 로그인 대기 · `active` · `inactive` 멈춤 |
| `stock_updated_at` | timestamptz | | 매장 재고 마지막 수정 시각(목록의 `마지막 수정`) |
| `created_at`, `updated_at` | timestamptz | 필수 | 등록일 |

> 목업은 가맹점 한 줄에 아이디·이름·연락처·계정 상태를 같이 들고 있다. DB에서는 계정 정보는 `profiles`, 매장 정보는 `franchises`로 나눈다. 가맹점 관리 목록은 **가맹점 단위**로 한 줄씩 보여 준다.

### 3.3 `franchise_groups` (발주 그룹)

앱의 `artists`와 **별도 목록**이다. 포카아이가 주문 가능하다고 알려 준 그룹만 발주할 수 있게 한다.

| 컬럼 | 타입 | 필수 | 설명 · 예시 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `name_ko` | text | 필수 | `방탄소년단` |
| `image_path` | text | | 가맹점 발주 화면의 그룹 사진 |
| `unit_price` | int | 필수 | 1장 공급 단가. 예: BTS 9000, 블랙핑크 8000, 코르티스 12000, 트와이스 8000, 세븐틴 8000 |
| `orderable` | boolean | 필수 | 지금 발주 가능한지 |
| `checked_on` | date | | 공급 가능 여부를 마지막으로 바꾼 날. 서버가 자동으로 채운다. 화면에는 보이지 않는다(2026-12-07에 칸을 뺐다) |
| `app_artist_id` | FK→artists | | **만들지 않아도 된다(2026-12-07).** 관리자에서 연결 칸을 뺐다. 그룹 사진은 `image`로 직접 올린다 |
| `sort`, `deleted_at` | | | |

### 3.4 `franchise_group_links` — 만들지 않는다

2026-12-07 결정: 본사가 가맹점별 취급 그룹을 체크하지 않는다. 발주 가능한(`orderable`) 그룹은 어느 가맹점이든 발주할 수 있다. 가맹점의 그룹 목록 = `franchise_stock`에 행이 있는 그룹 + 반려·취소가 아닌 발주에 담긴 그룹. 그래서 새 그룹을 발주하면 재고 현황에 "아직 없음"으로 바로 생기고, 받은 적 없이 반려·취소되면 사라진다. `franchise_stock`에 행이 없는 그룹은 품절이 아니라 "아직 없음"이며 품절·부족 경고에서 뺀다. 아래 표는 예전 설계라 참고만 한다.

(예전 설계) `franchise_group_links`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `franchise_id` | FK→franchises | 필수 | |
| `group_id` | FK→franchise_groups | 필수 | PK = (franchise_id, group_id) |

가맹점 발주 화면에는 **이 가맹점이 취급하고 + `orderable`인 그룹**만 나온다.

### 3.5 `franchise_orders`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `order_no` | text, unique | 필수 | 화면 표시용. `PO-YYMMDD-NN` (그날의 순번). 서버에서 발급 |
| `franchise_id` | FK→franchises | 필수 | |
| `status` | text | 필수 | 4장. `requested` · `waiting` · `shipped` · `done` · `rejected` · `canceled` |
| `prep_step` | text | | `status = waiting`일 때만. `confirmed` → `supplier` → `received` |
| `total_amount` | int | 필수 | 선결제 금액 = Σ(주문 장수 × 단가). 발주 때 정해지고, 본사가 수량을 고쳐 확인하면 다시 계산. **그 뒤로는 바뀌지 않는다** |
| `currency` | text | 필수 | `KRW` (미확정) |
| `requested_at` | timestamptz | 필수 | 발주일 |
| `requested_by` | FK→profiles | 필수 | |
| `confirmed_at`, `confirmed_by` | | | 본사 확인 |
| `paid_on` | date | | 입금 확인한 날. 비어 있으면 미입금 |
| `split_root_id` | FK→franchise_orders | | **나눠 보내기(부분 배송).** 한 발주를 먼저 보낼 것과 나중에 보낼 것으로 나누면 같은 묶음의 발주가 모두 이 값을 갖는다(첫 발주는 자기 id). 나눈 발주 번호는 `원래번호-2`, `-3`. 비어 있으면 나누지 않은 발주 |
| `canceled_on`, `canceled_by`, `cancel_reason`, `canceled_from` | date, text, text, text | | 배송 전 취소. `canceled_by`는 `store` 가맹점 · `hq` 본사. `canceled_from`은 취소 직전 상태 |
| `refunded_on` | date | | 입금 확인된 발주를 취소했을 때 본사가 돌려준 날. `status = canceled`이고 `paid_on`이 있는데 이 값이 비어 있으면 '환불 필요' |
| `billing` | text | 필수 | 청구 방식. `prepay` 선결제(금액 = 주문 장수 × 단가, 입금 확인 후 배송중) · `shipped` 선결제 전환(2026-12-04) 전에 이미 보낸 발주(금액 = 실제 보낸 수량 × 단가, 월 정산으로 처리돼 `paid_on`이 비어 있음). 새 발주는 모두 `prepay` |
| `paid_memo` | text | | 입금자명, 송금 방법 |
| `paid_checked_by` | FK→profiles | | 입금을 확인한 관리자 |
| `supplier_ordered_at` | timestamptz | | 포카아이에 주문한 날 |
| `supplier_memo` | text | | 담당자, 도착 예정일 |
| `received_at` | timestamptz | | 본사 도착·검수 완료 |
| `ship_receiver`, `ship_phone`, `ship_country`, `ship_city`, `ship_address` | text | 필수 | **배송지 스냅샷.** 기본값은 가입 주소(점주 이름·연락처 + 가맹점 주소). 가맹점이 발주 화면의 `변경`으로 그 발주만 다른 곳으로 바꿀 수 있다. 발주할 때 값을 복사해 두므로 가맹점 정보가 나중에 바뀌어도 그대로. 연락처는 국가번호 포함 |
| `ship_province`, `ship_address_detail`, `ship_postcode` | text | | 〃 (선택) |
| `carrier` | text | | 배송회사 (EMS, DHL …) |
| `tracking` | text | | 송장번호. 배송중으로 바꿀 때 필수 |
| `ship_cost` | int | | 본사→매장 국제 배송비. **본사 부담**, 가맹점에 청구하지 않고 기록만 |
| `shipped_at` | timestamptz | | 출고일 |
| `done_at` | timestamptz | | 가맹점 수령 처리 시각 |
| `diff_checked_at`, `diff_checked_by` | | | 수령 차이(보낸 장수 ≠ 받은 장수)를 본사가 확인함 |
| `reject_reason` | text | | 반려 사유 |
| `memo` | text | | 관리자 메모 |
| `created_at`, `updated_at` | | 필수 | |

화면에 보이는 계산값(저장하지 않음):

- **차액** = `total_amount` − Σ(`qty_shipped` × `unit_price`). 덜 보냈을 때만 0보다 크다. 처리 방식은 아래 "부족분 처리"로 본사가 고른다.
- **수령 차이** = Σ`qty_shipped` − Σ`qty_store_received`.
- **그룹 묶음 규칙은 없앴다(2026-12-09 사용자 결정).** 기기 4대에 같은 그룹을 여러 칸 넣을 수도, 4그룹을 다 넣을 수도 있어서 4개 단위로 묶을 이유가 없다. 가맹점은 필요한 그룹을 몇 개든 골라 장수만 적는다. `group_pack`은 만들지 않는다. 아래는 예전 규칙이다. (2026-12-07:) 매장 기기는 그룹 칸이 4개라, 발주 한 건에 담는 그룹 수는 설정값 `group_pack`(기본 4)의 배수여야 한다(4, 8, …). 장수는 그룹마다 자유. 0이면 제한 없음. 가맹점 발주 넣기에서만 검사하고, 본사가 확인 때 수량을 고치거나 나눠 보내는 것은 막지 않는다.
- **부족분 처리(2026-12-07 추가):** 차액이나 수령 차이가 있는 발주는 본사가 어떻게 처리했는지 적어야 끝난다. `franchise_orders`에 `settle_how`(`refund` 환불 / `reship` 추가 발송 / `credit` 다음 발주에서 차감 / `none` 처리 없이 종료), `settle_on`(date), `settle_amount`(환불·차감 금액), `settle_qty`·`settle_tracking`(추가 발송 장수·송장), `settle_memo`를 둔다. 비어 있으면 본사 대시보드 "부족분 처리 필요"에 뜨고, 가맹점 발주 상세에는 처리 결과가 보인다. 추가 발송한 카드는 매장이 받으면 본사가 매장 재고 수정(추가)으로 올린다(목업 기준. 추가 발송을 별도 수령 처리로 만들지는 미정). 차감(`credit`)은 기록만 하고 다음 발주 금액을 자동으로 줄이지 않는다.

### 3.6 `franchise_order_lines`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `order_id` | FK→franchise_orders | 필수 | PK = (order_id, group_id) |
| `group_id` | FK→franchise_groups | 필수 | |
| `qty` | int | 필수 | 주문 장수. 본사가 확인할 때 고칠 수 있다(0이면 줄 삭제) |
| `unit_price` | int | 필수 | **스냅샷.** 확인 시점의 그룹 단가를 복사. 나중에 단가를 바꿔도 지난 발주는 그대로 |
| `qty_received` | int | | 포카아이에서 본사가 받은 장수 |
| `qty_defect` | int | | 그중 불량. `qty_received` 이하 |
| `qty_keep` | int | | 특전 교환: 본사(앱용 재고)에 남긴 특전 장수. 기본 0. `qty_received − qty_defect` 이하 |
| `qty_sub` | int | | 특전 교환: 대신 넣은 본사 앱 재고 카드 장수. 기본 0 |
| `qty_shipped` | int | | 가맹점에 보낸 장수 = `qty_received − qty_defect − qty_keep + qty_sub` |

**특전 교환(2026-12-07 추가):** 포카아이에서 온 카드에 특전이 섞여 있으면 본사가 특전을 앱용 재고로 남기고, 본사 일반 카드를 대신 넣어 보낼 수 있다. 검수 단계에서 그룹별 `qty_keep`, `qty_sub`와 발주의 `swap_memo`(text)만 적는다. 교환 내용은 본사 발주 상세에만 보이고, 가맹점에는 그룹별 보낸 장수만 보인다. 가맹 카드와 앱 재고가 이어지는 곳은 이 교환 하나뿐이다. **앱 재고는 목업에서 자동으로 바뀌지 않는다:** 남긴 특전은 본사 재고 입고 (앱용)로 스캔해 올리고, 대신 넣은 카드는 카드관리에서 재고를 줄인다. 실제 구현에서 이 둘을 교환 확정과 한 번에 묶을지는 개발팀과 정한다(미정).
| `qty_store_received` | int | | 가맹점이 수령 처리 때 적은 받은 장수 |

### 3.7 `franchise_order_ship_cards` — 만들지 않는다

2026-12-07 결정으로 뺐다. 가맹 발주 카드는 **그룹별 장수만** 다룬다: 본사는 도착한 카드를 그룹별로 세고 불량만 빼서(스캔·디자인 분류 없음) 송장을 적어 보낸다. 어떤 디자인을 몇 장 넣었는지는 기록하지 않는다. 번호(3.7)는 다른 절 번호가 밀리지 않게 남겨 둔다.

### 3.8 `franchise_stock`

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `franchise_id` | FK→franchises | 필수 | PK = (franchise_id, group_id) |
| `group_id` | FK→franchise_groups | 필수 | |
| `qty` | int | 필수, 0 이상 | 지금 매장에 있는 장수. **마이너스 불가** |

직접 UPDATE하지 않는다. 항상 `franchise_stock_moves`에 한 줄을 넣으면서 같이 바꾼다(한 트랜잭션).

### 3.9 `franchise_stock_moves` (재고 히스토리)

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `id` | uuid PK | 필수 | |
| `franchise_id`, `group_id` | FK | 필수 | |
| `delta` | int | 필수 | +수령 / −판매 |
| `qty_after` | int | 필수 | 반영 뒤 재고 |
| `reason` | text | 필수 | 아래 표 |
| `ref` | text | | 관련 발주번호, 판매 날짜 등 |
| `memo` | text | | |
| `created_by` | FK→profiles | 필수 | |
| `created_at` | timestamptz | 필수 | |

| `reason` | 화면 표시 | 누가 | 언제 |
| --- | --- | --- | --- |
| `order_in` | 발주 수령 | 가맹점 | 발주 수령 처리 |
| `device_sale` | 기기 판매 | 가맹점 | 그날 매출을 처음 저장 |
| `device_sale_fix` | 기기 판매 수정 | 가맹점 | 같은 날 매출을 다시 저장(차이만 반영) |
| `hq_in_fix` | 본사 수정 (+) | 본사 | 매장 재고 화면에서 직접 고침 |
| `hq_sale_fix` | 판매 수정 | 본사 | 〃 |
| `hq_adjust` | 본사 조정 | 본사 | 〃 (가맹점이 실제 장수와 다르다고 알려 왔을 때) |

### 3.10 `franchise_sales_daily` (기기 판매 수량)

> 2026-12-07 결정: 매출 금액(VND)은 받지 않는다. 가맹점은 그룹별 **판매 수량만** 입력한다. `amount_vnd` 컬럼과 참고 환율은 만들지 않는다. 화면 이름도 기기 매출 → 기기 판매, 매출 입력 → 판매 입력으로 바꿨다.

| 컬럼 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `franchise_id` | FK→franchises | 필수 | PK = (franchise_id, sale_date, group_id) |
| `sale_date` | date | 필수 | 판매 일자. 미래 날짜 불가 |
| `group_id` | FK→franchise_groups | 필수 | |
| `qty` | int | 필수, 0 이상 | 그날 그 그룹이 팔린 장수 |
| `entered_by` | FK→profiles | 필수 | |
| `entered_at` | timestamptz | 필수 | 마지막 저장 시각 |

- 한 날짜를 저장하면 그 가맹점이 취급하는 **모든 그룹**의 행이 생긴다(안 팔린 그룹은 0). 그 날짜에 행이 하나도 없으면 `미입력`이다.

### 3.11 `franchise_stock_counts`, `franchise_stock_count_lines` — 만들지 않는다

2026-12-07 결정으로 월 실사를 뺐다. 매장 재고 숫자가 실제와 다르면 가맹점이 본사에 알리고, 본사가 매장 재고 화면의 `재고 수정`으로 고친다(`hq_adjust`). 번호(3.11)는 다른 절 번호가 밀리지 않게 남겨 둔다.

### 3.12 `franchise_settings` (단일 행)

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `default_unit_price` | int | 새 그룹을 추가할 때 처음 들어가는 단가. 8000 |
| `order_day` | smallint | 발주 처리 방식. `0` 들어올 때마다 · `1`(월)~`7`(일) 주 1회 그 요일 마감 |
| `low_stock_qty` | int | 재고 부족 기준. 지금 20(화면에 상수로 들어 있음). 명세는 30 → 8장 |

---

## 4. 상태값

### 발주 `franchise_orders.status` + `prep_step`

화면에 보이는 단계는 4개다. 발주 대기 안의 진행(`prep_step`)은 **본사 화면에만** 보인다.

| `status` | `prep_step` | 본사 화면 | 가맹점 화면 | 목업 저장값 |
| --- | --- | --- | --- | --- |
| `requested` | — | 발주 신청 | 발주 신청 | `requested` |
| `waiting` | `confirmed` | 발주 대기 · 포카아이 주문 전 | 발주 대기 | `confirmed` |
| `waiting` | `supplier` | 발주 대기 · 카드 오는 중 | 발주 대기 | `supplier` |
| `waiting` | `received` | 발주 대기 · 출고 준비 | 발주 대기 | `received` |
| `shipped` | — | 배송중 | 배송중 | `shipped` |
| `done` | — | 매장 수령 완료 | 수령 완료 | `done` |
| `rejected` | — | 반려 | 반려 | `rejected` |
| `canceled` | — | 취소 | 취소 | `canceled` (배송 전에 가맹점·본사가 취소. 목록에서는 `반려·취소` 보기에 같이 나온다) |

`미입금` 표시는 상태가 아니다. `status = waiting`이고 `paid_on`이 비어 있으면 붙인다.

허용되는 이동(이 밖의 이동은 서버에서 막는다):

```text
requested ──확인──▶ waiting/confirmed ──공급사 주문 완료──▶ waiting/supplier
    │                                                              │
    └──반려──▶ rejected                              카드 도착·검수 완료 ▼
                                                           waiting/received
                                                                   │ 발주 완료 (입금 확인 + 송장)
                                                                   ▼
                                              done ◀──가맹점 수령 처리── shipped
```

- 되돌리기는 없다. 잘못 넘겼을 때의 되돌리기 규칙은 미정(8장).
- `입금 확인`과 `입금 확인 취소`는 `status = waiting`인 동안만 가능하다.

### 그 밖

| 대상 | 값 |
| --- | --- |
| `profiles.account_status` | `pending` 첫 로그인 대기 · `active` 활성 · `inactive` 비활성 |
| `franchises.status` | `active` · `inactive` |
| 매장 재고 표시 | 0장 = 품절 · `low_stock_qty` 미만 = 빨간색(재고 부족) |

---

## 5. 화면 ↔ DB 연결 (본사 관리자)

### 가맹점 관리 (`fr-stores`)

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 목록: 가맹점명, 아이디, 이름, 연락처, 주소, 기기 대수, 그룹 수, 상태, 등록일, 최종 접속 | 읽기: `franchises` + `profiles`(owner) + 그룹 수(위 3.4 규칙으로 계산) |
| `가맹점 추가` | 쓰기: `profiles`(role=franchise, pending) + `franchises`. 그 뒤 비밀번호 설정 링크를 보낸다(3.1) |
| 상세 수정(가맹점명, 이름, 연락처, 이메일, 국가, 주/도, 시, 우편번호, 주소 1·2, 기기 대수, 상태) | 쓰기: `franchises`, `profiles`. 아이디는 첫 로그인 뒤 수정 불가 |
| 취급 아이돌 그룹 (보기만) | 읽기: 3.4 규칙으로 계산. 체크박스 없음 |
| `비밀번호 설정 링크 보내기` | 쓰기: 일회용 링크 발급, `must_change_password = true`. 임시 비밀번호는 만들지 않는다(3.1) |
| 목록 엑셀 | 읽기만 |

### 발주 관리 > 발주 목록 (`fr-orders`)

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 단계 탭 숫자(발주 신청·발주 대기·배송중·매장 수령 완료·전체·반려), 가맹점 필터 | 읽기: `franchise_orders`를 `status`로 묶어 셈 |
| 목록: 발주번호, 가맹점, 그룹별 수량, 장수, 금액, 발주일, 상태(+본사 진행, 미입금) | 읽기: `franchise_orders` + `franchise_order_lines` |
| `발주 확인` (발주 신청) | 쓰기: 줄 수량 수정(0은 삭제) → `unit_price` 스냅샷 → `total_amount` 재계산 → `status=waiting`, `prep_step=confirmed`, `confirmed_at/by` |
| `반려` | 쓰기: `status=rejected`, `reject_reason` |
| `발주 취소` (발주 신청·발주 대기에서, 한 번 더 확인) | 쓰기: `status=canceled`, `canceled_on`, `canceled_by`, `cancel_reason`, `canceled_from` |
| `환불 완료로 표시` (입금된 취소 발주) | 쓰기: `refunded_on` |
| `나눠 보내기` → `이대로 나누기` (포카아이 주문 전·카드 오는 중) | 쓰기: 원래 발주의 줄 수량·`total` 줄임 + 나머지로 새 발주 생성, 둘 다 `split_root_id` |
| `입금 확인` (발주 대기 중 언제든) | 쓰기: `paid_on`, `paid_memo`, `paid_checked_by` |
| `입금 확인 취소` | 쓰기: `paid_on`, `paid_memo` 비움 |
| `공급사 주문 완료` | 쓰기: `prep_step=supplier`, `supplier_ordered_at`, `supplier_memo` |
| `카드 도착·검수 완료` | 쓰기: 줄마다 `qty_received`, `qty_defect`, (교환이 있으면) `qty_keep`, `qty_sub`, 발주의 `swap_memo` → `prep_step=received`, `received_at` |
| `발주 완료 (배송중으로)` | 조건: `paid_on` 있음 + 송장번호 있음. 쓰기: `carrier`, `tracking`, `ship_cost`, 줄마다 `qty_shipped`, `status=shipped`, `shipped_at` |
| 수령 차이 `확인함으로 표시` | 쓰기: `diff_checked_at/by` |
| `포카아이 주문 목록` 엑셀 | 읽기: `prep_step=confirmed`인 발주를 그룹별로 합산 |
| `목록 엑셀` | 읽기: 지금 보이는 목록(발주 시트 + 그룹별 시트) |

### 발주 관리 > 입금 내역

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 발주 월 선택, 목록: 발주번호, 가맹점, 발주일, 금액, 입금(입금일·메모 또는 미입금), 차액, 상태 | 읽기: 그 달에 **발주한**(`requested_at`) 발주 중 `requested`·`rejected`·`canceled`를 뺀 것 |
| 합계: 입금 합계, 미입금 합계, 차액 합계 | 계산 |
| `입금 내역 엑셀` | 읽기만 |

> 선결제로 바뀌면서 예전의 `월 정산`(그 달 출고분을 청구)은 없앴다. `settlements` 테이블은 만들지 않는다.

### 매장 재고 (`fr-stock`)

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 가맹점 × 그룹 표, 총 보유, 마지막 수정 | 읽기: `franchise_stock`, `franchises.stock_updated_at` |
| 매장 상세: 재고 수정(추가 / 판매 / 조정, 그룹, 수량, 메모) | 쓰기: `franchise_stock` + `franchise_stock_moves`(`hq_in_fix` / `hq_sale_fix` / `hq_adjust`). **본사 관리자만** |
| 히스토리 | 읽기: `franchise_stock_moves` 최근 30건 |

### 기기 판매 (`fr-sales`)

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 월·가맹점 선택, 날짜별 판매 장수, 미입력 표시 | 읽기: `franchise_sales_daily`. 행이 없는 날짜는 미입력 |
| 날짜 상세(그룹별 판매 수량) | 읽기만. 본사는 판매 수량을 고치지 않는다 |
| 엑셀 | 읽기만 |

### 발주 설정 (`fr-supply`)

| 화면 | 읽기 / 쓰기 |
| --- | --- |
| 그룹 목록(보기 전용, 2026-12-09): 사진, 이름, 1장 단가, 발주 받기 스위치. 줄을 누르면 그 그룹의 이름·단가·사진을 고친다(바로 저장) | 읽기·쓰기: `franchise_groups` |
| `+ 그룹 추가` / 빼기 | 쓰기: `franchise_groups` 새 행. 이름·단가 필수, 같은 이름 금지, 처음엔 발주 받기 꺼짐 / 빼기는 발주 기록이 없을 때만, `deleted_at`으로 숨기고 삭제한 내역에 남긴다 |
| 발주 처리 방식 | 쓰기: `franchise_settings.order_day` |
| (없음) | 기기 칸 수·새 그룹 기본 단가 칸은 화면에서 뺐다(2026-12-09). 발주 규칙은 처리 방식 하나 |

### 대시보드의 가맹 블록 (`dash`)

읽기만: 발주 신청 건수 · 입금 대기(`waiting`이고 `paid_on` 없음) · 포카아이 주문 대기(`prep_step=confirmed`) · 출고 대기(`prep_step=received`) · 이번 달 가맹 발주 금액(이번 달 출고분의 `total_amount` 합) · 이번 달 기기 판매 장수 · 어제 판매 미입력 매장 · 확인 안 한 수령 차이 · 실사 확인 대기.

2026-12-09 결정: 매장 품절·재고 부족은 본사 대시보드에 띄우지 않는다. 발주는 가맹점이 자기 재고를 보고 알아서 한다. 대신 그룹 재고가 `low_stock_qty` 미만으로 내려가거나 0장이 되면 **가맹점에 메일·문자로 알림**을 보낸다(서버 작업). 같은 그룹에 하루 한 번만 보내고, 다시 기준 이상이 됐다가 내려가면 또 보낸다. 가맹점 대시보드(`my-dash`)의 부족·품절 표시는 그대로 둔다. 매장 재고 화면(`fr-stock`)의 부족 빨간색 표시도 그대로다.

---

## 6. 화면 ↔ DB 연결 (가맹점)

가맹점 계정은 **자기 가맹점 데이터만** 본다. 가맹점 화면도 한국어 하나다(2026-12-07 결정, 언어 선택 없음).

| 화면 | 읽기 | 쓰기 |
| --- | --- | --- |
| 대시보드 (`my-dash`) | 매장 보유 합계, 재고 부족·품절 그룹, 진행 중 발주, 배송중 발주, 오늘·어제 판매 입력 여부 | 없음 |
| 발주하기 (`my-order`) | 취급 + 발주 가능한 그룹, 그룹별 매장 보유·단가, 배송지(가입 주소가 기본으로 보이고 `변경` 버튼으로 수정, `가입 주소로 되돌리기`), 최근 발주 5건, 마감 요일 안내(`order_day`) | `확인`: `franchise_orders`(status=requested, order_no 발급, `total_amount`, 배송지 스냅샷. 받는 사람·연락처·국가·시·주소 1은 필수) + `franchise_order_lines`(단가 스냅샷) |
| 배송 관리 (`my-ship`) | 내 발주 목록·상세: 금액, 입금 확인 여부, 송장, 출고일, 그룹별 주문·보냄·받음 | `수령 처리`(배송중일 때만): 줄마다 `qty_store_received` → 받은 장수만큼 `franchise_stock` 증가 + `order_in` 히스토리 → `status=done`, `done_at` |
| 재고 현황 (`my-stock`) | 그룹별 보유, 히스토리 최근 50건 | 없음. 재고 수치는 직접 못 고친다 |
| 판매 입력 (`my-sales`) | 날짜별 입력 여부, 그날 그룹별 판매 수량 | `저장`: `franchise_sales_daily` upsert + 이전 값과의 **차이만큼** 재고 차감(`device_sale` / `device_sale_fix`). 재고보다 많이 팔 수 없다 |

가맹점에 **보여 주지 않는 것:** 포카아이 주문·검수 단계, 본사 도착·불량 장수, 본사 배송비, 다른 가맹점.

---

## 7. 서버에서 지켜야 하는 규칙

1. **권한(RLS).**
   - `franchise`: `franchises.owner_id = 나`인 가맹점의 발주·재고·판매 수량만 읽고, 6장의 쓰기만 가능.
   - `admin` / `super_admin`: 가맹 테이블 전체. 계정 생성·비활성화·비밀번호 초기화는 `super_admin`만(운영 관리자와의 차이는 미정, 8장).
2. **재고는 한 트랜잭션.** `franchise_stock` 변경과 `franchise_stock_moves` 추가를 같이 한다. 결과가 0 미만이면 전체 취소.
3. **수령 처리는 한 번만.** `status = shipped`일 때만 되고, 재고 증가·히스토리·상태 변경을 한 트랜잭션으로. 두 번 눌러도 재고가 두 번 늘면 안 된다.
4. **판매 저장은 차이만 반영.** 같은 날짜를 다시 저장하면 이전 수량과의 차이만 재고에 반영한다.
5. **단가 스냅샷.** `franchise_order_lines.unit_price`는 확인 시점 값. 그룹 단가를 바꿔도 지난 발주 금액은 그대로.
6. **선결제 금액 고정.** `total_amount`는 본사 확인 뒤 바뀌지 않는다. 덜 보낸 차액은 계산해서 보여 준다.
0. **취소는 배송 전까지만.** `status`가 `requested` 또는 `waiting`일 때만 `canceled`로 바꿀 수 있다. 가맹점과 본사 둘 다 할 수 있다. `shipped`부터는 거절한다(화면이 낡았을 수 있으니 서버에서 다시 확인). 입금 확인된 발주를 취소하면 본사 대시보드에 '취소 발주 환불'로 뜨고, 본사가 돌려준 뒤 `refunded_on`을 적는다. 취소한 발주는 입금 내역 합계에서 빠진다. 포카아이에 이미 주문한 뒤(`prep_step`이 `supplier`·`received`)의 취소는 화면에서 경고만 하고 막지 않는다.
0. **나눠 보내기.** `waiting`이고 `prep_step`이 `confirmed` 또는 `supplier`일 때만 나눌 수 있다(본사 도착 수량을 적은 뒤에는 막는다). 그룹별로 '먼저 보낼 장수'를 받아 원래 발주의 줄을 줄이고, 나머지 줄로 새 발주를 만든다. 두 발주의 `total` 합은 나누기 전과 같아야 한다. 새 발주는 배송지·입금·발주일·단계를 그대로 물려받고, 이후 입고·배송·매장 입고·취소는 각각 따로 한다. 입금 확인과 취소는 같은 묶음(`split_root_id`)의 발주 대기 건에 같이 적용한다. 발주번호 순번(`-01`, `-02`)을 셀 때 나눈 발주는 세지 않는다.
0. **기존 발주를 옮길 때 금액·입금일·배송지를 새로 만들지 않는다.** 전환 전에 보낸 발주는 `billing = shipped`로 두고 그때 청구액(`total`)을 그대로 옮긴다. 입금일을 발주 확인일로 채우거나 금액을 주문 장수로 다시 계산하면, 8장만 보내 8장분을 청구한 주문이 10장분 입금 + 2장분 차액으로 잘못 집계된다. 차액(덜 보낸 만큼 다음 발주에서 차감)과 입금 내역은 `prepay` 발주에만 적용한다. 배송지 스냅샷이 없는 옛 발주는 옮기는 시점의 가입 주소를 한 번 복사해 고정하고, 조회할 때 가맹점 현재 주소를 읽지 않는다.
7. **배송중 전환 조건.** `paid_on` 있음 + `tracking` 있음.
8. **앱 재고와 분리.** 가맹 발주의 어떤 단계도 `cards.stock`을 바꾸지 않는다.
9. **발주번호.** `PO-YYMMDD-NN`은 서버에서 발급하고 겹치지 않게 한다.
10. **기록 보존.** 발주·재고 히스토리·매출은 지우지 않는다. 가맹점·그룹은 `inactive` / `deleted_at`으로 숨긴다.
11. **엑셀.** 목록마다 엑셀 내려받기가 있다. 화면에 지금 보이는 필터 그대로 내려받는다.

---

## 8. 아직 정해지지 않은 것

기획 명세(`관리자 기능명세_26.12.03.xlsx`)는 메뉴·항목 목록이고 동작 규칙은 거의 없다. 아래는 기획자 확인이 필요하다. 괄호는 지금 화면이 따르는 값이다.

| # | 항목 | 지금 화면 |
| --- | --- | --- |
| 1 | 발주 단가·금액의 통화 | KRW |
| 2 | 재고 부족 기준: 명세는 30장, 이전 결정은 20장 | **30장 미만으로 확정(2026-12-09)**. 본사 앱 상품 경고는 상품(가수별 일반·레어) 재고 0장일 때만 |
| 3 | 가맹점이 재고를 직접 고칠 수 있는지: 명세는 가맹점 상세에 판매/입고 버튼 | 본사만 수정. 가맹점은 판매 입력·수령 처리로만 바뀜 |
| 4 | 매장 매출을 등급별로 보는지: 명세의 매출 상세에 `등급`이 있음 | 그룹별 수량만(기기가 등급을 구분하지 못함) |
| 6 | 입금 뒤 덜 보낸 차액: 환불인지, 다음 발주 차감인지 | 차감이라고 표시만 함. 차감을 자동으로 적용하는 기능은 없음 |
| 7 | 최소 발주 수량·주문 단위, 입금 기한, 취소 기준 | 없음 |
| 8 | 잘못 넘긴 단계를 되돌릴 수 있는지 | 입금 확인만 취소 가능 |
| 8-1 | 발주한 뒤 배송지를 고칠 수 있는지(누가, 언제까지) | 고칠 수 없음. 발주할 때 넣은 값 그대로 |
| 9 | 비밀번호 설정 링크를 무엇으로 보낼지(이메일 / 문자 / 카카오톡). 이메일이면 계정에 이메일이 필수가 된다 | 가맹점 상세에 이메일 칸만 있음 |
| 9-1 | 매장 재고 부족 알림을 메일로 보낼지 문자로 보낼지(둘 다인지), 받는 번호·주소는 가맹점 계정 것을 쓰는지 | 알림 없음(서버 전) |
| 10 | 슈퍼 관리자와 운영 관리자의 권한 차이 | 구분 없음(로그인 자체가 없음) |
| 11 | 가맹점 관리 목록 UX: 가맹점명만 보이고 눌러서 상세(게시판 형식 or 아이콘) | 표 + 옆 상세 패널 |
| 12 | 가맹점 화면 `매출 관리`의 달력(일·월 매출) | 2026-12-09 추가: 판매 입력 아래 달력(날짜별 판매 장수, 미입력 날 빨강). 금액은 받지 않으므로 장수만. 본사는 `매출 달력` 메뉴(날짜별 앱 뽑기 TP + 가맹 발주 금액, 읽기만, 새 테이블 없음) |

화면에 아직 없는 것(만들어야 함): 로그인, 비밀번호 설정(링크로 여는 화면), 권한 구분, 운영 관리자 관리 메뉴, 주 1회 마감일 때 "이번 주 마감분 묶어 보기".

---

## 9. 목업 데이터 이름 ↔ 테이블

목업은 localStorage 키 `photocard-franchise-v1` 하나에 객체로 저장한다(`franchise.js`의 `fr`).

| 목업 | 테이블 | 메모 |
| --- | --- | --- |
| `fr.franchises[]` (`loginId`, `owner`, `phone`, `email`, `status`, `lastLogin`) | `profiles` | 계정 정보 |
| `fr.franchises[]` (`name`, `country`, `province`, `city`, `address`, `addressDetail`, `postcode`, `devices`, `createdOn`) | `franchises` | |
| `fr.franchises[].groups[]` | 저장하지 않음. 3.4 규칙으로 계산 | |
| `fr.groups[]` (`ko`, `unitPrice`, `orderable`, `checkedOn`, `appArtistId`, `image`) | `franchise_groups` | |
| `fr.orders[]` | `franchise_orders` | `status` 6값 → `status` + `prep_step` (4장 표) |
| `fr.orders[].lines[]` (`artistId`, `qty`, `unitPrice`) | `franchise_order_lines` | `artistId`는 발주 그룹 id |
| `fr.orders[].receipt[그룹]` (`got`, `defect`, `keep`, `sub`) · `fr.orders[].swapMemo` | `franchise_order_lines.qty_received`, `qty_defect`, `qty_keep`, `qty_sub` · `franchise_orders.swap_memo` | |
| `fr.orders[].storeGot[그룹]` | `franchise_order_lines.qty_store_received` | |
| `fr.orders[].shipTo` (`receiver`, `phone`, `country`, `province`, `city`, `address`, `detail`, `postcode`) | `franchise_orders.ship_*` | 발주별 배송지 스냅샷 |
| `fr.orders[].paidOn`, `paidMemo` | `franchise_orders.paid_on`, `paid_memo` | |
| `fr.stock[매장][그룹]`, `fr.stockUpdated[매장]` | `franchise_stock`, `franchises.stock_updated_at` | |
| `fr.moves[]` (`delta`, `after`, `reason`, `memo`, `by`, `at`) | `franchise_stock_moves` | `reason`은 한글 문구 → 3.9의 코드값 |
| `fr.sales[매장][날짜].lines[그룹]` (`qty`) | `franchise_sales_daily` | 수량만 |
| `fr.unitPrice`, `fr.orderDay`, 상수 `FR_LOW` | `franchise_settings` | |
| `fr.settlements` | 없음 | 월 정산을 없애서 쓰지 않는다 |


## 기기별 재고 · 매출(2026-12-09 사용자)

무인매장이라 기기에는 판매 기록이 남지 않는다. **매일 마감 때 기기마다 남은 장수를 적는 것**이 유일한 판매 기록이다.

| 테이블 | 칸 | 설명 |
|---|---|---|
| `franchise_machines` | `franchise_id`, `no`(1~계약 기기 수), `artist_id`, `price` | 기기마다 가수 · 판매가(대표만 정함). |
| `franchise_machine_prices` | `machine_id`, `price`, `from_date`, `created_at` | 판매가 이력. '판매가 저장'을 누른 날 입력부터 새 가격. |
| `franchise_machine_days` | `franchise_id`, `date`, `machine_no`, `fill`(입고), `left`(남은), `artist_id`, `price`(그때 값), `entered_by`, `entered_at` | 하루 입력. 매장 계정은 `left`만, 대표는 `fill`도 적는다. |

- 판매 = 지난 입력 때 남은 + 입고 − 남은. 판매 · 매출은 **입력한 날**로 잡힌다. 빠진 날의 판매는 다음 입력 날에 합쳐진다('n일치' 표시).
- 저장하면 가수별 판매를 `franchise_sales`(기기 판매)와 매장 재고에 그대로 반영한다.
- 매출 엑셀: 입력 한 건 = 한 줄(입력일, 판매 기간, 매장, 기기, 가수, 지난 남은, 입고, 남은, 판매, 판매가, 매출, 통화). 대표만 내려받는다.
