---
title: Prometheus 服務監控整體概念：Exporter、抓取、PromQL 與告警
date: 2026-12-30
tags:
  - Docker
  - 監控
  - 學習筆記
---

本篇整理 Prometheus 的整體概念。Prometheus 是開源的**監控與告警系統**：它定時到各個服務收集「數字」，連同當下的時間一起存成**時間序列**，讓你用 PromQL 查詢、畫成圖，數字不對勁時自動發出告警。

![Prometheus 監控架構圖](attachments/prometheus-architecture.svg)

上面這張圖由左到右，就是監控資料的流向。依照這條路線，分為六站：

1. **被監控的服務**：網站把原始數字放在狀態頁
2. **Exporter**：把原始數字翻譯成 Prometheus 格式
3. **抓取（Scrape）**：Prometheus 主動去拉
4. **TSDB**：存成時間序列
5. **PromQL 與圖表**：把數字查出來、畫成圖
6. **告警規則與 Alertmanager**：數字異常時發出通知

## 為什麼需要監控

服務上線後，團隊最想隨時知道三件事：

| 問題 | 對應的指標 |
|---|---|
| 還活著嗎？ | `nginx_up`（1 是活著，0 是掛了） |
| 現在多忙？ | `rate(nginx_http_requests_total[1m])`（每秒請求數） |
| 有沒有不正常？ | 告警規則（例如掛掉超過 30 秒、每秒請求超過 5） |

沒有監控，就只能等使用者抱怨才發現問題。監控把這三個問題變成可以查、可以畫圖、可以自動判斷的數字。

## 1. 被監控的服務：網站與狀態頁

圖的最左邊是要被監控的網站（nginx）。除了對外提供網頁的 8080 埠，nginx 可以另外開一個只給內部看的**狀態頁**（`/stub_status`），裡面是目前連線數、累計請求數這些原始數字：

```
Active connections: 2
server accepts handled requests
 2 2 3
Reading: 0 Writing: 1 Waiting: 1
```

`2 2 3` 依序是接受的連線數、處理的連線數、累計請求數。連線數比請求數少，是因為一條連線可以連續送好幾個請求（keep-alive）。

問題是：這是 nginx 自己的格式，Prometheus 看不懂。

## 2. Exporter：翻譯機

**Exporter** 站在網站和 Prometheus 中間，讀取軟體原本的狀態，翻譯成 Prometheus 看得懂的文字格式，放在自己的 `/metrics`。很多軟體都有對應的 exporter；自己寫的程式則可以用官方套件直接輸出 `/metrics`，不需要 exporter。

| 常見 exporter | 監控對象 |
|---|---|
| nginx-prometheus-exporter | nginx 連線數、請求數 |
| node_exporter | Linux 主機的 CPU、記憶體、磁碟、網路 |
| mysqld_exporter | MySQL 資料庫 |
| blackbox_exporter | 從外部探測網站、port 是否回應 |

翻譯後的格式長這樣：

```
# HELP nginx_http_requests_total Total http requests   ← 說明
# TYPE nginx_http_requests_total counter               ← 型態
nginx_http_requests_total 4                            ← 名稱 + 數值
```

### 兩種最常見的型態：Counter 與 Gauge

`# TYPE` 那一行標示數字的型態，決定之後要怎麼看它：

| 型態 | 特性 | 例子／怎麼用 |
|---|---|---|
| **Counter** | 只增不減，重啟才歸零 | 累計請求數。要看「現在多忙」得用 `rate()` 換算成每秒 |
| **Gauge** | 可上可下，代表當下狀態 | `nginx_up`、目前連線數、記憶體用量。直接看值 |


## 3. 抓取（Scrape）：由 Prometheus 主動去拉

圖中 Prometheus 指向 Exporter 的箭頭，代表**由 Prometheus 定時上門去拿數字**（scrape），不是服務自己推過來。這叫 **Pull 拉取模式**，好處是：

- 抓取頻率由 Prometheus 統一決定（設定檔裡的 `scrape_interval`）
- 抓不到就代表目標有問題：Prometheus 會替每個目標自動產生 **`up`** 指標，抓得到是 1，抓不到是 0
- 被監控的服務不需要知道 Prometheus 在哪裡

對照 AWS 的 CloudWatch（見 [[AWS經典架構]]）：CloudWatch 是在主機上裝 Agent，**把資料推上去**；Prometheus 是**自己去拉**。兩種方向都常見，各有適合的場合。

### `up` 和 `nginx_up` 不一樣

架構圖上有兩段連線，各有一個指標在看：

| 指標 | 誰產生的 | 看的是哪一段 |
|---|---|---|
| `up` | Prometheus 自動產生 | Prometheus → Exporter：**抓不抓得到 exporter** |
| `nginx_up` | Exporter 產生 | Exporter → 網站：**讀不讀得到 nginx** |

網站掛掉時，exporter 還活著，所以 `up` 仍然是 1，只有 `nginx_up` 變成 0。告警如果寫成 `up == 0`，網站掛了根本不會叫。

