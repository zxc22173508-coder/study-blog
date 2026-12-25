---
title: VMware vSphere Lab：巢狀虛擬化、iSCSI 共用儲存與 vMotion／HA／FT
date: 2026-12-25
tags: [VMware, 虛擬化]
---

這篇是我在網工班 VMware 課程實作的 Lab 紀錄。整個環境跑在一台筆電上：用 VMware Workstation 開出網域控制站和兩台 ESXi，再把 vCenter 裝進其中一台 ESXi，組成叢集、接上 iSCSI 共用儲存，最後用一台測試機練習 FT 故障切換。

做完回頭整理，我最想弄清楚的是每個元件為什麼要這樣擺，以及哪裡是這個架構的弱點。所以這篇先講環境和實作步驟，再講背後的觀念。

## 架構圖

![VMware vSphere Lab 架構圖](attachments/vmware-lab-architecture.png)

一句話：一台實體筆電上跑三台虛擬機（AD、兩台 ESXi），vCenter 再巢狀跑在 esxiv701 裡面，兩台 ESXi 透過 iSCSI 共用儲存組成 HA 叢集。

## 環境與規格

| 機器 | 跑在哪裡 | CPU | RAM | 硬碟 | IP | 角色 |
|---|---|---|---|---|---|---|
| ad2016v7 | Workstation | 2 | 2 GB | 60 GB | 192.168.154.100 | Windows Server 2016：AD、DNS、iSCSI Target |
| esxiv701 | Workstation | 2 | 14 GB | 200 GB | 192.168.154.101 | ESXi 7.0.3，上面跑 vCenter |
| esxiv702 | Workstation | 2 | 8 GB | 200 GB | 192.168.154.102 | ESXi 7.0.3，叢集第二台主機 |
| vcsav7 | esxiv701 裡面 | 2 | 10 GB | | 192.168.154.250 | vCenter Server Appliance 7 |
| vm01 | 叢集裡 | 1 | 1 GB | 6 GB | 192.168.154.11 | CentOS 6 測試機，用來練 FT |

所有機器都在同一個網段 192.168.154.0/24，網域是 ckc102lab04.local。

## 實作步驟

### 1. 建網域控制站和 DNS

- 在 Workstation 裝 Windows Server 2016，安裝 AD DS 和 DNS，建立網域 ckc102lab04.local。
- 在 DNS 建好四台機器（ad2016v7、esxiv701、esxiv702、vcsav7）的**正向紀錄**（名稱 → IP），再建反向對應區域，補上**反向紀錄**（IP → 名稱）。

![伺服器管理員：AD DS、DNS、檔案和存放服務](attachments/vmware-step1-server-manager.png)

![DNS 正向對應區域的 A 紀錄](attachments/vmware-step1-dns-forward.png)

![DNS 反向對應區域的 PTR 紀錄](attachments/vmware-step1-dns-reverse.png)

### 2. 安裝兩台 ESXi

- 在 Workstation 建兩台 VM 安裝 ESXi 7.0.3，設定固定 IP 和主機名稱。
- 在 ESXi Host Client 的「安全性和使用者 → 驗證」把主機加入 AD 網域。

![esxiv701 主控台：ESXi 7.0.3 與管理位址](attachments/vmware-step2-esxi-dcui.png)

![esxiv701 已加入 AD 網域](attachments/vmware-step2-esxi-join-ad.png)

### 3. 在 esxiv701 上部署 vCenter

- 先把 esxiv701 的記憶體調到 16 GB，讓部署 vCenter Server Appliance 時有足夠資源。
- 部署完成、確認 DNS 正反向解析都正確後，再把 esxiv701 調回 14 GB。

![vcsav7 跑在 esxiv701 上](attachments/vmware-step3-vcsa.png)

### 4. 在 vCenter 建資料中心和叢集

- 用 vSphere Client 登入 vCenter，建立資料中心「DC」和叢集，把兩台 ESXi 加進叢集。

