---
title: CCNA 綜合 Lab（二）實作篇：從 VLAN 到 IPsec VPN 的設定步驟
date: 2026-12-29
tags: [CCNA, 網路實作]
---

這篇是 CCNA 綜合 Lab 的實作篇，整理我上課時寫在筆記本上的設定指令。[[CCNA綜合Lab|觀念篇]]講的是每一層技術在解決什麼問題，這篇講的是實際動手時，指令要怎麼下、順序是什麼，還有哪些地方設錯了會不通。

指令裡的 `<...>` 代表要換成自己 Lab 的值。

## 拓撲圖

![CCNA 綜合 Lab 拓撲圖](attachments/ccna-lab-topology.png)

## 設定順序

我上課時固定照這個順序做，因為後一層都建立在前一層上：

1. 先設電腦的 IP、遮罩、Gateway
2. 交換器：管理 IP、VLAN、Access port、Trunk
3. 路由器：乙太網路介面、Loopback、Serial 專線
4. 路由：靜態路由、預設路由、OSPF
5. ACL
6. NAT
7. IPsec VPN

## 1. 交換器：VLAN 和 Trunk

### 管理 IP

交換器本身也要有一個 IP，網管才能遠端連進來。管理 IP 設在 VLAN 99 的虛擬介面上，再指定預設閘道，讓交換器回得了其他網段：

```
interface vlan 99
 ip address <管理 IP> <遮罩>
 no shutdown
exit
ip default-gateway <VLAN 99 的 Gateway>
```

### 建 VLAN、分配 Access port

```
vlan 12
 name RD
exit
interface range f0/11-14
 switchport mode access
 switchport access vlan 12
```

- `show vlan brief`：確認 VLAN 建好了，而且 port 分到對的 VLAN。

### Trunk

交換器之間、交換器到路由器的線要帶多個 VLAN，設成 Trunk：

```
interface range f0/23-24
 switchport mode trunk
 switchport trunk allowed vlan 12,13,99
 switchport trunk native vlan 99
```

- `allowed vlan` 只放需要的 VLAN，不要全部放行。
- native VLAN 兩端要一致，不一致會出現警告，也有 VLAN hopping 的資安風險。
- `show interfaces trunk`：確認 Trunk 起來、允許的 VLAN 正確。

## 2. Router on a Stick：VLAN 的 Gateway

部門之間要互通，封包要上到路由器。路由器只用一個實體介面，切成多個子介面，每個子介面當一個 VLAN 的 Gateway：

```
interface f0/0
 no shutdown
interface f0/0.2
 encapsulation dot1Q 12
 ip address 10.1.12.30 255.255.255.240
...
interface f0/0.99
 encapsulation dot1Q 99 native
 ip address <VLAN 99 的 Gateway> <遮罩>
```

- 實體介面 f0/0 要 `no shutdown`，子介面才會起來。
- 子介面編號（.2）只是名字，真正決定屬於哪個 VLAN 的是 `encapsulation dot1Q 12`。
- VLAN 99 是 native VLAN，子介面要加 `native`，跟交換器 Trunk 的設定對上。

## 3. 路由器：介面、Loopback、Serial 專線

```
interface f0/0
 ip address <IP> <遮罩>
 no shutdown
interface loopback 0
 ip address <IP> 255.255.255.255
```

Loopback 是虛擬介面，只要路由器開著就不會 down，所以拿來當 OSPF 的 Router ID 和設備的管理 IP。

Serial 專線兩端的設定不一樣：

```
! R1（DCE 端）
interface s0/0/0
 clock rate 128000
 bandwidth 128
 ip address <IP> <遮罩>
 no shutdown

! R2（DTE 端）
interface s0/0/1
 bandwidth 128
 ip address <IP> <遮罩>
 no shutdown
```

- `clock rate` 只在 DCE 端設，由它提供時脈，單位是 bps。哪一端是 DCE 要看線怎麼接，可以用 `show controllers s0/0/0` 確認。
- `bandwidth` 單位是 kbps，**不會改變實際速度**，只是告訴路由協定這條線多快。OSPF 用它來算 cost，所以兩端都要設對。

## 4. 靜態路由、浮動路由、預設路由

```
ip route <目的網段> <遮罩> <下一跳 IP>
ip route <目的網段> <遮罩> <備援下一跳 IP> 2
ip route 0.0.0.0 0.0.0.0 <出口的下一跳 IP>
```

- **靜態路由**：手動指定去某個網段交給哪個下一跳，AD 是 1。
- **浮動靜態路由**：最後面多一個數字，就是這條路由的 AD。AD 比主路由大，平常不會被選用，主路由斷掉才補上。主路由是靜態路由（AD 1）時，設 2 就夠；**主路由是 OSPF（AD 110）時，要設比 110 大**，不然備援路由反而會搶走主路由。
- **預設路由**：`0.0.0.0 0.0.0.0` 代表任何目的地，找不到更精確的路由時才用。

