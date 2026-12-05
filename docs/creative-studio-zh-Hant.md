# 3D 小舖 AI 工作室（本機 starter）

工作室提供半俯視 3D 團隊、可調整鏡頭、聊天式成員面板，以及本機圖片／影片素材收件匣。成員列表只顯示名字和「工作中／待命／待你審核」；點選成員後才會看見對話、草稿和檔案。

## 在已有 n8n 與 Ollama 的 Windows 電腦啟動

PowerShell 執行以下步驟（先進入 repository 根目錄）：

~~~powershell
ollama pull qwen2.5vl:3b
powershell -ExecutionPolicy Bypass -File .\scripts\start-studio.ps1
~~~

模型下載完成後，啟動腳本會建立含 FFmpeg 的工作室映像，更新 `ai-automation-studio` 容器，並接到既有的本機 n8n `5678` 與 Ollama `11434`。它只在本機 `127.0.0.1:4173` 開啟工作室。

接著打開：

- 工作室：<http://localhost:4173>
- n8n：<http://localhost:5678>

在 n8n 匯入並發佈 `workflows/creative-studio-command.json`。若這個工作流程已經發佈，不用重複匯入。

## 專用資料夾

- **素材收件匣：** repository 裡的 `media-inbox`。可從工作室按「加入檔案」，也可把素材直接複製到資料夾後按「重新整理」。
- **輸出資料夾：** repository 裡的 `studio-output`。完成的 MP4、PNG 宣傳圖、SVG 原稿和 SRT 字幕稿會存在這裡，也能在工作室預覽與下載。
- 支援 JPG、PNG、WebP、GIF、MP4、MOV、M4V、WebM、MKV；每個上傳檔案上限 250 MB，一次最多選 7 個素材。
- 只有勾選的檔案會送去本機視覺模型或 FFmpeg。檔案不會傳到公開素材服務；收件匣和輸出內容已排除在 Git 追蹤之外。

## 影片與宣傳圖如何產生

1. 把商品圖片或影片放入收件匣，或在畫面中加入檔案。
2. 勾選要用的素材，輸入要交給 Leader 的任務，再按「送出」。
3. Qwen2.5-VL 會在本機簡述所選畫面中可見的商品內容，並把摘要交給 n8n 團隊作草稿參考。
4. 剪片專員用 FFmpeg 把圖片和影片剪成 9:16、1080×1920、30 fps 的 MP4；圖片片段約 3.5 秒、影片片段最多 5 秒，最多 7 個片段。影片音軌會移除，避免未確認的音樂授權；另提供 SRT 字幕稿供編輯。
5. 行銷專員將第一個可用商品畫面排成 4:5、1080×1350 PNG 宣傳圖，另存可編輯 SVG 原稿。
6. 工作室會在「工作成果」顯示預覽與下載連結，成品同時存到 `studio-output`。

以上是實際以所選素材組成的編輯草稿；不會從文字生成新的商品照片／影片，也不會自動加音樂、發布到 Instagram 或其他帳號。發布前請人工核對價格、規格、文案與素材授權。

## 3D 工作室美術方向

場景以使用者提供的 IG 影片作為氛圍參考，採用暖色低光、霓虹色邊光、強烈色彩對比和醒目工作名牌，呈現忙碌又帶點幽默的創作者工作室。房間保留可調傾斜角度與拖曳旋轉鏡頭；工作站、螢幕、吊燈、招牌和人物服裝會依專員分色，名牌直接顯示「工作中」「摸魚中」「待你審核」等狀態。

## 團隊與狀態

- **Leader**：接收你的命令，拆解工作並彙整。
- **剪片專員**：把你選取的素材剪成 MP4，提供 SRT 字幕。
- **3D 小舖行銷**：用商品素材製作宣傳圖與行銷角度草稿。
- **社群文案**：起草貼文、短影音文案、CTA 和 hashtags。
- **發布專員**：整理發布格式和待確認事項，不會登入或替你發文。
- **內容檢查**：列出需核實的商品資訊與素材授權。
- **成效分析**：等待平台成效資料，不會虛構點擊或銷售數字。

## 下一階段：AI 審核與社群連線