![叢集裡的兩台 ESXi 主機](attachments/vmware-step4-cluster-hosts.png)

### 5. 設定網路

每台 ESXi 建 4 個標準交換器，每種流量走自己的網卡：

| 交換器 | 實體網卡 | 用途 | VMkernel |
|---|---|---|---|
| vSwitch0 | vmnic0 | 管理 ＋ FT 記錄流量 | vmk0（.101 / .102） |
| vSwitch1 | vmnic1 | iSCSI | vmk1（.51 / .52） |
| vSwitch2 | vmnic2 | vMotion ＋ 管理 | vmk2（.61 / .62） |
| vSwitch3 | vmnic3～5 | VM 對外流量（production） | 無 |

![esxiv701 的 vSwitch0～3](attachments/vmware-step5-vswitches.png)

### 6. 接上 iSCSI 共用儲存

- 在 ad2016v7 用 StarWind 建立 iSCSI Target，切出三個 LUN（20 GB、1 GB、20 GB）。
- 每台 ESXi 新增 iSCSI 軟體介面卡，在「動態探索」填入 Target 的位址 192.168.154.100:3260。
- 重新掃描後把 LUN 格式化成 VMFS 6，得到兩台主機共用的資料存放區 netstore、netstore2。

![StarWind：3 個 LUN 與兩台 ESXi 的 iSCSI 連線](attachments/vmware-step6-starwind.png)

![ESXi 的 iSCSI 軟體介面卡與動態探索](attachments/vmware-step6-iscsi-adapter.png)

![叢集的 4 個資料存放區](attachments/vmware-step6-datastores.png)

### 7. 開 HA 和 FT，測試故障切換

- 叢集開啟 vSphere HA，建立 vm01 並開啟 FT。

![vm01 有主要和次要兩份，FT 已啟用](attachments/vmware-step7-ft-vms.png)
- **測試**：vm01 的主要副本在 esxiv702、次要副本在 esxiv701。把 esxiv702 關掉，esxiv701 上的次要副本立刻變成主要副本，vm01 繼續執行沒有中斷。esxiv702 開回來之後，FT 在它上面重新建立次要副本。

![FT 故障切換測試的三個階段](attachments/vmware-ft-test.png)

![測試後，vm01 的主要副本在 esxiv701 上](attachments/vmware-step7-ft-host.png)

## 觀念整理

### 巢狀虛擬化

ESXi 本來應該直接裝在實體伺服器上，這裡把它裝成 Workstation 的虛擬機，再在 ESXi 裡面開虛擬機，叫做**巢狀虛擬化**。這個 Lab 有三層：

![巢狀虛擬化：一台筆電裡有三層](attachments/vmware-nested-layers.png)

1. 實體主機：筆電 ＋ VMware Workstation
2. 第 1 層 VM：ad2016v7、esxiv701、esxiv702
3. 第 2 層 VM：vcsav7、vm01、vCLS（跑在 ESXi 裡面）

好處是一台筆電就能練完整的 vSphere 環境；代價是效能打折，記憶體要算得很精。

### DNS 是 vCenter 的前提

vCenter 用完整網域名稱（FQDN）辨識自己和每台主機，安裝時會檢查正向、反向解析是否一致。任何一筆查不到或對不上，安裝和加入主機都可能失敗，所以 DNS 一定要最先做好。

### vSwitch 和 VMkernel 介面卡

- **vSwitch（虛擬交換器）**：把 VM 和主機接到實體網卡（vmnic），概念跟實體交換器一樣。交換器和 VLAN 的基礎可以參考 [[CCNA綜合Lab|CCNA 綜合 Lab]]。
- **VMkernel 介面卡（vmk）**：主機自己的流量出入口，例如管理、iSCSI、vMotion、FT。每個 vmk 可以勾選要承載哪些服務。

![每台 ESXi 的網路：4 個 vSwitch](attachments/vmware-network-vswitch.png)

