---
title: AWS CI/CD 整體概念：CodeCommit、CodePipeline、CodeBuild 與 Amplify
date: 2027-01-01
tags:
  - AWS
  - 雲端架構
  - 學習筆記
---

本篇整理在 AWS 上做 CI/CD 的整體概念：文章一推送，後面的**檢查、建置、上線**自動跑完，哪一關出錯就停在那一關，壞的版本上不了線。

課程中我實際把一個 Quartz 部落格從 GitHub（見 [[Git協作與Docker整體概念]]）搬到 AWS，之後每次更新只要「改文章 → 提交 → 推送 → 等兩關綠燈」。

![文章改好推上去，網站自己更新](attachments/cicd-flow.png)

依照上面這張圖，分為五個主題（S3 成品桶負責流水線各關之間交接檔案，見第 3 節），最後再和 GitHub 的做法對照：

1. **CodeCommit**：放文章和程式的地方
2. **CodeBuild 與 buildspec**：真正動手做網站的地方
3. **CodePipeline**：有新版就自動接力
4. **檢查閘門與找錯**：壞的文章怎麼被擋下來
5. **分支與 PR**：多人一起改，集中在同一處看

## 1. CodeCommit：放文章和程式的地方

CodeCommit 是 AWS 的 Git 儲存庫，用法和 GitHub 一樣，也是 `git push`、`git pull`。整條流水線的起點就是它：文章推進 CodeCommit 的 main 分支，後面才會開始動。

### 在 CloudShell 裡操作

這次所有 git 指令都在 **CloudShell** 裡打。CloudShell 是 AWS 主控台內建的終端機，點右上角的圖示就會開一台小型 Linux 環境：

- **不用在自己電腦裝東西**：git、AWS CLI、Node.js 都已經裝好。
- **身分直接沿用主控台**：用誰登入主控台，CloudShell 裡的 `aws` 和 `git` 指令就以誰的身分執行，不用設定存取金鑰。
- **家目錄會保留**：關掉再打開，檔案還在（有 1 GB 免費空間），所以可以把部落格 clone 在裡面當本地資料夾。
- **每個區域各自一台**：在哪個區域打開，就是那個區域的 CloudShell，檔案不會跨區共用。

### 本地和遠端

- **本地倉庫**：CloudShell 裡的部落格資料夾，在這裡改文章、提交。
- **遠端倉庫**：CodeCommit，`git push` 把提交送上來。

流水線盯的是 CodeCommit 的 main 分支，所以「推上 main」或「合併到 main」都會觸發。

## 2. CodeBuild 與 buildspec：真正動手做網站的地方

CodeBuild 會開一台臨時的建置環境，照著儲存庫裡的 `buildspec.yml` 一步一步做，做完機器就收掉，不用自己管伺服器。

### 四個階段

| 階段 | 做什麼 | 失敗的話 |
|---|---|---|
| install | 指定 Node.js 版本，`npm ci` 安裝套件 | 後面都不跑 |
| pre_build | 檢查每篇文章有沒有 `title` 和 `date` | **build、post_build 直接跳過** |
| build | `npx quartz build`，把 Markdown 做成 `public/` 裡的網頁 | 不部署 |
| post_build | 把 `public/` 壓縮 → 向 Amplify 要上傳位置 → 上傳 → 每 5 秒問一次部署結果 | Amplify 回報失敗就亮紅燈 |

### 給 CodeBuild 剛好的權限

CodeBuild 戴著一個 IAM 角色工作。這個角色在 AWS 四百多個服務裡只開了 4 個，每一個都限定到名稱：寫日誌只能寫這個專案的日誌群組、拉程式碼只能拉這一個儲存庫（能拉不能推）、部署只能部署 Amplify、S3 只能讀寫流水線專用的成品桶。

就算建置環境被入侵，對方也做不了別的事；代價是名稱要照打，打錯就沒有權限。信任政策、許可政策和最小權限的細節，整理在 [[IAM整體概念]]。

## 3. CodePipeline：有新版就自動接力

CodePipeline 把上面幾關串成一條流水線。這次只有兩關：**Source**（從 CodeCommit 拿程式碼）和 **Build**（交給 CodeBuild）。

