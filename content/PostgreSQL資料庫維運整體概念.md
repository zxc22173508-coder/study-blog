---
title: PostgreSQL 資料庫維運整體概念：連線、權限、索引、備份與告警
date: 2027-01-02
tags:
  - Docker
  - 資料庫
  - 學習筆記
---

本篇整理 PostgreSQL 的維運概念。把資料庫開起來只要幾分鐘，維運要顧的是之後的事：誰能連、能做什麼、資料變多會不會變慢、誤刪了救不救得回來、半夜停掉有沒有人知道。

![PostgreSQL 維運架構圖](attachments/postgres-architecture.svg)

依照上面這張圖的編號，分為七個主題：

1. **容器與資料卷**：容器可以丟，資料不能丟
2. **連線**：別人要怎麼連進來
3. **帳號與權限**：連進來之後能做什麼
4. **資料表與交易**：把規則寫在資料庫，修改前留退路
5. **索引與查詢效能**：先量再改，改完再量
6. **備份與還原**：沒有還原過的備份，不算備份
7. **監控與告警**：找出變慢的原因，停掉時自動知道

## 1. 容器與資料卷

圖的中間是跑在容器裡的 PostgreSQL，用 Docker Compose 管理（容器的基本觀念見 [[Git協作與Docker整體概念]]）：

```yaml
services:
  db:
    image: postgres:18.7
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - db-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s

volumes:
  db-data:
```

這份設定有四個重點：

| 設定                   | 為什麼                 |
| -------------------- | ------------------- |
| 固定版本，不寫 `latest`     | 下次重建才不會換成別的版本       |
| 密碼放 `.env`，設定檔只寫變數名稱 | 設定檔要進 Git，密碼不能進 Git |
| 資料放**資料卷**（volume）   | 資料在容器外面，容器刪掉重建，資料還在 |
| **健康檢查**             | 容器有在跑，不等於資料庫能連線     |

`docker compose down` 會刪掉容器，資料卷會留著；加上 `-v` 就**連資料卷一起刪掉**，資料也沒了。

## 2. 連線

連資料庫要有五樣東西：主機、連接埠、資料庫名稱、帳號、密碼。

- **主機填服務名稱，不填 `localhost`**：pgAdmin 和資料庫是兩個容器，對 pgAdmin 來說，`localhost` 是它自己。
- **不需要就不對外開**：設定裡沒寫 `ports`，就只有同一個 Docker 網路的容器連得到。這和 RDS 放在私有子網路是同樣的道理（見 [[AmazonRDS整體概念]]）。
- **等資料庫準備好再連**：`depends_on` 加上 `condition: service_healthy`，才會等健康檢查通過，不然只管啟動順序。

## 3. 帳號與權限

圖上有三種帳號，各做各的事：

| 帳號 | 給誰用 | 能做什麼 |
|---|---|---|
| 管理帳號 | 維運人員 | 建表、加索引、給權限 |
| 應用帳號 | 應用程式 | 查詢、新增、修改資料 |
| 監控帳號 | Exporter | 只看資料庫狀態，不能讀資料表 |

新建立的帳號，預設碰不到別人的資料表，要用 `GRANT` 給權限：

```sql
GRANT SELECT, INSERT, UPDATE ON reviews TO app_user;
GRANT pg_monitor TO monitor_user;   -- 給內建的監控角色
```

應用帳號沒有給 `DELETE`，程式就算出錯，也刪不掉資料。這就是**最小權限**。

`DROP TABLE` 則是另一回事：刪表和改結構是**擁有者**才能做的事，沒有對應的權限可以單獨用 `GRANT` 給。所以應用帳號不能是資料表的擁有者，建表要用管理帳號。

## 4. 資料表與交易

**規則寫在資料表上**，不管哪支程式寫入都要遵守：

```sql
CREATE TABLE reviews (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  course text NOT NULL,
  content text NOT NULL,
  status text NOT NULL DEFAULT '待審核'
    CHECK (status IN ('待審核','公開','隱藏')),
  created_at timestamptz NOT NULL DEFAULT now()
);
```

**手動改資料前先開交易**，改錯還能反悔：