把流量分開有三個好處：大流量（vMotion、iSCSI）不會擠掉管理連線；出問題時容易判斷是哪一段；管理開在兩個 vmk 上，其中一條線斷了，vCenter 和 HA 還有另一條路可以聯絡主機。

### 為什麼一定要共用儲存

VM 的檔案如果只放在某台主機的本機硬碟上，那台主機掛掉時，別台根本讀不到這些檔案，HA 就沒辦法在別台把 VM 重新開機。檔案放在兩台都看得到的 iSCSI 共用儲存上，叢集功能才能運作。

- **Target（提供端）**：ad2016v7 上的 StarWind，提供 LUN。
- **Initiator（使用端）**：ESXi 上的 iSCSI 軟體介面卡，透過 vmk1 連過去。

![iSCSI 共用儲存：Target 與 Initiator](attachments/vmware-iscsi-storage.png)

### vMotion、HA、FT、DRS 的差別

| 功能 | 做什麼 | 會不會停機 | 這個 Lab |
|---|---|---|---|
| vMotion | VM 開著的狀態下搬到另一台主機 | 幾乎不會 | 有設 vMotion 網路 |
| HA | 主機掛掉時，在另一台主機把 VM 重新開機 | 會，等 VM 重開（約幾分鐘） | 有開 |
| FT | 同一台 VM 在兩台主機上各跑一份，隨時同步 | 不會，次要直接接手 | vm01 有開 |
| DRS | 依負載自動把 VM 搬到比較空的主機 | 不會（背後用 vMotion） | 沒開 |

HA 是「掛了重開」，FT 是「隨時有替身」。FT 要多佔一份 CPU 和記憶體，同步流量也大，所以只適合用在最不能停的少數 VM。開 FT 之前，叢集要先開 HA。

vSphere 7 的叢集裡還會自動出現 **vCLS** 虛擬機，負責維持叢集服務，由系統建立和管理，不需要手動處理。

## 架構的弱點：vCenter 是單點故障

vCenter 跑在它自己管理的 esxiv701 上，所以 **esxiv701 一掛，vCenter 也跟著停**。這也是我測 FT 時選擇關掉 esxiv702 的原因：關 esxiv701 的話，vCenter 會一起停掉，就看不到切換的過程。

![esxiv701 掛掉時的影響](attachments/vmware-vcenter-spof.png)

不過叢集的保護不會全部失效：

- **FT 照常切換**：FT 由兩台 ESXi 自己處理，不經過 vCenter。
- **HA 照常運作**：vCenter 只負責設定 HA；設定完之後，每台 ESXi 上的 HA 代理程式會互相偵測、自己決定要重開哪些 VM。
- **失去的是集中管理**：只能直接登入 esxiv702 的 Host Client。

在這個 Lab 裡，HA 也救不起 vCenter：vcsav7 要 10 GB 記憶體，esxiv702 只有 8 GB，開不起來。

實務上常見的解法：

- **vCenter HA（VCHA）**：vCenter 跑三個節點。主動節點提供服務；被動節點持續同步資料，主動掛掉時接手；見證節點只負責投票，避免兩台同時自稱主動節點（腦裂）。三個節點最好放在三台不同的主機上。
- **獨立的管理叢集**：vCenter 不跟它管理的業務 VM 放在同一個叢集。
- **最低限度**：vCenter 放在共用儲存上，每台主機都留得下它的記憶體，HA 重開機優先順序設最高。

## 心得

這個 Lab 讓我把虛擬化的幾個核心觀念串起來：網路分流、共用儲存、叢集的高可用性。每一層都建立在前一層上：DNS 沒做好，vCenter 裝不起來；沒有共用儲存，HA 就沒有意義。

最大的收穫是理解了虛擬化的進階應用 HA 和 FT。FT 開了，vm01 確實不會停；但 vCenter 自己就是單點故障，而且在這個 Lab 的資源下連 HA 都救不回它。設計架構時，除了問「這台掛了誰接手」，也要問「負責接手的那個機制，本身會不會一起掛掉」。
