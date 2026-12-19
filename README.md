# 網工班學習歷程：學習部落格

用 Obsidian 寫文章，Git 存檔，推上 GitHub 後由 GitHub Actions 用 Quartz 自動建成網站，發布在 GitHub Pages。

- 網站：https://zxc22173508-coder.github.io/study-blog/
- 倉庫：https://github.com/zxc22173508-coder/study-blog
- 工作規則：[AGENTS.md](AGENTS.md)（AI 每次動手前先讀）

## 資料夾怎麼分

| 資料夾 | 用途 | 公開嗎 |
|---|---|---|
| `content/` | 我寫的文章 | 公開 |
| `raw/` | 原始素材：講義、剪存的文章、截圖、腳本，只收不改 | 只在我電腦 |
| `wiki/` | AI 整理的概念頁，一個概念一頁；`index.md` 是目錄、`log.md` 是工作日誌 | 只在我電腦 |
| `草稿/`、`日記/` | 還沒要公開的東西（需要時自己建資料夾） | 只在我電腦 |
| `quartz/`、`.quartz/`、`docs/`、`.github/` | Quartz 程式和自動建置設定，平常不用動 | 進倉庫，但不是文章 |

哪些東西不會進倉庫，看 `.gitignore`。

## 第一次使用

1. 打開 Obsidian →「開啟資料夾作為筆記庫」→ 選 `C:\study-blog`。
2. 左側檔案清單應該看得到 `content`、`raw`、`wiki`，看不到 `node_modules`、`quartz` 這些程式資料夾（已在 `.obsidian/app.json` 設定排除）。

## 寫一篇新文章

1. 在 Obsidian 的 `content/` 新增一個 `.md` 檔。
2. 開頭貼上 frontmatter，`title` 和 `date` 一定要有（GitHub Actions 會檢查）：

   ```yaml
   ---
   title: 文章標題
   date: 2026-12-17
   tags: [標籤一, 標籤二]
   ---
   ```

3. 寫內文。參考資料先丟進 `raw/`。
4. 請 AI 照 `AGENTS.md` 的「發文流程」處理：補標籤和連結、把概念收進 `wiki/`、做公開前檢查、commit、交報告。
5. 看報告，確認要交出去的檔案和差異都對，回「OK」。
6. push 後到 GitHub 的 **Actions** 分頁看建置，綠色勾勾就代表上線了（約 1～3 分鐘）。

## 自己用 Git 的常用指令

在 `C:\study-blog` 開 PowerShell：

| 想做的事 | 指令 |
|---|---|
| 看哪些檔案有改 | `git status` |
| 看還沒 push 的 commit | `git log --oneline origin/main..main` |
| 看要交出去的檔案清單 | `git diff --stat origin/main..main` |
| 存檔（一次只做一件事） | `git add 檔案` 然後 `git commit -m "改了什麼" -m "為什麼：原因"` |
| 送上 GitHub | `git push` |
| 改壞了，撤回某個 commit | `git revert <commit 編號>` |

改壞了用 `git revert`，不要刪紀錄重來。

## 在自己電腦先預覽網站（選用）

```powershell
node quartz/bootstrap-cli.mjs build --serve
```

然後打開 http://localhost:8080/ （本機預覽不用加 /study-blog/）。按 `Ctrl + C` 結束。

## 出問題時

| 狀況 | 先看哪裡 |
|---|---|
| Actions 出現紅色叉叉 | 點進失敗的那次，看哪一步出錯。最常見：文章少了 `title` 或 `date` |
| 網站沒更新 | Actions 是否跑完；瀏覽器按 `Ctrl + F5` 重新整理 |
| 文章裡的連結點了 404 | 是不是連到 `wiki/` 或 `raw/`（那些不會公開） |
| 不小心把不該公開的東西 push 了 | 先 `git revert` 撤回，再告訴 AI 協助檢查；金鑰類要到原服務立刻停用重發 |
