import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"
import * as ExternalPlugin from "./.quartz/plugins"

// 左側檔案清單：「關於我」固定在最上面，其他照預設（資料夾在前，再依標題排序）
// 必須放在 loadQuartzConfig() 之前
ExternalPlugin.Explorer({
  sortFn: (a, b) => {
    if (a.displayName === "關於我") return -1
    if (b.displayName === "關於我") return 1
    if (a.isFolder === b.isFolder) {
      return a.displayName.localeCompare(b.displayName, undefined, {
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
