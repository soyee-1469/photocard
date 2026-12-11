# 포토카드 API 목록 (2026-12-09, 2026-12-11 갱신)

> **12-11 갱신:** 본사 직원 권한, 초대 링크, 계약, 매장 공지, 가수 요청, 자동 수령, 앱 매입 기록, 판매 장수 입력 방식을 반영했다. 바뀐 줄에는 **(12-11)** 표시가 있다.

백엔드가 만들어야 할 API를 화면 기준으로 모은 목록이다. 테이블·컬럼·상태값·버튼 동작은 DB 문서 두 개에 있고, 이 문서는 "어떤 API가 몇 개 필요한지, 어떤 것이 꼭 서버 로직이어야 하는지"만 정리한다.

- DB 문서: **`plans/photocard-db-2026-12-11.md`(최신, 먼저 읽기)** · `plans/photocard-db-app-2026-12-04.md`(앱·본사 관리자 상세) · `plans/photocard-db-franchise-2026-12-04.md`(가맹 배경)
- 가맹 화면 · 흐름: `plans/photocard-franchise-handoff-2026-12-11.md`
- 지금 화면은 전부 브라우저 저장소(localStorage) 목업이다. 데이터를 읽고 쓰는 곳은 `service/shared/data.js`(`Data.get` / `Data.put`) 한 곳이고, 입고 반영은 `service/register/intake.js`의 `INTAKE_SERVER.apply` 한 곳이다. API가 생기면 여기를 바꾸면 된다.
- 경로 이름은 제안이다. 팀 규칙에 맞게 바꿔도 된다. 중요한 건 **종류** 칸이다.

## 0. 읽는 법

| 종류 | 뜻 |
| --- | --- |
| **조회** | 읽기만. 화면에 필요한 값을 한 번에 돌려주면 된다 |
| **저장** | 한 테이블의 한 행을 고치는 단순 쓰기. 권한만 확인하면 된다 |
| **서버** | 여러 테이블을 한 트랜잭션으로 바꾸거나, 화면 값을 그대로 믿으면 안 되는 것. **반드시 서버 함수로 만든다** (DB 문서 8장·7장 규칙) |

| 사용자 | 로그인 | 볼 수 있는 것 |
| --- | --- | --- |
| 앱 사용자 | 토마톡 계정(앱 안에 로그인 화면 없음) | 자기 구매·보유 카드·TP·주소·찜·배송 + 공개 상품·공지·배너 |
| 본사 최고 관리자 (`super_admin`) | 아이디·비밀번호 | 전부 + 본사 계정 관리 |
| 본사 직원 (`admin`) **(12-11)** | 초대 링크로 비밀번호 설정 | 대시보드 + 권한 영역만(`hq_permissions`). `money` 없으면 금액 칸을 응답에서 뺀다 |
| 가맹 대표 | 본사가 만든 아이디 · **초대 링크**(12-11) | 자기 매장 전부. 매장 · 매장 아이디 만들기, 매장을 골라 대신 처리, 기기 판매가 · 매출, 내 매장 공지 |
| 매장 | 대표가 만든 매장 아이디 · **초대 링크**(12-11) | 그 매장 하나 |

엑셀 내려받기는 지금처럼 **화면에서 만든다**(서버 API 불필요). 목록 조회 API가 화면과 같은 필터를 받으면 된다.

---

## 1. 공통

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 로그인 / 로그아웃 (화면 하나) | `POST /auth/login` `POST /auth/logout` | 서버 | 본사 · 가맹 대표 · 매장 아이디. 초기 비밀번호 계정이면 `must_change_pw`를 돌려준다. 최종 접속일 기록 |
| 초대 링크 열기 / 새 비밀번호 저장 **(12-11)** | `GET /auth/invite/:token` `POST /auth/invite/:token` | **서버** | 본사 직원 · 가맹 대표 · 매장 계정 모두 이 방식. 7일 · 한 번만. 새 비밀번호 8자 이상(+ 대표는 이름 · 연락처 · 이메일). 초기 비밀번호 발급은 없앴다 |
| 초대 링크 만들기 (다시 만들기) **(12-11)** | `POST /admin/hq-users/:id/invite` `POST /admin/owners/:id/invite` `POST /store/mine/:id/invite` | 서버 | 이전 링크 · 비밀번호 무효, `pending`으로. 링크를 돌려주면 화면에서 카톡 · 문자로 공유 |
| 내 정보 | `GET /me` | 조회 | 역할(앱 사용자 / admin / super_admin / franchise_owner / 매장), 본사 직원이면 **권한 영역 목록**(12-11), 가맹이면 볼 수 있는 매장 id들 |
| 이미지 올리기 | `POST /uploads` | 서버 | Storage에 올리고 경로만 돌려준다. 가수 사진·앨범 자켓·카드 앞뒤·배너·선반 커버·가맹 그룹 사진 |

