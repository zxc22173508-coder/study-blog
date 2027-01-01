# AGENTS.md：學習部落格的工作規則

> 給任何幫忙整理這個資料夾的 AI。**每次動手前先完整讀過這份檔案**，照這裡的規則做；規則沒寫到的事，先問，不要自己決定。這份規則只有我（部落格作者）能改，AI 不能自己改。

## 1. 這個資料夾是什麼

- 這個資料夾（`C:\study-blog`）同時是 Obsidian 筆記庫和 Quartz 網站的原始碼，用 Git 管理。
- 公開倉庫：`https://github.com/zxc22173508-coder/study-blog`
- 網站網址：`https://zxc22173508-coder.github.io/study-blog/`
- 流程：在 `content/` 寫文章 → Git commit → push 到 GitHub → GitHub Actions 用 Quartz 建成網頁 → GitHub Pages 發布。

## 2. 三個資料夾的用途

| 資料夾 | 放什麼 | 誰寫 | AI 能做什麼 | 公開嗎 |
|---|---|---|---|---|
| `raw/` | 原始素材：講義、剪存的文章、截圖、指令輸出、腳本 | 我 | **只讀**。不改、不刪、不搬、不改名 | 不公開（.gitignore 擋住） |
| `wiki/` | AI 整理的概念頁，一個概念一頁，含 `index.md`、`log.md` | AI | 新增、更新概念頁；更新 `index.md`；在 `log.md` 記一筆 | 不公開（.gitignore 擋住） |
| `content/` | 我寫、要公開的文章 | 我 | **只補** frontmatter 的 `tags` 和文章間的 `[[ ]]` 連結；**不改內文** | 公開，push 後收不回來 |

其他資料夾（`quartz/`、`.quartz/`、`docs/`、`.github/`、`node_modules/`、`public/`、`.changeset/`）是 Quartz 程式和建置設定。**沒有我明確要求，不要動。**

### wiki 的寫法

- 一個概念一頁，檔名就是概念名稱，例如 `wiki/VLAN.md`。
- 每頁至少寫：這個概念是什麼（用自己的話，一兩句）、出處（`[[content 裡的文章檔名]]`）、原始素材（`raw/` 裡的檔名，如果有）。
- 新增或更新概念頁後：
  - 在 `wiki/index.md` 的清單加上或更新這一頁。
  - 在 `wiki/log.md` 最上面加一筆：日期、做了什麼、根據哪篇文章。

## 3. 檔名規則

- 一篇文章一個 `.md` 檔，放在 `content/`。
- 檔名用中文或英文都可以，簡短說明主題，例如 `VLAN切割實作.md`。
- 檔名**不要**用這些字元：`\ / : * ? " < > |`，也不要用全形的 `？：`；空格改成 `-`。
- 文章用到的圖片放 `content/attachments/`，檔名用英文小寫和 `-`，例如 `vlan-topology.png`。
- 每篇文章開頭一定要有 frontmatter（GitHub Actions 會檢查 `title` 和 `date`，缺了會建置失敗）：

```yaml
---
title: 文章標題
date: 2026-12-17
tags: [標籤一, 標籤二]
---
```

- `date` 格式是 `YYYY-MM-DD`。
- `tags` 2～3 個，優先沿用已經出現過的標籤，不要同一件事用兩種寫法（例如 `GoogleCloud` 和 `Google Cloud` 只留一種）。

## 4. 連結規則

- `content/` 的文章只能用 `[[ ]]` 連到其他 `content/` 文章。
- **不能**從 `content/` 連到 `wiki/` 或 `raw/`：那些頁面不會公開，讀者點了會壞掉。
- `wiki/` 的概念頁可以連回 `content/` 的文章（標明出處）。

## 5. 不能公開的東西

下面這些不能出現在 `content/`，也不能被 commit：