```sql
BEGIN;
DELETE FROM reviews WHERE id = 2;
ROLLBACK;   -- 取消；確定沒問題才用 COMMIT
```

沒寫 `BEGIN`，每一句執行完就立刻生效。

## 5. 索引與查詢效能

沒有索引，資料庫要讀完整張表（**Seq Scan**）；有索引，就能直接跳到要的資料（**Index Scan**）。用 `EXPLAIN ANALYZE` 可以看到它用哪一種、花多久。它會真的執行那句 SQL，用在 `UPDATE`、`DELETE` 要包在交易裡再取消。

例如要查「某門課最新的 20 則評論」，索引就先照課程、再照時間排：

```sql
CREATE INDEX CONCURRENTLY reviews_course_created_idx
ON reviews (course, created_at);
```

用內建的 `pgbench` 壓測，100 萬筆資料、10 個連線同時查：

| | 沒有索引 | 有索引 |
|---|---|---|
| 平均每次等待 | 1,643 毫秒 | 0.99 毫秒 |
| 每秒完成次數 | 6 次 | 10,130 次 |

索引也有代價，不是越多越好：

- **寫入變慢、佔空間**：每寫一筆，所有索引都要更新。沒人用的要刪掉，但主鍵不能刪。
- **不是每種查詢都用得到**：`LIKE '%關鍵字%'` 找中間的字，一般索引幫不上忙。
- **建立時會擋住寫入**：正式環境要加 `CONCURRENTLY`。

## 6. 備份與還原

**資料卷不是備份。** 它防的是容器被刪，有人下了 `DROP TABLE`，資料一樣會不見。

```bash
pg_dumpall -U postgres --globals-only -f globals.sql   # 備份帳號
pg_dump -U postgres -Fc -f reviews.dump reviews        # 備份資料
pg_restore -U postgres -d reviews reviews.dump         # 還原資料
```

還原時要注意：

1. **先還原帳號，再還原資料**，不然權限給不出去。
2. **還原後跑 `ANALYZE`**，更新統計資料，資料庫才會選對查詢方式。
3. **到全新的一座資料庫演練**，用應用帳號核對筆數，才能證明備份是完整的。新的那座還沒有 `reviews`，要改用 `pg_restore -C -d postgres`，讓它先建立資料庫。

![備份時間點、RPO 與 RTO](attachments/postgres-backup-rpo.svg)

`pg_dump` 只能回到備份的那一刻，之後的資料救不回來。多久備份一次，要看能接受掉多少資料（**RPO**）；還原步驟要多熟，要看多久內得恢復（**RTO**）。

## 7. 監控與告警

| 狀況 | 看什麼 | 怎麼處理 |
|---|---|---|
| 突然卡住 | `pg_stat_activity`、`pg_blocking_pids()` | 找出**擋路**的連線並中斷，不是處理正在等的人 |
| 長期變慢 | `pg_stat_statements` | 先改**總耗時**最高的查詢，不一定是單次最慢的 |
| 整座停掉 | Prometheus 的 `pg_up` | 自動告警 |

突然卡住，常見原因是交易開著忘了 `COMMIT`，狀態會顯示 `idle in transaction`。

停掉的告警規則：

```yaml
- alert: PostgresDown
  expr: pg_up == 0
  for: 30s
```

要看 `pg_up`，不是 `up`：資料庫停掉時 exporter 還活著，`up` 仍然是 1（見 [[Prometheus服務監控整體概念]]）。

## 總結：自己架和用 RDS，要顧的事差在哪

| 維運工作 | 自己架 PostgreSQL | 用 Amazon RDS |
|---|---|---|
| 安裝、修補 | 自己做 | AWS 做，自己決定版本和時段 |
| 備份 | 自己排程、自己存到別處 | 自動快照加交易日誌 |
| 基本監控 | 自己架 Exporter 和 Prometheus | CloudWatch 直接看得到 |
| 帳號權限 | 自己用 `GRANT` 管 | **一樣要自己管** |
| 索引、慢查詢 | 自己找、自己改 | **一樣要自己改** |
| 還原演練 | 自己做 | **一樣要自己做** |

換到雲端省下的是安裝和備份這類固定工作。權限、索引、還原演練不會因為上雲就消失，所以先弄懂這些，到哪裡都用得到。