---

## 2. 앱 (손님)

### 2.1 1차: 뽑기 오픈에 꼭 필요

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 홈 / 가수 화면 / 전체보기 | `GET /app/home` `GET /app/artists/:id` | 조회 | 노출 상품(`home`, 숨김·삭제 제외, `sort` 순), 가수, 배너, 앱 화면 설정, 선반·대표 이미지, 종 수, 남은 장수(소량 재고 표시) |
| 상품 상세 | `GET /app/products/:id` | 조회 | 묶인 행사와 카드(앞면·멤버·특전 배지), 품절 카드 표시 설정. **가중치·시세·메모는 내보내지 않는다** |
| 조회·뽑기 클릭 기록 | `POST /app/events` | 저장 | `product_events` view / buy. 인기 상품 집계용 |
| **뽑기 (결제)** | `POST /app/draws` | **서버** | 판매 상태 → 장수(1~5, 남은 재고 이하) → TP 잔액 → 확률식으로 한 장씩 고르며 재고 −1 → `purchases`·`user_cards`·`tp_ledger`·`card_stock_moves`·`product_events` sale. 전부 한 트랜잭션, 난수는 서버. 동시에 뽑아도 재고가 0 밑으로 가면 안 된다(앱 문서 8장 1·2번) |
| 보유 카드 / 카드 상세 | `GET /app/my/cards` `GET /app/my/cards/:id` | 조회 | 가수별, 검색. 같은 디자인 보유 수량, 보유 번호(앞면 워터마크) |
| 구매 내역 | `GET /app/my/purchases?period=` | 조회 | 1주일 / 1개월 / 6개월 / 1년 / 전체 |
| 찜 목록 / 찜하기 / 해제 | `GET /app/my/wishes` `PUT` `DELETE /app/my/wishes/:productId` | 저장 | |
| 공지사항 | `GET /app/notices` | 조회 | 기간 안, 고정 먼저 |
| TP 잔액·내역 | `GET /app/my/tp` | 조회 | `tp_ledger` |
| 시세 | `GET /app/rates` | 조회 | `{tottKrw, usdKrw, at}`. 앱은 5분마다 읽는다(6장 외부 연동) |

### 2.2 1차 중 정해야 할 것

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 첫 실행 동의 · 가이드 보상 | `POST /app/my/consents` `POST /app/my/guide-reward` | 서버 | 가이드 보상 +1000 TP는 **한 번만**(금액 임시값) |
| 환경설정 동의 변경 | `PATCH /app/my/consents` | 저장 | 푸시·마케팅 |
| TP 교환 (TOTT → TP) | `POST /app/my/tp/exchange` | **서버** | 최소 50 TOTT. 지갑 쪽(wallet_new 프로젝트)과 어떻게 주고받을지 **미정** |

### 2.3 2차: 배송 (지금 앱에 진입 버튼 없음)

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 배송지 목록·추가·수정 | `GET/POST/PATCH /app/my/addresses` | 저장 | |
| 배송비 계산 | `POST /app/shipping/quote` | 서버 | 장수·나라 → 포장 무게 + 카드 무게 → 구간 요금. 관세 제외 |
| 배송 신청 | `POST /app/shipments` | **서버** | `shipments` + `shipment_items`, 담긴 `user_cards.status` 변경을 한 번에. 같은 카드 두 번 신청 금지 |
| 배송 조회 | `GET /app/my/shipments` | 조회 | |

---

## 3. 본사 관리자

