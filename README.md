# 馬來西亞 Google Trends AI 摘要

這是一個可自行匯入 n8n 的本機 starter：每天讀取 Google Trends 馬來西亞「Trending Now」RSS，交給本機 Ollama 的 Qwen 2.5 7B 產生繁體中文摘要。

## 工作流程會做什麼

- 每天馬來西亞時間 08:00 讀取趨勢 RSS；也可以在 n8n 裡手動執行。
- 把最多 10 個趨勢項目交給本機 Qwen 2.5 7B，整理今日焦點、可測試的內容角度和待核實事項。
- 將結果顯示在 n8n 的執行資料中（`reportMarkdown` 欄位）。目前不會寄送郵件或發佈到其他服務。
- n8n 與 Ollama 以 Docker Compose 在同一台電腦執行；只有 Google Trends RSS 需要網路連線。

這裡使用的是 Google Trends「Trending Now」RSS，不是 Google Trends API Alpha。RSS 適合查看近期熱門搜尋，不提供自訂關鍵字的長期歷史趨勢。

## 快速開始

1. 安裝 Docker Desktop（Windows、macOS）或 Docker Engine 與 Docker Compose（Linux）。
2. 複製此 repository，進入資料夾。
3. 啟動服務並下載模型：

   ```
   docker compose up -d
   docker compose exec ollama ollama pull qwen2.5:7b
   ```

4. 前往 [http://localhost:5678](http://localhost:5678)，建立 n8n 管理帳戶。
5. 從 n8n 工作流程選單選擇 **Import from File**，匯入 `workflows/malaysia-google-trends-qwen2.5.json`。
6. 先按 **Execute Workflow** 手動執行，並在最後的 **Format report** 節點查看 `reportMarkdown`。
7. 若結果正常，按 **Publish** 啟用每日排程。排程時間為馬來西亞時間 08:00。

完整設定、測試和疑難排解步驟請看 [中文安裝指南](docs/setup-zh-Hant.md)。

> 模型下載約 4.7 GB，另需 Docker 映像檔空間。模型運算速度取決於電腦可用記憶體與硬體。排程只會在電腦、Docker 與容器保持運作時執行。本專案尚未在你的電腦上安裝或啟動。

## 專案檔案

- `compose.yaml`：本機 n8n 與 Ollama 服務。
- `workflows/malaysia-google-trends-qwen2.5.json`：可匯入 n8n 的工作流程。
- `docs/setup-zh-Hant.md`：安裝、匯入、測試與疑難排解。

## 資料來源與文件

- [Google Trends：探索目前的熱門搜尋](https://support.google.com/trends/answer/3076011?hl=zh-Hant)：說明 Trending Now、國家選擇和 RSS 匯出。
- [Google Trends Malaysia](https://trends.google.com/trending?geo=MY)
- [Google Trends API Alpha](https://developers.google.com/search/apis/trends)：與本專案所用 RSS 不同，目前需申請 Alpha 存取。
- [n8n 匯入與匯出工作流程](https://docs.n8n.io/build/manage-workflows/export-and-import/)
- [n8n Schedule Trigger](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.scheduletrigger/)
- [Ollama Chat API](https://docs.ollama.com/api/chat)
- [Ollama Qwen 2.5 模型](https://ollama.com/library/qwen2.5)
