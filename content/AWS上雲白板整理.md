---
title: AWS 上雲課程白板整理：EC2、VPC、監控與部署
date: 2026-12-21
tags:
  - AWS
  - 雲端架構
  - 學習筆記
draft: true
---

這天的課老師畫了好幾面白板，內容看起來很多，整理後其實只有四個主題：

1. **EC2**：一台雲端主機由哪些元件組成
2. **VPC**：請求怎麼走進來，VPC 又怎麼跟外面連
3. **CloudWatch**：怎麼知道主機和程式出了問題
4. **開發到部署**：把前面三個主題串成完整的工作流程

下面每個主題先放一張我重畫的圖，再寫重點。

## 1. EC2 主機的組成

![EC2 主機元件圖](attachments/aws-01-ec2.svg)

老師一開始先用熟悉的虛擬化概念，再一個一個對應到 AWS 的名稱：

| 一般虛擬化 | AWS 名稱 | 說明 |
|---|---|---|
| 虛擬機 | Instance（EC2） | 雲端上的一台主機 |
| 虛擬硬碟 | EBS | 掛在主機上的硬碟 |
| 虛擬映像 | AMI | 開機用的範本（作業系統加預裝軟體） |
| 虛擬鏡像平台 | Marketplace | 挑 AMI 的地方，官方或廠商做好的都有 |
| 網卡 | ENI | IP 掛在網卡上，不是直接掛在主機上 |
| 防火牆 | Security Group | 套在網卡上，決定哪些流量能進出 |
| 金鑰 | Key pair | 用來 SSH 登入主機 |
| 命名 | Tag | 幫資源貼標籤 |

### IP 有兩種

- **臨時公有 IP**：系統自動配發。主機停止後再開機，IP 就會變。
- **彈性 IP（Elastic IP）**：固定的公有 IP，要另外申請，綁上去就不會變。

### Tag 不只是取名字

- **權限**：可以設定「只有某專案的人能動貼了某 tag 的機器」。
- **分帳**：用 cost allocation tag 按部門或專案拆帳，看各自花了多少錢。

### 硬碟：EBS 和 Instance store

- **EBS** 是持久硬碟，關機後資料還在。可以選硬碟種類（gp3、io2 等，差在效能和價格），也可以用 Snapshot 定期備份。
- **Instance store** 是主機本身附的暫存碟，**關機後資料就消失**，只適合放暫存資料。

### 買主機的三種方式

- **On-Demand**：用多少付多少，最彈性也最貴。
- **Reserved**：先承諾用 1 年或 3 年，換取折扣。
- **Spot**：使用 AWS 閒置的機器，非常便宜，但隨時可能被收回，適合可以中斷的工作。

規格名稱的讀法：以 `t3.micro` 為例，`t` 是家族，`3` 是世代，`micro` 是大小。計費方面，主機停止後不收運算費，**但 EBS 硬碟還是照收**。

### 兩個自動化工具

- **User data**：主機第一次開機時自動執行的腳本，可以拿來自動安裝軟體。
- **Metadata**（`169.254.169.254`）：主機向自己查詢資訊的特殊位址，例如查自己的 IP、所在區域。

## 2. VPC：流量路徑與對外連線

![VPC 流量路徑與對外連線](attachments/aws-02-vpc.svg)

### 一個請求怎麼走進來

```
Request → Internet Gateway → Route Table → NACL → Subnet → Security Group → Application
```

這條路上有**兩層防火牆**，是這單元最重要的觀念：

| | NACL | Security Group |
|---|---|---|
| 守在哪裡 | 子網路的邊界 | 主機（網卡）上 |
| 狀態 | 無狀態：進、出規則要分開設 | 有狀態：允許進來的連線，回應會自動放行 |

對外開放的網站主機放在 **public subnet**，概念類似傳統機房的 DMZ。後端和資料庫放在 **private subnet**，外面連不進來。

