---
title: Kubernetes 入門：一張圖看懂 K8s 架構與各元件分工
date: 2026-12-22
tags:
  - Kubernetes
  - Docker
---

這週課程上到 Kubernetes（K8s）。剛開始看到 API Server、etcd、kubelet 一堆名詞很混亂，後來發現只要抓住一個核心觀念，其他元件的分工就很好懂。這篇把我整理的筆記寫下來。容器和 Docker 的基礎在〈Git、GitHub、CI/CD 與 Docker 整體概念〉那篇整理過，這篇接著講容器多了之後，K8s 怎麼管它們。

## 核心觀念：你說要什麼，K8s 負責一直維持

K8s 是**聲明式**的系統：你不用告訴它「在哪台機器開幾個容器」，只要說「nginx 要 3 份」，它就會自己想辦法做到，而且一直維持下去。

背後的機制可以濃縮成三件事：

1. **聲明式**：你描述「期望狀態」，不描述步驟。
2. **控制迴圈**：元件不停比對「期望狀態」和「實際狀態」，不一樣就自動修正。
3. **所有東西都經過 API Server**：元件之間不直接溝通，全部透過 API Server 讀寫叢集狀態。

## 架構總覽

![K8s 架構：所有元件都只跟 API Server 溝通|760](attachments/k8s-architecture.png)

K8s 叢集分成兩種機器：

- **控制平面（Master）**：負責做決定，例如 Pod 要放哪、數量對不對。
- **工作節點（Worker）**：負責真的把容器跑起來。

課堂環境是用 Vagrant 建 3 台 VM：1 台 master、2 台 worker，K8s 版本 1.24。

## 控制平面的四個元件

| 元件                 | 功能                       | 比喻   |
| ------------------ | ------------------------ | ---- |
| API Server         | 唯一入口，負責認證、授權、檢查，再寫進 etcd | 櫃檯   |
| etcd               | 存整個叢集的狀態，壞了叢集就失憶         | 檔案室  |
| Scheduler          | 幫還沒分配的 Pod 挑一台適合的節點      | 派工主管 |
| Controller Manager | 一直比對期望與實際狀態，不一樣就修        | 經理   |

### API Server：入口兼守門員

不管是我打的 `kubectl`、Dashboard，還是節點上的 kubelet，全部都是送 REST 請求給 API Server（預設 port 6443）。每個請求都要過三關：

1. **認證**：你是誰？kubectl 靠 `~/.kube/config` 裡的憑證證明身分。
2. **授權**：你可以做這件事嗎？通常用 RBAC 判斷。
3. **准入控制**：符合規則嗎？例如 ResourceQuota 超額就會被擋。

全部通過才會寫進 etcd。而且**只有 API Server 能直接讀寫 etcd**，其他元件都要透過它。

### Controller Manager：自癒是怎麼來的

![控制迴圈：觀察、比對、行動|760](attachments/self-healing-loop.png)

Controller Manager 裡面其實跑了一群控制器，每個都在重複「觀察 → 比對 → 行動」。例如 ReplicaSet 控制器發現「要 3 個 Pod、現在只有 2 個」，就補建 1 個。

它不管 Pod 為什麼不見，只看數字對不對。所以不論是被刪、崩潰還是節點斷電，處理方式都一樣，這也是 K8s「自癒」的來源。

## 工作節點的三個元件

| 元件 | 功能 |
| --- | --- |
| kubelet | 節點上的現場管理員：接收派工、叫 runtime 啟動容器、做健康檢查、回報狀態 |
| kube-proxy | 把 Service 的流量轉給後面的 Pod（Service 是一群 Pod 的固定入口，名字和 IP 不會變） |
| Container Runtime | 真正跑容器的程式，課堂環境是 containerd |

kubelet 有幾個容易搞混的地方：

- 容器崩潰時，是 **kubelet 原地重啟容器**（`RESTARTS` 次數會增加），不是 Controller Manager。
- kubelet 本身**不是 Pod**，是用 systemd 管的系統服務。節點 `NotReady` 時，第一個要查 `systemctl status kubelet`。
- master 上也有 kubelet，因為 API Server、etcd 這些控制平面元件就是它從 `/etc/kubernetes/manifests/` 啟動的。

## 串起來：打一個指令之後發生什麼

![kubectl create deployment 之後的五個步驟|652](attachments/pod-creation-flow.png)

以 `kubectl create deployment nginx --image=nginx --replicas=3` 為例：

