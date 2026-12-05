# 3D 小舖 AI 工作室

這是可在本機啟動的工作室 starter。你輸入命令後，Leader 透過 n8n 將工作分派給剪片、3D 小舖行銷、社群文案、發布準備與內容檢查專員。Qwen 2.5 7B 產生的狀態與草稿會顯示在半俯視 3D 工作室。

工作室提供可調整的鏡頭傾斜角和拖曳轉向。工作狀態由 n8n 事件更新；模型動畫只是視覺呈現。

## 快速開始

需要 Docker Desktop 或 Docker Engine + Compose v2，以及網路連線以下載映像檔、Three.js 模組和 Ollama 模型。

~~~sh
git clone https://github.com/leonado7158/ai-automation.git
cd ai-automation
docker compose up -d
docker compose exec ollama ollama pull qwen2.5:7b
docker compose ps
~~~

打開：

- 工作室：<http://localhost:4173>
- n8n：<http://localhost:5678>

在 n8n 匯入 workflows/creative-studio-command.json 並發佈，接著回到工作室把命令交給 Leader。完整步驟見 [工作室設定指南](docs/creative-studio-zh-Hant.md)。

## 團隊分工

- **Leader**：接收命令、拆解和分派工作、整理成果。
- **剪片專員**：提供分鏡、剪輯節奏、字幕與素材需求。
- **3D 小舖行銷**：提出受眾、商品定位和活動角度。
- **社群文案**：撰寫貼文、短影音文案、CTA 和 hashtags。
- **發布專員**：整理平台格式和發布草稿，等你批准。
- **內容檢查**：列出事實、授權與品牌檢查項目。
- **成效分析**：預留接入平台數據，尚未連接。

## 目前可以與尚未包含的功能

目前工作流程會呼叫本機 Qwen 產生 Leader 分工摘要和四份專員草稿，並把工作狀態及草稿回傳工作室。剪片工作會先產出剪輯方案，尚未讀取素材或轉出影片；發布專員不會連接平台帳號，不會排程或發文。草稿需人工確認商品規格、價格、素材使用權和平台格式。

這個 starter 不會自動開啟你電腦上的應用程式，也不代表 n8n 目前已經在你的電腦執行。你需按上方步驟啟動服務並發佈工作流程。面板目前使用程序生成的低多邊形角色，後續可替換畫風、模型和鏡頭角度。

## 專案檔案

- studio/index.html：工作室介面與 3D 場景。
- studio/server.mjs：本機工作室伺服器及 n8n 狀態橋接。
- workflows/creative-studio-command.json：Leader 與專員草稿工作流程。
- docs/creative-studio-zh-Hant.md：工作室安裝、匯入、測試與限制。
- workflows/malaysia-google-trends-qwen2.5.json：先前的 Google Trends Malaysia 範例流程。
- docs/setup-zh-Hant.md：Google Trends 範例的原安裝指南。