目前產出仍由本機 Ollama/Qwen 與明確的素材剪輯步驟完成，尚未連上 ChatGPT、Claude 或社群帳號。下一階段預計加入兩個互相獨立的內容審核結果：

- **OpenAI 審核**：使用 OpenAI API 的 Responses API 檢查商品事實、文案、平台格式與品牌語氣。
- **Claude 審核**：使用 Anthropic Claude API 的 Messages API 執行第二次交叉檢查。Claude Code 是寫程式用的代理工具；工作室的內容審核應接 Claude API，而不是把 Claude Code 當成一般審稿 API。
- 兩個審核者應分別回傳問題、依據和修改建議；Leader 彙整差異後交給你審核，不自動發布。OpenAI 與 Anthropic API 金鑰要放在本機環境變數，不要寫入 Git。

社群連線預計分別使用 Meta 官方介面：Instagram Platform、Facebook Pages API，以及 WhatsApp Business Platform Cloud API。串接前需要建立 Meta app、完成登入授權並取得各產品所需權限；WhatsApp 使用 Business Platform，不是讀取個人 WhatsApp 桌面資料。第一版應先做帳號連線狀態和草稿預覽，再由你按確認發布或傳送訊息。Meta 權限、帳號類型、App Review 和 API 限制要依實際帳號逐一確認。

這些雲端審核和社群連線目前只列為下一階段規劃，尚未啟用；接上後會把送出的文字或媒體交給相應服務，因此應在設定畫面明確列出資料範圍、目的和連線對象。

官方文件：[OpenAI Responses API](https://developers.openai.com/api/docs/guides/text)、[Anthropic Messages API](https://platform.claude.com/docs/en/api/messages)、[Claude Code 說明](https://code.claude.com/docs/en/overview)、[Instagram Platform](https://developers.facebook.com/docs/instagram/platform/instagram-api/changelog/)、[Facebook Pages API](https://developers.facebook.com/documentation/pages-api)、[WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)。

成員以相同的本機 Qwen 模型搭配不同職責提示工作；狀態由 n8n 回報或本機素材任務更新。3D 動畫只是狀態的視覺呈現，不會假裝成工作。工作室輪詢並顯示本機 n8n 回報；目前的對話狀態會存於 `studio-output/.studio-state.json`。

## 全新 Docker Compose 安裝

若電腦沒有既有 n8n/Ollama，可在 repository 根目錄執行：

~~~sh
docker compose up -d --build
docker compose exec ollama ollama pull qwen2.5:7b
docker compose exec ollama ollama pull qwen2.5vl:3b
~~~

開啟工作室和 n8n，匯入並發佈 `workflows/creative-studio-command.json`。第一次模型下載需要數 GB 空間。若已有 n8n 在 `5678` 或 Ollama 在 Windows 原生執行，不要同時啟動 Compose 內另一份服務；使用上面的 Windows 啟動方式即可。

## 常見問題

- **工作室連不上 n8n：** 確認 n8n 在 `http://localhost:5678` 執行，`creative-studio-command` 已發佈，而且工作室容器可透過 `host.docker.internal` 存取它。
- **視覺摘要顯示模型無法分析：** 確認 `ollama list` 有 `qwen2.5vl:3b`；重新下載或啟動 Ollama 後再送一次命令。純剪輯輸出仍可使用 FFmpeg。
- **沒有產生 MP4：** 確認素材格式受支援、每個檔案不超過 250 MB，且至少勾選一個素材。若只選到圖片，MP4 會是無聲圖片短片。
- **3D 場景沒有載入：** 瀏覽器需能載入 jsDelivr 上的 Three.js 模組；對話與檔案仍由本機服務提供。
- **想清除工作室紀錄：** 刪除 `studio-output/.studio-state.json` 後重啟 Studio。這不會刪除 n8n 執行紀錄或輸出影片。

## 資料邊界

本機素材只掛載到工作室容器的專用收件匣；只有使用者明確選取的檔案會交給本機 FFmpeg 和 Ollama。n8n 收到素材描述文字，不會收到原始圖片或影片。n8n 流程和專員草稿則使用設定中的本機 Ollama 服務。工作室沒有社群帳號憑證，也不會對外發布內容。

