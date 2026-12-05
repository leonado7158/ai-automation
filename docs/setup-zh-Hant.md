# 安裝與測試指南（繁體中文）

本指南會在你的電腦上啟動 n8n 和 Ollama，並匯入馬來西亞 Google Trends 摘要工作流程。此 repository 只提供設定檔和工作流程；建立 GitHub repository 不會替你的電腦安裝或啟動服務。

## 你需要準備

- Docker Desktop（Windows/macOS，使用 Linux 容器）或 Docker Engine 與 Docker Compose v2（Linux）。
- 穩定的網路，供 Docker 下載映像檔和 Qwen 模型，並讓 n8n 讀取 Google Trends RSS。
- 約 4.7 GB 空間下載 `qwen2.5:7b` 模型；還需要 Docker 映像檔與 n8n 資料空間。記憶體需求會依硬體和量化版本而變；模型速度也會受 CPU/GPU 影響。

## 安裝並啟動

在 PowerShell、macOS/Linux 終端機或 WSL 執行：

```sh
git clone https://github.com/leonado7158/ai-automation.git
cd ai-automation
docker compose up -d
docker compose exec ollama ollama pull qwen2.5:7b
docker compose ps
```

第一次下載模型需要一些時間。`docker compose ps` 應顯示 `n8n` 和 `ollama` 正在運作。n8n 的資料與 Ollama 模型都保存在 Docker named volumes，重新啟動容器後仍會保留。

接著打開 [http://localhost:5678](http://localhost:5678)，建立 n8n 的管理帳戶。此範例把 n8n 網頁限制在本機電腦，Ollama API 也不會直接公開到主機連接埠。

## 匯入工作流程

1. 從 repository 下載 [工作流程 JSON](../workflows/malaysia-google-trends-qwen2.5.json) 到電腦。
2. 在 n8n 開啟工作流程選單，選 **Import from File**，再選剛下載的 JSON。
3. 匯入後檢查流程中 **Ask local Qwen 2.5 7B** 節點的 URL 是 `http://ollama:11434/api/chat`。在 Compose 網路內，`ollama` 是 Ollama 服務名稱；不要改成 `localhost`。
4. 按 **Execute Workflow** 手動執行。
5. 執行成功後，選最後的 **Format report** 節點，在輸出資料的 `reportMarkdown` 欄位查看繁體中文摘要。

如果要每天自動執行，在確認手動測試正常後按 **Publish**。排程設為每天 08:00，時區是 `Asia/Kuala_Lumpur`。n8n 的排程工作流程必須發佈才會啟動；電腦關機、Docker 停止或容器停止期間不會執行。

## 流程內容

```text
Google Trends Malaysia RSS
        ↓
整理最多 10 個趨勢項目
        ↓
Ollama / Qwen 2.5 7B（本機推論）
        ↓
n8n 執行結果中的繁體中文摘要
```

目前沒有設定郵件、Google Sheets、Slack 或其他外部發送目標。摘要會出現在 n8n 執行結果中；你可以先手動檢查內容，再決定是否加上通知節點。

## 疑難排解

- **Ollama 顯示找不到模型**：執行 `docker compose exec ollama ollama pull qwen2.5:7b`，等待下載完成後再執行。
- **工作流程連不到 Ollama**：確認 `docker compose ps` 中兩個服務都在運作。n8n 容器應使用 `http://ollama:11434/api/chat`；`localhost` 會指向 n8n 容器本身。
- **RSS 讀取失敗**：確認電腦可連網，稍後重試。Google 可能會調整 RSS 或暫時限制請求。也可直接打開 [馬來西亞 Trending Now](https://trends.google.com/trending?geo=MY) 檢查資料是否正常。
- **手動執行沒有摘要**：在執行結果中查看 RSS 節點是否有輸出項目；若當下 feed 沒有項目，稍後再試。
- **排程沒有執行**：確認工作流程已按 **Publish**，工作流程時區是 `Asia/Kuala_Lumpur`，且電腦和 Docker 當時有運作。
- **模型回覆很慢**：7B 模型在 CPU 上可能較慢；先確認主機有足夠可用記憶體。可以在模型節點和 Ollama 中同步換成較小的模型，但摘要品質可能不同。

要停止容器，在專案資料夾執行 `docker compose stop`。要之後重新啟動，執行 `docker compose up -d`。不要執行 `docker compose down -v`，除非你確定要刪除 n8n 和 Ollama 的持久資料。

## 資料範圍與使用提醒

- 工作流程讀取 [Google Trends Malaysia Trending Now RSS](https://trends.google.com/trending/rss?geo=MY)，使用最近的搜尋趨勢，不是長期關鍵字的搜尋量時間序列。
- Google 官方說明指出 Trending Now 的資料會更新，並可在頁面中匯出 RSS；此流程不使用需要 Alpha 存取的 Google Trends API。
- LLM 只收到 RSS 的趨勢欄位，沒有網路搜尋或新聞查證步驟。它產生的內容角度是初步假設，發布前請自行核實事實與受眾關聯。
- n8n 會在本機保存工作流程和執行資料。請自行備份 Docker volume，並避免把敏感資料寫進趨勢資料或提示文字。

## 官方參考資料

- [Google Trends：探索目前的熱門搜尋](https://support.google.com/trends/answer/3076011?hl=zh-Hant)
- [n8n：匯入與匯出工作流程](https://docs.n8n.io/build/manage-workflows/export-and-import/)
- [n8n：Schedule Trigger](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.scheduletrigger/)
- [Ollama：Docker](https://docs.ollama.com/docker)
- [Ollama：Chat API](https://docs.ollama.com/api/chat)
- [Ollama：Qwen 2.5 模型](https://ollama.com/library/qwen2.5)
