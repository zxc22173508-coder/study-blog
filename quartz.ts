import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"
import * as ExternalPlugin from "./.quartz/plugins"

// 左側檔案清單（探索）：照首頁 content/index.md 的文章順序排列
// 首頁新增或調整文章順序時，這裡的清單也要一起改（填檔名，不含 .md）
// 清單外的項目排在後面：資料夾在前，再依標題排序
// 注意：sortFn 會被轉成字串在瀏覽器執行，清單一定要寫在函式裡面，不能拉到外面
// 函式裡也不要用 const 另外命名小函式（例如 const rank = () => ...），
// 建置時會被加上瀏覽器沒有的 __name()，探索清單就會整個空掉
// 必須放在 loadQuartzConfig() 之前
ExternalPlugin.Explorer({
  sortFn: (a, b) => {
    const order = [
      "關於我",
      "部落格建置流程圖",
      "CCNA綜合Lab",
      "CCNA綜合Lab-實作篇",
      "VMware-vSphere-Lab",
      "Linux-Server-Lab課程實作",
      "Git協作與Docker整體概念",
      "AWS經典架構",
      "AmazonRDS整體概念",
      "PostgreSQL資料庫維運整體概念",
      "IAM整體概念",
      "CloudFormation整體概念",
      "Prometheus服務監控整體概念",
      "Trivy上線前資安檢查整體概念",
      "AWS-CICD整體概念",
      "Kubernetes架構與元件",
    ]
    const [ra, rb] = [a, b].map((n) => {
      let name = n.slugSegment ?? ""
      try {
        name = decodeURIComponent(name)
      } catch (e) {}
      const i = order.findIndex((o) => o.toLowerCase() === name.toLowerCase())
      return i === -1 ? order.length : i
    })
    if (ra !== rb) return ra - rb
    if (a.isFolder === b.isFolder) {
      return (a.displayName ?? "").localeCompare(b.displayName ?? "", undefined, {
        numeric: true,
        sensitivity: "base",
      })
    }
    return a.isFolder ? -1 : 1
  },
})

const config = await loadQuartzConfig()
export default config
export const layout = await loadQuartzLayout()