### 3.1 대시보드 · 매출

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 대시보드 | `GET /admin/dashboard` | 조회 | ① 지금 할 일 건수(배송 요청·준비·문제 주문·발주 신청·입금 확인·포카아이 주문·출고 대기·부족분 처리·취소 환불·어제 판매 미입력) ② 오늘·어제·이번 달(앱 뽑기 TP, 가맹 발주 금액, 기기 판매 장수)과 지난달 같은 기간 ③ 본사 재고 경고(판매중 상품 중 남은 장수 ≤ 기준, 재고 0장 카드) ④ 최근 7일 앱 상품·매장 그룹 상위 3 ⑤ 월별 6개월. **매장 재고 부족은 넣지 않는다**(가맹점에 알림으로 보냄) |
| 매출 달력 | `GET /admin/sales-calendar?month=` | 조회 | 날짜별 앱 뽑기 TP · 가맹 발주 금액(발주일 기준) · 기기 판매 장수. 날짜 상세: 발주 목록, 앱 상품별 장수, 판매 안 넣은 매장 |

### 3.2 입고 · 카드

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 입고 반영 | `POST /admin/intake` | **서버** | 입고표 줄 + 사진. 줄마다 다시 검사(앱 문서 8장 5번) → 추가 = 재고 += 수량 / 신규 = 새 P번호(서버에서, 겹치지 않게) + 사진 업로드 + 행사에 넣기(`target.packId`, 또는 `target.newEvent`로 행사 먼저 생성) → `card_stock_moves` + `intake_batches`·`intake_rows`. 같은 폴더 두 번 금지 |
| 입고 기록 | `GET /admin/intake` | 조회 | |
| 앱 매입 기록 **(12-11)** | `GET/POST/DELETE /admin/app-purchases?month=` | 저장 | 산 한 건 = 한 줄(산 날 · 포카/기타 · 장수 · 낸 금액 · 입고 폴더(선택) · 메모). 카드별 금액 없음. 월 요약(금액 · 장수 · 장당 평균) · 6개월 합계. **`money` 권한** |
| 가수별 재고(오늘) | `GET /admin/stock-summary?date=` | 조회 | 가수별 어제까지 · 오늘 입고 · 오늘 판매 · 지금. `card_stock_moves`로 계산 |
| 카드관리 홈 | `GET /admin/packs` | 조회 | 가수 → 앨범 → 행사 타일, 카드 종 수, 남은 장수, 들어간 상품 |
| 행사 만들기 / 고치기 / 삭제 | `POST` `PATCH` `DELETE /admin/packs/:id` | 서버 | 같은 이름이 있으면 그 행사를 연다. 구분(일반/레어)을 바꾸면 `product_packs`도 바뀐다. 삭제는 `deleted_at`(삭제한 내역) |
| 카드 추가 / 고치기 / 빼기 | `POST` `PATCH` `DELETE /admin/cards/:id` | 저장 | 멤버·등급·가중치·사진·**들어 있는 행사(옮기기)**. 빼기는 `deleted_at` |
| 카드 재고 고치기 | `POST /admin/cards/:id/stock` | **서버** | 값을 덮어쓰지 않고 차이를 `card_stock_moves`(`admin_edit`)로 남긴다 |

### 3.3 가수 · 상품 · 뽑기

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 가수 목록·추가·고치기·삭제 | `GET/POST/PATCH/DELETE /admin/artists` | 저장 | 삭제는 행사가 없을 때만(앱 문서 3.1), 삭제한 내역으로 |
| 멤버 추가·고치기·빼기 | `/admin/artists/:id/members` | 저장 | 빼기 조건 3.2 |
| 앨범 추가·고치기·빼기 | `/admin/artists/:id/albums` | 저장 | 빼기는 행사가 없을 때만. **바로 삭제**(삭제한 내역으로 가지 않음) |
| 판매 상품 목록 | `GET /admin/products` | 조회 | 가수 × 일반/레어로 **서버가 자동 생성**(앱 문서 8장 9번) |
| 판매 상품 고치기 | `PATCH /admin/products/:id` | 저장 | 판매 상태·노출·가격·소량 재고 기준·선반/대표 이미지 |
| 판매 상품 순서 | `PUT /admin/products/order` | 저장 | 끌어서 옮긴 뒤 묶음(일반/레어) 안의 id 순서 전체를 보낸다 |
| 뽑기 확률 읽기 / 저장 | `GET` `PUT /admin/draw-settings` | 저장 | 등급 가중치 3개 + 남은 장수 반영. 저장 즉시 모든 뽑기에 적용 |
| 인기 상품 | `GET /admin/popular?range=` | 조회 | 24시간 / 7일 / 30일 / 전체. 조회·뽑기 클릭·판매 장수·전환율 |

