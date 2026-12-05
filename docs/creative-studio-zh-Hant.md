# 3D 小舖 AI 工作室（本機 starter）

這個版本把工作室的狀態接到 n8n 執行流程。你在工作室輸入命令後，由 Leader 分派給剪片、3D 小舖行銷、社群文案和發布準備專員；Qwen 產生草稿後，工作狀態與成果會回到工作室畫面。

## 團隊職責

- **Leader**：接收命令、拆解工作、協調並整理工作包。
- **剪片專員**：產生短片 hook、分鏡、節奏、字幕和素材需求。這個 starter 產生剪輯方案，不會輸出剪輯完成的影片檔。
- **3D 小舖行銷**：整理受眾、商品定位、活動主題和可測試的行銷角度。
- **社群文案**：起草 Instagram、TikTok 或 Facebook 文字、短影音文案、CTA 與 hashtags。
- **發布專員**：整理平台格式、發布時段建議和審核清單。它只準備草稿，不會連接帳號或發文。
- **內容檢查**：提示發布前需核對的商品規格、價格、權利和品牌用語。
- **成效分析**：預留給日後接入社群平台數據；目前會待命。

工作流程使用 Qwen 2.5 7B 產生 Leader 分工摘要與四份專員草稿。若本機以 CPU 運行，完成時間會較長。

## 啟動

第一次使用時，在 PowerShell、終端機或 WSL 執行：

~~~sh
git clone https://github.com/leonado7158/ai-automation.git
cd ai-automation
~~~

之後進入 repository 根目錄啟動服務：

~~~sh
docker compose up -d
docker compose exec ollama ollama pull qwen2.5:7b
docker compose ps
~~~

第一次下載模型約需數 GB 空間。若模型先前已下載，第二行可略過。

- 工作室：<http://localhost:4173>
- n8n：<http://localhost:5678>

兩個網頁連接埠都綁定在本機回環介面，不提供給區域網路中的其他裝置。

## 匯入並發佈 n8n 流程

1. 在 n8n 開啟 **Import from File**，匯入 **workflows/creative-studio-command.json**。
2. 確認流程中 Ollama 網址為 http://ollama:11434/api/chat，Studio 回報網址為 http://studio:4173/api/events。這兩個服務名稱只在 Compose 網路中使用。
3. 發佈工作流程，讓 /webhook/studio-command 接收工作室送出的命令。
4. 回到工作室輸入命令，例如：

   > 請為我的 3D 小舖規劃一支新品短片和 Instagram 貼文。商品是手作 3D 造型小夜燈，目標客群是喜歡桌面佈置的人。請列出影片分鏡、貼文文案和發布前要確認的資料。

5. 按 **交給 Leader**。工作室會顯示 Leader 與各專員的狀態，完成後把分鏡、行銷角度、貼文草稿、發布準備和檢查清單列在「工作包」。

## 工作範圍與限制

- 目前是本機 starter：3D 模型是簡單程序生成的角色，俯仰角可用滑桿調整，也可以拖動畫面轉向；後續可以替換畫風、角色模型與鏡頭角度。
- 任務狀態來自 n8n 送回的事件，不是單靠動畫假裝正在工作。若尚未發佈工作流程，工作室會顯示無法啟動。
- Leader 和專員以同一個本機 Qwen 模型配合不同職責提示工作，不是多台獨立 AI 主機。
- 剪片專員產生可交給剪輯軟體執行的方案；本版沒有影片上傳、素材讀取、轉檔或輸出功能。
- 發布專員只準備待審內容；本版沒有 Instagram、TikTok、Facebook 等帳號連線，也不會排程或自動發文。要發佈時，先人工確認商品資訊、音樂/圖片授權與平台格式。
- 成效分析目前等待平台分析資料，不會虛構瀏覽量、點擊率或銷售數字。
- 工作室畫面把即時狀態保存在記憶體；重啟 studio 服務後，畫面狀態會回到待命，n8n 執行紀錄仍保留在 n8n。
- 未提供的價格、材質、尺寸、庫存、保固和產品功效會列為待確認；發佈前請核實。

## 常見問題

- **Leader 無法啟動流程**：確認 docker compose ps 顯示 n8n 和 studio 正在運作，而且工作流程已發佈。
- **工作流程失敗或停在工作中**：查看 n8n 的執行紀錄，檢查 Ollama 容器及 qwen2.5:7b 模型。完成後重新輸入命令可開始新一輪。
- **Qwen 太慢**：7B 模型在 CPU 上可能需要數分鐘。先使用簡短命令和少量商品資料測試。
- **畫面未顯示 3D 場景**：確認瀏覽器可載入 jsDelivr 上的 Three.js 模組。其餘狀態面板仍可透過本機 API 顯示。

停止服務：

~~~sh
docker compose stop
~~~

重新啟動：

~~~sh
docker compose up -d
~~~

保留 Docker volume；不要刪除持久資料，除非你確定不再需要 n8n 設定與 Ollama 模型。
