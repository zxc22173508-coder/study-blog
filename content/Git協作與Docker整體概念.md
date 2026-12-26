---
title: Git、GitHub、CI/CD 與 Docker 整體概念
date: 2026-12-19
tags:
  - GitHub
  - Git
  - Docker
---

這週的課程：Git版本控制、Git 多人協作、用 Docker 做應用封裝。我把課程的內容整理成兩張概念圖：第一張以遠端儲存庫為中心，看一份程式從自己的電腦到上線經過哪些步驟；第二張專講 Docker，看程式怎麼被打包成容器。

這篇把兩張圖的概念寫下來，順便對照我自己的部落格是怎麼用到這些東西的。

## 四個目標

整套流程是為了做到這四件事：

| 目標 | 靠什麼 |
|---|---|
| 可追蹤：每次修改都有紀錄，可以回到任何一版 | Git |
| 可自動化：推上去就自動測試、建置、上線 | GitHub（GitHub Actions） |
| 可打包成容器：在哪台機器上跑都一樣 | Dockerfile |
| 避開敏感資料：金鑰、草稿不要被帶出去 | `.gitignore`、`.dockerignore` |

## 第一張圖：以遠端儲存庫為中心

遠端儲存庫（Repo，放在 GitHub 上）是整張圖的中心。自己的電腦、同事的電腦、自動化流程，全部都圍著它轉：程式推進去、從裡面拉出來，推進去的那一刻也會觸發自動化。

![第一張圖：以遠端儲存庫為中心的 Git 協作與 CI/CD 概念圖|760](attachments/git-cicd-docker-overview.png)

### ① 自己開發：單人 Git 流程

| 步驟 | 指令 | 做什麼 |
|---|---|---|
| 專案初始化 | `git init` | 產生 `.git` 資料夾，開始記錄 |
| 避開敏感資料 | `.gitignore` | 列出不進版控的檔案 |
| 關聯遠端 | `git remote add` | 告訴 Git 遠端儲存庫在哪 |
| 功能開發：新開分支 | `git switch -c 分支名` | 在分支上改，不直接動 main |
| 相關功能追加 | `git add` | 把改好的檔案放進暫存區（stage） |
| 功能確定 | `git commit` | 存成一筆紀錄 |
| 推入遠端 | `git push` | 把紀錄送上 GitHub |

`git add` 和 `git commit` 分成兩步，是因為可以先挑好要存哪些檔案，再一次確定。暫存區就像打包前的紙箱，裝好、檢查過才封箱。

部落格對應：我在本機的部落格資料夾寫筆記，commit 之後 push；`.gitignore` 擋掉 raw/、wiki/ 這些不公開的資料夾。

### ② 多人協作：發 PR、審查、合併

同事從遠端複製（`git clone`）或拉取（`git pull`）最新版本，各自開分支開發，做完推回去，但不直接合併進 main，而是走 Pull Request：

1. **同仁開發**：開分支 → `git add` → `git commit`
2. **推回並發 PR**：`git push` 之後在 GitHub 開 Pull Request
3. **審查**：組員看差異、留意見、核准
4. **合併**：分支併回 main

### ③ 自動化處理：用 GitHub Actions 做 CI/CD

如果上線全部靠人，要手動建置、手動檢查、手動上傳，漏一步就出錯。CI/CD 是把這些步驟寫成一條自動化流水線，每次推送都照同樣的順序跑一遍。GitHub Actions 就是 GitHub 內建、用來跑這條流水線的工具。

| | 全名 | 意思 | 在流水線裡負責 |
|---|---|---|---|
| CI | Continuous Integration，持續整合 | 每次推送都自動建置、自動測試，讓問題在上線前就被抓出來 | build、test |
| CD | Continuous Delivery／Deployment，持續交付／部署 | 通過測試的版本，自動送到要去的地方 | deploy |

流水線的設定檔放在 `.github/workflows/`，裡面寫明什麼事件會觸發，例如推送到 main，以及要依序通過哪幾關。前一關成功，後一關才會開始：