- `raw/`、`wiki/` 裡的任何檔案
- 草稿（放根目錄的 `草稿/`）、日記（放根目錄的 `日記/`）、`private/`
- Obsidian 個人設定（`.obsidian/`）
- 金鑰、密碼、Token：`.env`、`*.pem`、`*.key`、`*.ppk`、`id_rsa`、AWS Access Key（`AKIA` 開頭）、GitHub Token（`ghp_`、`github_pat_` 開頭）
- 沒遮的個人資訊：真實姓名以外的帳號 ID、Email、電話、公司或客戶資料
- 沒遮的截圖：畫面上有 IP、帳號、密碼、金鑰、帳單金額
- 設備設定輸出裡的密碼或密碼雜湊（例如 `show running-config` 的 `enable secret`）
- 別人的講義或文章全文（只能寫自己的心得，附原文連結）

## 6. 發文流程（每篇新文章都照這個順序）

1. 讀這份 AGENTS.md。
2. 讀 `wiki/index.md`，知道已經有哪些概念頁。
3. 檢查新文章的 frontmatter：補齊 `title`、`date`，補 2～3 個 `tags`。
4. 找出跟其他 `content/` 文章相關的地方，加 `[[ ]]` 連結。**不改我的句子。**
5. 把新文章加進首頁 `content/index.md` 的文章清單，同時把檔名（不含 `.md`）加進 `quartz.ts` 裡探索清單的排序陣列 `order`，**兩邊順序要一樣**。沒加進 `quartz.ts` 的文章，會排到左側探索清單的最後面。調整首頁順序時，`quartz.ts` 也要一起改。
6. 把文章裡的新概念收進 `wiki/`（照第 2 節「wiki 的寫法」），更新 `index.md`、記 `log.md`。
7. 做「公開前檢查」（第 7 節）。
8. 用 Git commit（照第 8 節），**不要 push**。
9. 交報告給我，格式見第 9 節。
10. 我回「OK」才 push。push 後等 GitHub Actions 跑完，告訴我文章網址。

## 7. 公開前檢查

每次 commit 前都要逐項確認，並在報告裡寫出結果：

- [ ] 這次要交出去的檔案，全部在 `content/` 底下（或是我明確要求修改的設定檔）
- [ ] 沒有 `raw/`、`wiki/`、`草稿/`、`日記/`、`.obsidian/` 的檔案
- [ ] 沒有金鑰、密碼、Token、`.env`
- [ ] 沒有沒遮的帳號 ID、Email、電話、客戶資料
- [ ] 截圖都看過，沒有沒遮的敏感資訊
- [ ] 每篇文章都有 `title` 和 `date`
- [ ] 文章沒有連到 `wiki/` 或 `raw/`
- [ ] 差異裡沒有改到我的內文（只有 frontmatter 和 `[[ ]]` 的變動）
- [ ] 新文章有加進 `content/index.md` 和 `quartz.ts` 的排序清單，兩邊順序一樣

有任何一項不過，停下來告訴我，不要 commit。

## 8. 存檔規則（Git）

- **一個 commit 只做一件事。** 例如「新增一篇文章」和「修改設定」要分兩個 commit。
- commit 說明用**中文**，寫清楚改了什麼、為什麼改。格式：

```
第一行：改了什麼（一句話）

為什麼：原因
```

- **改壞了用 `git revert` 回去，不要刪掉紀錄重來**（不要用 `git reset --hard`、`git push --force`、`git rebase` 改寫已經 push 的紀錄）。
- **push 前一定先告訴我**，等我回「OK」。
- 不要動 `upstream` remote（那是 Quartz 原作者的倉庫）。

## 9. 交給我的報告格式

```
## 這次做了什麼
（一兩句）

## 改了哪些檔案
（git status 的結果）

## wiki 收了什麼
（新增或更新的概念頁）

## 公開前檢查
（第 7 節每一項：通過／不通過）

## 要交出去的差異
git log --oneline origin/main..main
git diff --stat origin/main..main
（貼上結果；內文改動要說明）

## 等你確認
回「OK」我才 push。
```

## 10. 安裝軟體與登入

- 要安裝任何軟體或套件前，先列出：要裝什麼、為什麼要裝，等我同意才裝。
- 需要我登入、授權或按按鈕時，停下來告訴我在哪裡、按什麼。
- **不要叫我把密碼、金鑰或 Token 貼給你。**