### 3.4 주문 (앱 배송)

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 배송 주문 목록 / 상세 | `GET /admin/shipments` `GET /admin/shipments/:id` | 조회 | 검색·국가·기간·단계·문제 주문 필터. 목록 카드 칸 = 총 장수 + 그룹별 장수(12-11) |
| 배송 준비 시작 (한 건 / 여러 건) | `POST /admin/shipments/prepare` | 서버 | 보류·다른 단계는 건너뛰고 결과를 돌려준다 |
| 발송처리 (한 건 / 여러 건) | `POST /admin/shipments/ship` | 서버 | 택배사·송장 필수 |
| 송장 업로드 | `POST /admin/shipments/tracking-upload` | **서버** | CSV 줄마다 검사(앱 문서 8장 6번) → 확인 → 적용. 적용 순간 다시 검사 |
| 배송완료 / 보류 / 지연·반송 / 메모 | `PATCH /admin/shipments/:id` | 저장 | |
| 뽑기 결제 목록 / 상세 | `GET /admin/purchases` | 조회 | 나온 카드(사진 · P번호 · 멤버)까지 (12-11) |
| 주문 달력 **(12-11)** | `GET /admin/orders-calendar?month=` | 조회 | 날짜별 뽑기 장수 · TP · 배송 신청 건수, 날짜를 누르면 그날 뽑기 결제 |

### 3.5 앱 꾸미기 · 설정

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 앱 화면 설정 | `GET` `PUT /admin/display-settings` | 저장 | 저장 버튼 |
| 배너 | `GET/POST/PATCH/DELETE /admin/banners` | 저장 | 순서 포함. 삭제는 **바로 삭제** |
| 공지 | `GET/POST/PATCH/DELETE /admin/notices` | 저장 | 고정 최대 3개. 삭제는 **바로 삭제** |
| 배송정책 | `GET` `PUT /admin/shipping-policy` | 저장 | 최대 장수·무게·포장 구간·나라별 표 |
| 시세 설정 | `GET` `PUT /admin/rate-settings` | 저장 | 주소·기본값 |
| 삭제한 내역 | `GET /admin/trash` · `POST /admin/trash/:key/restore` · `DELETE /admin/trash/:key` | 서버 | 가수·행사·카드·판매 상품·가맹점·가맹 그룹만. 되살릴 때 조건 확인(예: 같은 가수·구분 상품이 이미 있으면 거절) |

