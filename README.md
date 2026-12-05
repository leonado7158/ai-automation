# 3D 小舖 AI 工作室

一個以 n8n、Ollama 和 Qwen 為核心的本機創意工作室 starter。Leader 接收命令後，會安排剪片、商品行銷、社群文案、發布準備與內容檢查專員。3D 場景顯示真實回報的工作狀態；點選成員可查看對話和草稿。

## 本機素材與成品

- 把商品照片或影片放進 `media-inbox`，或直接從工作室加入檔案。只會處理你選取的檔案。
- 剪片專員會用 FFmpeg 把圖片／影片整理成直式 MP4 草稿，並附上可匯入剪輯軟體的 SRT 字幕稿。
- 行銷專員會把你的商品畫面排成可上傳社群的 PNG 宣傳圖，另附可編輯 SVG 原稿。圖片與影片草稿留在 `studio-output`，不會加入 Git。
- MP4 是無聲剪輯草稿，沒有自動配樂、旁白、AI 生成人物或自動上傳社群平台。
- Qwen2.5-VL 可在本機簡述選取素材可見的內容；未提供的價格、尺寸、材質和功效不得當成事實。
- 3D 團隊場景採暖色創作者工作室方向，人物名牌顯示「工作中、摸魚中、待審核」等真實狀態。
- 下一階段規劃加入 OpenAI 與 Anthropic 的獨立內容審核，以及 Instagram、Facebook 和 WhatsApp Business 連線；目前尚未設定雲端審核或社群帳號。

## Windows 現有服務快速更新

如果 n8n 已在本機 `5678`、Ollama 已在 `11434` 執行，可在 repository 根目錄用 PowerShell 啟動工作室：

~~~powershell
ollama pull qwen2.5vl:3b
powershell -ExecutionPolicy Bypass -File .\scripts\start-studio.ps1
~~~

接著開啟 <http://localhost:4173>。n8n 必須已匯入並發佈 `workflows/creative-studio-command.json`。完整步驟和素材資料夾位置見 [繁體中文設定指南](docs/creative-studio-zh-Hant.md)。

## 全新安裝（Docker Compose）

需要 Docker Compose v2，以及數 GB 的模型與容器空間。第一次安裝可執行：

~~~sh
docker compose up -d --build
docker compose exec ollama ollama pull qwen2.5:7b
docker compose exec ollama ollama pull qwen2.5vl:3b
~~~

工作室：<http://localhost:4173>；n8n：<http://localhost:5678>。在 n8n 匯入並發佈 `workflows/creative-studio-command.json`。若你已經有 n8n，請使用上面的 Windows 更新方式，避免另開一個 n8n 佔用相同連接埠。

## 原本的 Malaysia Trends 範例

`workflows/malaysia-google-trends-qwen2.5.json` 保留 Google Trends Malaysia 工作流程範例，安裝與使用說明在 `docs/setup-zh-Hant.md`。