1. kubectl 把請求送給 API Server，檢查通過後寫進 etcd。
2. Controller Manager 發現「要 3 個、現在 0 個」，建出 3 個 Pod 的紀錄。
3. Scheduler 幫每個 Pod 挑一台節點。
4. 被指派的節點上，kubelet 叫 containerd 下載映像檔、啟動容器。
5. 建立 Service 後，kube-proxy 在每台節點寫好轉送規則。

讓我印象最深的是：**沒有任何元件在命令別人**。大家都去 API Server 看最新狀態，各做各的事。所以某個元件暫時掛掉，回來後看一下狀態就能接著做。

## 直接起 Pod 和用 Deployment 差在哪

![直接起 Pod 與用 Deployment 的差別|760](attachments/pod-vs-deployment.png)

```bash
kubectl run nginx --image=nginx                  # 直接起一個 Pod
kubectl create deployment nginx --image=nginx    # 起 Deployment，再由它建 Pod
```

| | 直接起 Pod | 用 Deployment |
| --- | --- | --- |
| Pod 被刪掉 | 就沒了 | 馬上補一個新的 |
| 節點掛掉 | 跟著消失 | 在別台節點重建 |
| 擴展份數 | 自己一個一個建 | `kubectl scale` |
| 換版本 | 刪掉重建，服務會斷 | 滾動更新，不斷線 |
| 新版出問題 | 自己改回來 | `kubectl rollout undo` |
| 適合 | 臨時除錯、一次性測試 | 所有正式服務 |

Deployment 底下其實是三層：Deployment 管版本與更新，ReplicaSet 管 Pod 數量，Pod 才是真正跑容器的地方。所以用 Deployment 建出的 Pod 名稱會長成 `nginx-7db9fccd9b-m529g`，中間那段是 ReplicaSet 的編號。

## Pod 的資料存在哪

![沒掛 Volume，資料跟著 Pod 消失|760](attachments/k8s-pod-storage.png)

程式在容器裡新增或修改的檔案，預設都存在容器自己裡面，容器不見，檔案就跟著不見。所以下面幾種情況，資料都會消失：

- Pod 被刪掉，或被 Deployment 重建成新的 Pod。
- Pod 被排到別台節點。
- 容器崩潰後被原地重啟（會從映像檔重新建立容器）。

要讓資料留下來，就要掛 **Volume**：把容器裡的某個資料夾，接到容器外面的儲存空間。容器寫進那個資料夾的東西，實際上寫在外面，Pod 換掉也不會跟著消失。

| 存法 | 資料存在哪 | 能活多久 |
| --- | --- | --- |
| 不掛 Volume | 容器裡 | Pod 沒了就沒了 |
| emptyDir | 節點上的暫存資料夾 | Pod 沒了就沒了，但容器重啟還在 |
| hostPath | Pod 所在那台節點的資料夾 | 跟著那台節點，Pod 換到別台就讀不到 |
| NFS | 另一台存檔用的機器 | 跟 Pod、節點都無關 |
| PV／PVC | 管理員或雲端準備好的儲存空間 | 跟 Pod 無關，正式環境的標準做法 |

hostPath 讓 Pod 直接碰節點的檔案，有安全風險；NFS 如果只放在一台機器上，那台一掛資料就讀不到。正式環境會用 PV／PVC：Pod 只要說「我需要 10Gi 的空間」，實際放在哪由管理員或雲端決定。

## 這些物件會分散在不同節點嗎？

不是全部。只有 **Pod** 會真的被放到某台節點上跑。Deployment、Service、ConfigMap、Secret 都只是存在 etcd 裡的設定紀錄。

這帶出兩個實務上的結論：

- **資料不能只存在單一節點**：Pod 重建後可能被排到別台，所以要保存的資料要放在每台節點都讀得到的外部儲存空間（見上一節）。
- **服務之間要用 Service 名稱連線**：Pod 的 IP 會變，所以一個服務要找另一個服務時，要用對方 Service 的名字，不寫死 IP。

## 小結

- K8s 的核心是「期望狀態 + 控制迴圈」，自癒就是控制迴圈的結果。
- 控制平面負責做決定，工作節點負責幹活，所有溝通都經過 API Server。
- 正式服務一律交給 Deployment 管，直接起的 Pod 只拿來除錯。
- 要保存的資料一定要掛 Volume，否則 Pod 一刪就消失。