### 3.6 가맹 (본사 쪽)

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 가맹점 목록 / 상세 | `GET /admin/franchises` | 조회 | |
| 새 가맹 계약 | `POST /admin/franchises` | **서버** | 가맹 대표 계정(`profiles`, 대기, **계약자 이메일 필수**) + 첫 매장 + 비밀번호 설정 링크를 이메일로 발송 |
| 대표에 매장 추가 | `POST /admin/owners/:id/franchises` | 서버 | 같은 대표 아래 새 매장 |
| 가맹 계약 (대표 만들기) | `POST /admin/owners` | 서버 | 대표 아이디 만들기 + **초대 링크**(12-11, 초기 비밀번호 발급 없앰). 매장은 대표가 만든다 |
| 대표 정보 고치기 / 멈춤 | `PATCH /admin/owners/:id` | 저장 | 멈추면 대표 로그인 불가 |
| 매장 고치기 / 멈춤 | `PATCH /admin/franchises/:id` | 저장 | 계약 기기 수는 4대 단위만. 아이디는 첫 로그인 뒤 수정 불가. 매장 운영 멈춤 = 그 매장 계정만 로그인 불가(12-11) |
| 비밀번호 설정 링크 다시 보내기 | `POST /admin/franchises/:id/password-link` | 서버 | 메일인지 문자인지 **미정**(가맹 문서 8장 9번) |
| 가맹점 삭제 | `DELETE /admin/franchises/:id` | 서버 | 진행 중 발주가 있으면 거절. 삭제한 내역으로 |
| 발주 목록 / 상세 | `GET /admin/franchise-orders` | 조회 | 단계 탭 숫자 포함 |
| 발주 확인 / 반려 / 취소 / 환불 표시 | `POST /admin/franchise-orders/:id/{confirm,reject,cancel,refunded}` | **서버** | 확인 때 그룹별 확인 수량을 받는다. **단가는 다시 계산하지 않는다**(발주 때 고정, 12-11). 취소는 배송 전까지만 |
| 입금 확인 / 취소 | `POST /admin/franchise-orders/:id/paid` `DELETE .../paid` | 서버 | 나눈 발주 묶음에 같이 적용 |
| 포카아이 주문 완료 | `POST /admin/franchise-orders/:id/supplier` | 저장 | |
| 도착·검수 | `POST /admin/franchise-orders/:id/receive` | 서버 | 줄마다 받은·불량·교환 수량 |
| 나눠 보내기 | `POST /admin/franchise-orders/:id/split` | **서버** | 두 발주 금액 합이 같아야 한다 |
| 배송중으로 (발송) | `POST /admin/franchise-orders/:id/ship` | **서버** | 조건: 입금 확인 + 송장. 줄마다 보낸 수량 |
| 부족분 처리 기록 | `POST /admin/franchise-orders/:id/settle` | 저장 | 환불 / 추가 발송 / 다음 발주 차감 / 처리 없이 종료 |
| 입금 내역 | `GET /admin/franchise-payments?month=` | 조회 | |
| 매장 재고 / 재고 수정 / 히스토리 | `GET /admin/franchise-stock` `POST /admin/franchise-stock/:storeId/adjust` | **서버** | 재고와 히스토리를 한 트랜잭션. 0 밑 금지 |
| 기기 판매 | `GET /admin/franchise-sales?month=&store=` | 조회 | 본사는 고치지 않는다 |
| 발주 그룹 목록 / 추가 / 고치기 / 빼기 | `GET/POST/PATCH/DELETE /admin/franchise-groups` | 저장 | **(12-11)** 목록은 앱 가수 전체 + 발주 그룹 여부. 앱 가수를 켜면 `artist_id` 연결 그룹 생성(공급가 빈칸). 앱에 없는 그룹은 이름 · 사진 직접. **공급가 > 0이 되면 발주 받기 켬, 0이면 끔.** 발주 기록이 있으면 빼기 거절. 공급가를 바꿔도 지난 발주 금액은 그대로 |
| 발주 규칙 | `GET` `PUT /admin/franchise-settings` | 저장 | 처리 방식(주 1회 마감 요일) · **자동 수령 일수**(0 · 3 · 5 · 7 · 10 · 14, 기본 7, 12-11) |
| 가수 요청 목록 **(12-11)** | `GET /admin/artist-requests?status=open` | 조회 | 같은 이름끼리 묶어서(매장별 메모 · 날짜) |
| 가수 요청 오픈 **(12-11)** | `POST /admin/artist-requests/open` | **서버** | {이름, 공급가, artist_id?} → 그룹 생성 · 발주 받기 → 같은 이름 요청 모두 `done` → 전체 매장 공지. 한 트랜잭션 |
| 가수 요청 어려움 **(12-11)** | `POST /admin/artist-requests/decline` | 서버 | {이름, 사유} → 요청 `no` → 요청 매장에만 공지 |
| 매장 공지 목록 · 요약 **(12-11)** | `GET /admin/franchise-notices` | 조회 | 발송 수 · **미확인 매장 수(매장 기준, 중복 없음)** · 대상 매장 수, 공지별 확인 N / M |
| 매장 공지 상세 **(12-11)** | `GET /admin/franchise-notices/:id` | 조회 | 전체 내용 · 유형 · 작성자 · 매장별 확인 여부 · 일시 · 누가 |
| 매장 공지 보내기 / 지우기 **(12-11)** | `POST` `DELETE /admin/franchise-notices` | 서버 | 유형(normal/important/urgent) · 제목 · 내용 필수 · 전체 또는 매장 목록. 같은 요청 두 번 와도 한 번만(멱등 키) |
| 계약 정보 **(12-11)** | `GET` `PUT /admin/owners/:id/contract` | 저장 | 계약일 · 시작일 · 만료일 · 메모. 파일은 파일 저장소가 생기면 |
| 본사 계정 **(12-11)** | `GET/POST/PATCH /admin/hq-users` | 서버 | `super_admin`만. 아이디 · 이름 · 권한 영역 · 멈춤. 만들면 초대 링크 |