預設路由設在 R1 後，可以用 OSPF 宣告給其他路由器，R2、R3 就不用各自再設：

```
router ospf 1
 default-information originate
```

R1 自己要先有那條預設路由，這行才會生效。

## 5. OSPF

### 方法一：用 network 宣告

```
router ospf 2
 router-id <Router ID>
 network <介面 IP> 0.0.0.0 area 0
 network <介面 IP> 0.0.0.0 area 2
 passive-interface f0/0
```

- `router ospf 2` 的 2 是程序編號，只在這台路由器內有意義，兩端不用一樣；area 編號才要一致。
- `network` 後面的是萬用遮罩（wildcard），有兩種寫法：
  1. `0.0.0.0`：完全比對這個 IP，只有剛好是這個 IP 的介面會啟動 OSPF。
  2. 子網段的萬用遮罩，例如 `/24` 寫 `0.0.0.255`：這個子網段內的介面都會啟動。
- 一台路由器的介面可以分到不同 area，這台就成了區域邊界路由器（ABR）。

### passive-interface：不讓 OSPF 往這邊送封包

接電腦的介面不會有其他路由器，沒必要送 OSPF 封包出去，還可能被有心人利用。設成 passive 後，這個網段一樣會被宣告出去，只是這個介面不再送 Hello：

```
router ospf 2
 passive-interface f0/0
```

介面很多時，反過來寫比較快：全部先設成 passive，再把接路由器的介面打開：

```
router ospf 2
 passive-interface default
 no passive-interface f0/1
```

### 方法二：直接在介面啟動 OSPF

不寫 `network`，直接在介面指定要加入哪個 area，比較直覺：

```
router ospf 3
 router-id <Router ID>
interface s0/0/0
 ip ospf 3 area 0
interface s0/0/1
 ip ospf 3 area 0
interface loopback 0
 ip ospf 3 area 3
```

### 調整 Hello 和 Dead 計時器

```
interface s0/0/0
 ip ospf hello-interval 1
 ip ospf dead-interval 4
```

預設是每 10 秒送一次 Hello，40 秒沒收到就判定鄰居掛了。調短可以更快發現斷線。**兩端的計時器要一樣**，不一樣就建不起鄰居關係。

### 檢查

| 指令 | 看什麼 |
|---|---|
| `show ip ospf interface brief` | 哪些介面跑 OSPF、在哪個 area、cost 多少 |
| `show ip ospf neighbor` | 鄰居有沒有建起來（要看到 FULL） |
| `show ip route` | 有沒有學到 `O`、`O IA`、`O*E2` 的路由 |
| `show ip ospf interface s0/0/0` | 這個介面的計時器、cost、網路類型 |

## 6. ACL：資料中心的存取控制

資料中心三台伺服器的規則：

- R2-Private（172.16.100.101）只開放給 RD 部門（10.1.12.16/28）用 FTP。
- R2-DMZ（172.16.100.102）開放 HTTP 和 ping，誰都可以連。
- 其他流量不受影響。

```
access-list 100 permit tcp 10.1.12.16 0.0.0.15 host 172.16.100.101 eq 21
access-list 100 permit tcp 10.1.12.16 0.0.0.15 host 172.16.100.101 eq 20
access-list 100 permit tcp any host 172.16.100.102 eq 80
access-list 100 permit icmp any host 172.16.100.102
access-list 100 deny ip 10.1.12.16 0.0.0.15 host 172.16.100.101
access-list 100 deny ip 10.0.0.0 0.255.255.255 host 172.16.100.101
access-list 100 deny ip any host 172.16.100.102
access-list 100 permit ip any any

interface f0/0
 ip access-group 100 out
```

- **萬用遮罩**：10.1.12.16/28 的遮罩是 255.255.255.240，萬用遮罩是反過來的 0.0.0.15。
- **FTP 要開兩個 port**：21 是控制連線，20 是傳資料。
- **順序很重要**：ACL 由上往下比對，比到就停。所以先寫要放行的，再寫要擋的。
- **最後一行 `permit ip any any`**：ACL 結尾有一條看不見的「全部拒絕」。沒有這行，連到 R2-Others 和其他目的地的流量也會被擋掉。
- **套在哪裡**：Extended ACL 放在靠近目的地的地方。這裡套在 R2 接伺服器區的 f0/0，方向是 `out`（封包從路由器出去、往伺服器走）。

## 7. NAT：私有 IP 轉公有 IP

三種 NAT 都是同樣的骨架，差別在第 2、3 步：