### 監控本身也會產生流量

exporter 每被抓一次，就會去讀一次 nginx 的狀態頁，這一次讀取也算一個請求。以每 5 秒抓一次為例，一分鐘 12 次 ÷ 60 秒，所以**就算沒有人逛網站，每秒請求數也會是 0.2**。

## 4. TSDB：存成時間序列

抓回來的數字存在 Prometheus 內建的 **TSDB**（時間序列資料庫）。一個指標由「**名稱 + 標籤**」決定，每次抓取就多記一筆（時間, 數值），排起來就是一條時間序列：

```
nginx_http_requests_total{job="cxcxc-web", instance="cxcxc-exporter:9113"}
  15:39:29 → 239
  15:39:34 → 240
  15:39:39 → 241 ...
```

- **名稱**說明「量的是什麼」
- **標籤**說明「是誰的」：`job` 是在設定檔取的名字，`instance` 是 Prometheus 抓取時自動加上的位址

exporter 的 `/metrics` 上只有 `nginx_http_requests_total 4`，沒有大括號；標籤是 Prometheus 存進來時加上去的。同一個名稱、不同標籤，就是不同的時間序列，監控很多台機器時就靠標籤分辨。

## 5. PromQL 與圖表

**PromQL** 是 Prometheus 的查詢語言，用來把 TSDB 裡的數字查出來：

| 查詢 | 意思 |
|---|---|
| `nginx_up` | 查最新的值 |
| `nginx_http_requests_total[1m]` | 取最近一分鐘的所有資料點，本身不能直接畫圖 |
| `rate(nginx_http_requests_total[1m])` | 最近一分鐘平均每秒增加多少 |
| `rate(...[1m]) > 5` | 加上比較條件，就是告警規則的條件 |

### rate 在圖上的樣子：一分鐘的平台

`rate(...[1m])` 算的是「**最近這一分鐘，平均每秒來了幾個請求**」。每個時間點都往回看一分鐘，就像一個只裝得下一分鐘的框，跟著時間一路往右移。

所以在圖上看到的不是一根尖刺，而是一塊**寬度剛好一分鐘的平台**。平台有多高代表來了多少請求，有多寬就是 `[1m]` 設的那一分鐘。改成 `[5m]` 的話，平台會變成五分鐘寬，但高度變矮，因為同樣的請求數被平均到更長的時間裡。

### 沒有資料不等於 0

網站停掉的那段時間，請求數的曲線是**斷掉**，不是掉到 0：exporter 讀不到 nginx，就沒有請求數可以算。判斷「掛了」要靠 `nginx_up == 0`，不能只看流量是不是 0。

Prometheus 內建的 Query／Graph 頁適合查詢和除錯；正式的儀表板通常用 **Grafana**，它一樣是向 Prometheus 送 PromQL 查詢，再畫成好看的圖表。

## 6. 告警規則與 Alertmanager

![告警規則的三種狀態](attachments/prometheus-alert-states.svg)

告警規則寫在獨立的檔案，一條規則有三個重點：

```yaml
- alert: CxcxcWebDown
  expr: nginx_up == 0     # 條件：查詢有結果就算成立
  for: 30s                # 持續 30 秒才算數
```

Prometheus 每隔一段時間（設定檔裡的 `evaluation_interval`）檢查一次規則：

| 狀態 | 意思 |
|---|---|
| **Inactive** | 條件不成立，平常該有的狀態 |
| **Pending** | 條件成立，但還沒持續滿 `for` 的時間 |
| **Firing** | 持續滿 `for`，正式告警 |

條件消失後，告警會**自動回到 Inactive**，不需要人去按關閉。

`for` 是用來過濾一閃而過的異常：設太短容易誤報，誤報一多大家就不看告警了；設太長則是真的出事時太晚才知道。

Prometheus 只負責「**判斷**」，不負責「**通知**」。Firing 的告警會交給 **Alertmanager**，由它做分組、去除重複、維修期間靜音，再發到 Email、Slack 等管道。

## Prometheus 不擅長的事

- **不存 log 文字**：它只存數字。要查錯誤訊息內容，要用 Loki、ELK 這類日誌系統。
- **不適合要求 100% 精確的資料**：例如計費。抓取有間隔、rate 是估算，適合看趨勢，不適合逐筆對帳。
- **單機儲存**：資料存在本機，預設只保留 15 天。要長期保存或多台合併，要另外搭 Thanos、Mimir 等方案。

## 總結：Prometheus 幫你做 vs 你自己顧

| Prometheus 幫你做 | 還是你自己顧 |
|---|---|
| 定時抓數字、存成時間序列 | 選對指標：`up` 和 `nginx_up` 看的是不同段 |
| 自動產生 `up`，抓不到就知道 | counter 要配 rate，不能直接看累計數 |
| 照規則判斷 Inactive／Pending／Firing | `for` 要設多長、門檻要多少 |
| 條件消失自動解除告警 | 通知要另外接 Alertmanager |