---

## 4. 가맹점 (가맹 대표 · 매장 계정)

모든 `/store/*`는 매장 id를 받는다. 서버는 그 매장이 세션 계정이 볼 수 있는 매장인지(대표면 `owner_id = 나`인 매장, 매장 계정이면 그 매장) 매번 확인한다.

| 기능 | 제안 경로 | 종류 | 메모 |
| --- | --- | --- | --- |
| 내 매장 전체 (대표, 매장 2곳 이상) | `GET /store/overview` | 조회 | 매장별 계약 기기·보유·부족 그룹·진행 중 발주·오늘 판매 입력 |
| 매장 관리 (대표만) | `GET /store/mine` `POST /store/mine` `PUT /store/mine/:id` `POST /store/mine/:id/invite` `PUT /store/mine/:id/lock` | **서버** | 매장 만들기 · 정보 고치기 · 매장 아이디 + 초기 비밀번호 발급 · 매장 계정 멈추기. 대표 본인 정보 `PUT /store/me` |
| 기기 설정 (대표만) | `GET` `PUT /store/:id/machines` `POST /store/:id/machines/prices` | 저장 | 계약 기기 수(4대 단위) · 기기별 가수. 판매가는 '판매가 저장' 때 이력으로 남긴다 |
| 기기 하루 마감 | `GET` `PUT /store/:id/machine-days/:date` | **서버** | **(12-11 바뀜)** 기기마다 **판매 장수**(`null` 미입력 / `0` 판매 없음 / 숫자)와 **실물 재고**(센 날만)를 받는다. 남은 = 직전 남은 + 입고 − 판매. 판매 ≤ 기기 안 장수, 정수 · 0 이상. 실물 재고가 있으면 남은 = 실물, 차이를 재고 기록에. 판매 기간 = 직전 마감 다음 날 ~ 이 날짜. 판매가는 그날 값으로 박는다. 이미 마감한 날 다시 저장 가능 |
| 기기 설정 · 직접 입고 | `PUT /store/:id/machines/:no` `POST /store/:id/machines/:no/fill` | 저장 / 서버 | 이름 · 가수(**발주 받는 그룹만**) · 판매가 · 최대 장수. 직접 넣은 장수(±) |
| 기기 매출 (대표만) | `GET /store/machine-sales?month=` `GET /store/machine-sales.xlsx` | 조회 | 월 합계 · 입력 한 건 = 한 줄 엑셀. 판매가 · 매출은 대표만 |
| 대시보드 | `GET /store/dashboard` | 조회 | 보유 합계, 계약 기기 수, 부족·품절 그룹, 진행 중·배송중 발주, 오늘·어제 판매 입력 여부 |
| 발주 화면 | `GET /store/order-form` | 조회 | 발주 가능한 그룹·매장 보유·단가, 가입 배송지, 최근 발주 5건, 마감 요일 |
| 발주하기 | `POST /store/orders` | **서버** | 발주번호(`PO-YYMMDD-NN`) 발급, **단가 스냅샷(이후 다시 계산 안 함)**, 배송지 스냅샷, 기기별 수량(`franchise_order_machines`). 공급가 0 · 발주 멈춤 그룹은 거절 |
| 가수 요청 **(12-11)** | `GET` `POST /store/:id/artist-requests` | 저장 | 이름 · 메모. 내 요청 상태 · 사유 |
| 공지 (🔔) **(12-11)** | `GET /store/:id/notices` `POST /store/:id/notices/:nid/read` | 조회 / 저장 | 보낸 사람 · 유형 · 날짜 · 확인 여부. 확인은 **버튼을 눌렀을 때만**, (공지, 매장) upsert |
| 내 매장 공지 보내기 (대표만) **(12-11)** | `GET` `POST /store/notices` | 서버 | 내 매장 전체 또는 골라서. 서버가 매장 소유 확인 |
| 내 발주 목록 / 상세 | `GET /store/orders` | 조회 | 포카아이·검수 단계, 불량 수, 본사 배송비는 **보여 주지 않는다** |
| 발주 취소 | `POST /store/orders/:id/cancel` | 서버 | 배송 전까지만 |
| 수령 처리 | `POST /store/orders/:id/receive` | **서버** | 배송중일 때 한 번만. 받은 장수만큼 매장 재고 + 히스토리 + 상태 변경을 한 트랜잭션 |
| 재고 현황 | `GET /store/stock` | 조회 | 히스토리 최근 50건 |
| 판매 달력 | `GET /store/sales?month=` | 조회 | 기기 하루 마감에서 계산한 판매 · 매출 (판매 입력은 기기 하루 마감 한 곳, 12-11) |