| 步驟 | 做什麼 | Static NAT | Dynamic NAT | PAT |
|---|---|---|---|---|
| 1 | 標出 inside、outside 介面 | ✓ | ✓ | ✓ |
| 2 | 用 ACL 指定哪些來源要轉 | | ✓ | ✓ |
| 3 | 建公有 IP 池 | | ✓ | |
| 4 | 綁定轉換規則 | 一對一 | ACL ＋ IP 池 | ACL ＋ 對外介面 overload |

### 第 1 步：標出 inside 和 outside

```
interface f0/0.3
 ip nat inside
interface s0/1/1
 ip nat outside
```

inside 是接內部網路的介面，outside 是接 Internet 的介面。少標任何一邊，NAT 都不會動。

### Static NAT：一對一（DMZ 伺服器）

```
ip nat inside source static <私有 IP> <公有 IP>
```

外部用戶要主動連進來找伺服器，所以要固定對應一個公有 IP。

### Dynamic NAT：多對多（Sales 部門）

```
access-list 10 permit <Sales 網段> <萬用遮罩>
ip nat pool netpool <起始公有 IP> <結束公有 IP> netmask <遮罩>
ip nat inside source list 10 pool netpool
```

公有 IP 用完了，後面的人就出不去。

**要注意**：IP 池裡的公有 IP，Internet Router 本來不認得。要在 Internet Router 加一筆靜態路由，把這段 IP 指回 R1，回程封包才回得來。

### PAT：多對一（RD 部門）

```
access-list 20 permit <RD 網段> <萬用遮罩>
ip nat inside source list 20 interface s0/1/1 overload
```

- 全部轉成 R1 對外介面的 IP，用不同的來源 port 區分是誰的連線。
- `overload` 就是 PAT 的關鍵字。

### 檢查

- `show ip nat translations`：看有沒有出現轉換紀錄。
- `show ip nat statistics`：看轉換次數、inside 和 outside 介面有沒有標對。

## 8. IPsec Site-to-Site VPN

讓海外分公司（R6）和台灣內網（R1）的私有網段，透過 Internet 加密互通。分四步，兩端都要設。

### 第 1 步：指定哪些流量要走 VPN

```
! R1
access-list 101 permit ip <R1 的內部網段> <萬用遮罩> <R6 的內部網段> <萬用遮罩>
! R6
access-list 101 permit ip <R6 的內部網段> <萬用遮罩> <R1 的內部網段> <萬用遮罩>
```

兩端的 ACL 是鏡像的：來源和目的剛好互換。

### 第 2 步：IKE Phase 1（兩端設定要一樣）

先確認對方身分，建立管理用的安全通道：

```
crypto isakmp policy 1
 authentication pre-share
 encryption 3des
 hash sha
 group 2
 lifetime 86400
crypto isakmp key <預先共用金鑰> address <對端的公有 IP>
```

- `lifetime` 單位是秒，預設 86400（24 小時），可以改成 28800（8 小時），時間到就重新協商金鑰。
- `authentication`、`encryption`、`hash`、`group` 兩端只要有一項不一樣，Phase 1 就談不成。

### 第 3 步：IKE Phase 2

談好實際加密資料用的演算法：

```
crypto ipsec transform-set aes-sha esp-aes 128 esp-sha-hmac
```

`aes-sha` 是自己取的名字，後面是加密演算法和雜湊演算法。

### 第 4 步：建 crypto map，套到對外介面

```
crypto map map16 10 ipsec-isakmp
 match address 101
 set peer <對端的公有 IP>
 set transform-set aes-sha
interface s0/1/1
 crypto map map16
```

crypto map 把前三步串起來：哪些流量（ACL 101）、送給誰（peer）、用什麼加密（transform-set），最後套在自己的對外介面上。

### 檢查

- `show crypto isakmp sa`：Phase 1 有沒有建起來，狀態要是 `QM_IDLE`。
- `show crypto ipsec sa`：Phase 2 的加密、解密封包計數有沒有增加。

VPN 不會自己建起來，要先有符合 ACL 101 的流量經過，才會觸發協商。所以第一次 ping 掉幾個封包是正常的。

## 我的心得

上課時照著講義打指令不難，難的是不通的時候知道去哪裡找。整理這份筆記之後，我發現很多指令都是同一個模式：先「定義」，再「套用」。ACL 要用 `ip access-group` 套到介面，NAT 要先標 inside、outside，VPN 要把 crypto map 套到對外介面。少了套用那一步，前面設得再對也不會動，而且路由器不會報錯。

另外，這個 Lab 的 VPN 用的是 3DES 和 DH group 2，是為了配合模擬器和課程設備。這兩個在現在的實務環境已經不建議使用，正式設定會改用 AES 和更大的 DH group。