### VPC 跟外面連線的四種方式

- **NAT Gateway**：讓 private subnet 的主機可以出去上網（例如更新套件），但外面連不進來。
- **VPC Endpoint**：用內網直接連到 S3 這類 AWS 服務，不必繞到網際網路。
- **VPC Peering**：用內網把兩個 VPC 接起來，例如連到廠商的 VPC。注意它**不能轉接**：A 接 B、B 接 C，A 還是到不了 C。
- **VPC Sharing**：同一個組織內，把一個 VPC 的子網路分享給其他帳號使用，讓多個應用團隊共用同一個網路平台。

另外，**VPC Flow Logs** 會記錄連線紀錄（誰連了誰、通過還是被擋），但不記錄傳輸內容。

## 3. CloudWatch 監控流程

![CloudWatch 監控流程](attachments/aws-03-cloudwatch.svg)

整條流程：EC2 上的程式產生 log，Agent 收集後送到 CloudWatch 變成指標（Metric）。指標往兩個方向用：

- **Dashboard**：把指標畫成圖表，隨時看。
- **Alarm**：超過門檻就觸發，可以寄 Email 通知人，也可以啟動自動化處理。

自動化處理就是 **Event-driven 架構**：事件發生後自動觸發下一個動作，例如 CPU 太高就自動加開主機，不用等人處理。

**Agent 是重點**：EC2 預設只看得到從外面量得到的數字（CPU、網路流量）。**記憶體和硬碟使用率要裝 CloudWatch Agent 才拿得到**，程式的 log 也要靠 Agent 送上去。

容易搞混的另一個服務是 **CloudTrail**：

- **CloudWatch** 看系統**狀態**：機器忙不忙、有沒有出錯。
- **CloudTrail** 記錄**人的操作**：誰在什麼時間做了什麼事。

## 4. 從開發到部署總覽

![從開發到部署總覽](attachments/aws-04-devops.svg)

最後一面白板把前面的內容串在一起。Git 協作和 CI/CD 的細節，我在 [[Git協作與Docker整體概念|從 git push 到容器]] 寫過，這裡只記跟 AWS 接起來的部分。

**開發流程（上排）**

- 每個人開自己的分支寫程式，用 `add`、`commit` 存版本。
- 寫完發 **PR**（Pull Request）請人審核。兩個人改到同一段程式碼時會產生**衝突**，要手動處理後才能合併。
- 推上 GitHub 後，經過**測試、打包、儲存**，再自動部署。這就是 CI/CD 的概念。

**部署進 AWS 帳號（下方）**

- 分成**測試環境**和**正式環境**兩套，外部使用者只連得到正式環境。
- 主機用 **IAM Role** 取得權限（例如讀取 S3），不用把帳號金鑰寫在程式裡。這是資安上的標準做法。
- **S3** 用來放資料備份。
- **Budgets** 搭配 tag 控管每個專案的花費，呼應第 1 節講的 tag 分帳。
- **CloudWatch** 監控狀態，**CloudTrail** 留下行為紀錄。
- 白板左上還提到 Prometheus 加上圖表工具（通常是 Grafana），是 CloudWatch 以外常見的開源監控組合。

## 還沒弄懂的地方

白板上有幾個小圖字跡太潦草，我沒有放進這篇：

- VPC 那面白板右下角的兩個黑色小圖（有 Fw 字樣）
- 左上角一個多條箭頭指向同一個中心的圖，我猜是 Transit Gateway，但還沒確認

之後跟老師確認了再補上。

## 下一步

看完白板以為懂了，實際設定才會卡住。接下來想在主控台實際做一次：

- 建一個有 public 和 private subnet 的 VPC，分別設定 NACL 和 Security Group
- 讓 private subnet 的主機透過 NAT Gateway 連外，再用 VPC Endpoint 連 S3
- 在 EC2 裝 CloudWatch Agent，設一個 Alarm 寄 Email