---

## 5. 외부 연동 · 예약 작업

| 기능 | 종류 | 메모 |
| --- | --- | --- |
| 토마톡 계정 연동 | 서버 | 앱 사용자 식별. 방식 미정 |
| 지갑(TOTT ↔ TP) | 서버 | wallet_new 프로젝트와 맞춘다. 미정 |
| 시세 받아 오기 | 예약 작업 | 5분마다 `{tottKrw, usdKrw, at}`을 받아 저장하고 앱은 `GET /app/rates`로만 읽는다. **USD↔원**: 공개 환율 API(목업은 2026-12-09부터 ExchangeRate-API 무료판 `open.er-api.com`을 앱이 직접 부름, 하루 1회 갱신·출처 표시 필요. 운영은 한국수출입은행 API 등 서버에서). **TOTT↔원**: **토마톡 지갑 API의 시세**를 쓴다(2026-12-09 사용자, TP 교환과 같은 값). 실패하면 마지막 값 유지, 관리자 'USD 환율' 칸은 비상용 |
| 자동 수령 **(12-11)** | 예약 작업 | 하루 1번. `shipped` + 출고일 + N일 지남 → 발주한 그대로 기기 입고 · `done` · `auto_received_at`. 출고 3일째부터 매장 할 일 표시. N = 발주 규칙 |
| 계약 만료 알림 **(12-11)** | 조회 | 대시보드 할 일에 만료 30일 전부터 (별도 작업 없이 조회로) |
| 매장 재고 부족 알림 | 예약 작업 | 그룹 재고가 기준 미만 또는 0장이 되면 가맹점에 메일·문자. 같은 그룹 하루 한 번. 채널 **미정**(가맹 문서 8장 9-1) |
| 비밀번호 설정 링크 발송 | 서버 | 메일 또는 문자. 미정 |
| 맥 스캔 도구 | 없음 | 서버 API를 부르지 않는다. 입고 폴더를 만들면 관리자가 `POST /admin/intake`로 올린다. 행사코드 목록은 서버가 생기면 `GET /admin/packs`에서 받게 바꾼다 |

---

## 6. 아직 정해지지 않아서 API 모양이 바뀔 수 있는 것

1. TP 교환과 지갑 연동 방식 (2.2)
2. 메일·문자 중 무엇으로 보내는지: 비밀번호 링크, 매장 재고 부족 알림
3. ~~슈퍼 관리자와 운영 관리자 권한 차이~~ → 12-11 정함 (본사 계정 + 권한 영역 7개)
4. 1:1 문의(기획 엑셀에서 "고민중")
5. 앱 배송(2차) 오픈 시점
6. 며칠 합쳐 적은 판매를 날짜별 매출에 나눌지 (12-11, 제안: 고르게 나누기)
7. 기기 최대 장수를 넘는 발주를 막을지 (12-11)
8. 초대 링크를 서버가 메일 · 문자로 보낼지 (12-11)