### 流水線怎麼知道有新版

建立流水線時勾「建立 EventBridge 規則」，AWS 會自動建一條規則監看 CodeCommit 的 main，一有推送就啟動流水線，不用定時去問。

### 程式碼放在哪裡、CodeBuild 從哪裡拿

程式碼本身一直放在 CodeCommit。流水線每跑一次，會把這次的檔案拷一份放到 S3 的**成品桶**，各關透過這個桶交接。所以 CodeBuild 從哪裡拿程式碼，要看是誰叫它跑的：

| 誰叫 CodeBuild 跑 | 程式碼怎麼來 |
|---|---|
| 自己在 CodeBuild 按「開始建置」 | CodeBuild 直接到 CodeCommit 拉程式碼 |
| 流水線觸發 | Source 把這次的提交打包成 zip 放進 S3 成品桶，CodeBuild 再從 S3 下載 |

流水線各關不直接互傳檔案，統一透過成品桶交接，每次執行用的是哪一版也留在桶裡。做好的網站則不會放回 S3，而是在 post_build 直接上傳到 Amplify。

## 4. 檢查閘門與找錯

### 壞的文章怎麼被擋下來

我故意推了一篇沒有 `date` 的文章，結果：

- 流水線 Source 綠燈、Build **紅燈**。
- CodeBuild 的 PRE_BUILD 階段失敗，BUILD、POST_BUILD 根本沒跑。
- 網站一直停在上一個好的版本，讀者看不到任何錯誤。

把檢查放在最前面，壞東西就上不了線。紅燈不可怕，可怕的是沒有燈就上線。

### 找錯的順序

1. **流水線**：看哪一關紅燈。
2. **CodeBuild 階段詳細資訊**：看哪一個階段失敗。
3. **建置日誌（CloudWatch Logs）**：看哪一行出錯。這次日誌直接寫出「缺或格式錯誤 date」和檔名。

## 5. 分支與 PR

多人一起寫的時候，不直接改 main，而是：

1. 開一個新分支，在分支上改、提交、推送。
2. 在 CodeCommit 開**提取請求（Pull Request）**，目的地選 main、來源選自己的分支。
3. 在「變更」分頁看改了哪幾行，沒有衝突就可以合併。
4. 合併到 main 之後，流水線自己跑、網站自己更新。

合併到 main 對流水線來說就是一次推送，所以跟直接推 main 一樣有檢查把關。

## 和 GitHub 做法對照

![同一個部落格，兩種做法](attachments/cicd-compare.png)

| 要做的事               | GitHub 做法      | AWS 做法          |
| ------------------ | -------------- | --------------- |
| 放程式和文章             | GitHub         | CodeCommit      |
| 決定「有新版就跑一次」、排順序    | GitHub Actions | CodePipeline    |
| 檢查、把 Markdown 做成網頁 | GitHub Actions | CodeBuild       |
| 放網站、給網址            | GitHub Pages   | Amplify         |
| 看每一關的紀錄            | Actions 的執行頁面  | CloudWatch Logs |

最大的差別是：GitHub Actions 一個服務做的事，在 AWS 拆成 **CodePipeline（排順序）** 和 **CodeBuild（真正動手做）**。拆開之後每一關都可以單獨換掉，例如來源從 CodeCommit 換成 GitHub，後面不用改。代價是要設定的東西變多，每一個服務都要給它剛好的權限。

## 小結

- **檔案的路線**：CodeCommit → S3 成品桶 → CodeBuild → Amplify。CodePipeline 不碰網站本身，只負責指揮 Source、Build 兩關依序開工。
- **每一關都要說清楚自己要什麼**：CodePipeline 靠 EventBridge 知道有新版，CodeBuild 照 buildspec 做事、戴 IAM 角色拿權限，缺一樣就紅燈。
- **檢查放在最前面**：壞文章在 PRE_BUILD 就被擋下，網站停在上一個好版本；出錯時照「流水線 → 階段 → 日誌」的順序找。
- **和 GitHub 比**：服務拆開設定比較麻煩，但每一關都能單獨替換，權限也能各自收到最小。
