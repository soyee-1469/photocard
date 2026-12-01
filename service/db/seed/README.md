# DB 시드 (재고표 정리본)

`service/scripts/build-stock-catalog.py`를 돌리면 재고표 스냅샷(`service/scripts/_snapshots/stock-inventory.json`)을 이 폴더에 테이블별 CSV·JSON으로 다시 쓴다. 손으로 고치지 말고 재고표를 고친 뒤 스크립트를 돌린다.

관리자 구조(가수 → 앨범 → 행사 → 카드)와 판매 구조(상품 = 행사 묶음)를 그대로 테이블로 옮긴 것이다. `plans/photocard-db-plan.md`의 카탈로그 테이블과 이름을 맞췄다.

```text
artists ─< albums ─< packs(행사) ─< cards(P번호)
products(판매 상품) ─< product_packs >─ packs
```

| 파일 | 한 줄 = | 키 | 주요 열 |
|---|---|---|---|
| `artists` | 가수 | `id` (cortis …) | name, kind, group_photo_path |
| `albums` | 앨범·활동 | `id` (`<가수>-<앨범 slug>`) | artist_id, name, cover_path |
| `packs` | 행사(앨범 안의 판매 단위) | `id` (유닛 id) | artist_id, album_id, event_name(앨범 수록 / 에버라인 럭키드로우 …), event_type(album/pob/fansign/unknown), **tier**(normal/rare/special), perk_type(럭키드로우·예판특전·MD 특전…), seller(판매처), display_name(앱 구성 제목) |
| `cards` | 카드 디자인 1종 | `code` (P번호, 실물 봉투 라벨) | pack_id, member, rarity(NORMAL/RARE/SUPER_RARE), stock(지금 남은 장수), received_at, confidence, front_paths / back_paths(`; `로 구분), market_price / market_source / market_checked_at, memo, sheet_title / sheet_name(재고표 원문) |
| `products` | 손님이 사는 랜덤 상품 | `id` | artist_id, tier, name, price_tp(1 TP = 1원), status(on/out/stop/draft), home, sort |
| `product_packs` | 상품에 묶인 행사 | (product_id, pack_id) | 상품 하나에 행사 여러 개. 뽑기 풀 = 묶인 행사의 카드 전부 |

## 규칙

- **등급 이름**: NORMAL 일반 / RARE 레어(특전) / SUPER_RARE 스페셜. 기능명세의 일반·희귀(Rare)·스페셜(Special)과 같다. 예전 저장값 `SPECIAL`은 특전을 뜻했으므로 DB로 옮길 때 RARE로 바꾼다.
- **tier**: 행사·상품의 등급. 특전(pob)은 rare, 재고표 `등급`이 SUPER_RARE면 special, 그 밖은 normal.
- **카드 키**: P번호(`code`)가 실물 라벨과 같으므로 기본키로 쓴다. 같은 디자인 여러 장은 `stock`으로 센다(개별 실물을 한 장씩 따로 관리하지 않는다).
- **이미지**: DB에는 경로만. 파일은 `/assets/photocards/` (나중에 Storage `photocards` 버킷으로).
- **재고 차감**: 뽑기는 `product_packs`로 풀을 만들고, 차감은 `cards.stock`에서 한다(서버 트랜잭션).
- 시세·확신도·메모는 운영 참고용이라 손님 화면에 쓰지 않는다.