| 順序 | 關卡 | 屬於 | 做什麼 | 沒過會怎樣 |
|---|---|---|---|---|
| 1 | 封裝／編譯 build | CI | 把原始檔建成可以發布的成品，例如把 Markdown 轉成 HTML | 流水線停下 |
| 2 | 測試 test | CI | 自動檢查，例如每篇文章有沒有標題和日期 | 停下，不部署 |
| 3 | 部署 deploy | CD | 把通過的成品放上 GitHub Pages，或存進容器映像倉庫 | 不會執行到這裡 |

登入其他服務需要的身分憑證，放在 GitHub 的 Action variable（或 Secrets），流水線執行時才讀取，不寫進程式裡。

CI/CD 帶來的好處：

- **早發現**：推送後幾分鐘，錯誤就被測試擋下，不用等到讀者看到才發現。
- **每次都一樣**：步驟寫在檔案裡，不靠記憶，不會漏做。
- **壞的版本上不去**：test 沒過就不部署，網站維持上一個好的版本。

部落格對應：我的部落格 `deploy.yml` 就是一條小型的 CI/CD 流水線。推送到 main 就觸發，三個 job 依序是 build → test → deploy，後一關用 `needs` 等前一關成功。build 用 Quartz 把筆記轉成網頁；test 檢查每篇都有 `title` 和 `date`，缺了就失敗，deploy 不會執行，網站維持原本的版本；通過了才部署到 GitHub Pages。

## 第二張圖：應用封裝 Docker

![第二張圖：應用封裝 Docker 整體圖|760](attachments/docker-overview.png)

### 從 Dockerfile 到容器

主線只有一條：

**程式＋基底環境 → 寫成 Dockerfile → 建置成映像檔（image）→ 執行成容器（container）**

Dockerfile 是一份編排檔，告訴 Docker 怎麼把程式包起來：

| 指令     | 做什麼           |
| ------ | ------------- |
| `FROM` | 選基底環境         |
| `COPY` | 把程式或檔案植入進去    |
| `RUN`  | 執行額外指令，例如安裝套件 |
| `CMD`  | 容器啟動時要執行的程式   |

`.dockerignore` 和 `.gitignore` 一樣，列出不要打包進去的敏感資料。

映像檔做好之後有兩條路：推到**容器映像倉庫**保存，讓別台機器拉下來用；或直接執行成容器。

### 容器的操作

| 動作 | 指令 |
|---|---|
| 建立並啟動容器 | `docker run`（`-v` 檔案映射、`-p` Port 映射） |
| 列出容器 | `docker ps` |
| 看紀錄 | `docker logs 容器` |
| 進入容器 | `docker exec -it 容器 bash` |
| 關閉／開啟／刪除 | `docker stop`／`docker start`／`docker rm` |

### 多容器編排：docker compose

一個應用常常不只一個容器，例如網站加資料庫。把多個容器的設定寫進 `docker-compose.yml`，就能一起管理：

| 動作 | 指令 |
|---|---|
| 啟動 | `docker compose up -d` |
| 查看 | `docker compose ps` |
| 看紀錄 | `docker compose logs` |
| 關閉並刪除 | `docker compose down` |

### 把兩張圖接起來：用 CI/CD 自動打包 image

「自動化 → 儲存 → 容器映像倉庫」那條線，我一開始看不懂，後來弄清楚是這個意思：GitHub Actions 可以自動把推上去的程式打包成 image，存進映像倉庫。這其實就是同一條 CI/CD 流水線，只是最後的成品從網頁換成了 image：

1. **git push**：程式和 Dockerfile 一起推到 GitHub
2. **Actions 觸發**：開一台臨時機器，把程式抓下來
3. **自動測試**：沒過就停，不打包
4. **docker build**：照 Dockerfile 打包成 image
5. **docker login＋push**：用身分憑證登入，推到映像倉庫（例如 Docker Hub）
6. **別台機器**：`docker pull` 下來，`docker run` 跑成容器

重點是 Dockerfile 要跟程式一起放在倉庫裡，Actions 才知道怎麼打包。推進倉庫的是做好的 image，程式原檔還是留在 GitHub。

## 一句話記住

自己用 Git 記錄、跟同事用 PR 協作、推上去交給 GitHub Actions 的 CI/CD 流水線自動建置、測試和部署，要在哪都跑得一樣就用 Docker 打包成容器。
