$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$MediaDirectory = Join-Path $RepoRoot "media-inbox"
$OutputDirectory = Join-Path $RepoRoot "studio-output"
$StudioDirectory = Join-Path $RepoRoot "studio"

New-Item -ItemType Directory -Force -Path $MediaDirectory, $OutputDirectory | Out-Null

docker build --quiet -t ai-automation-studio:local $StudioDirectory
if ($LASTEXITCODE -ne 0) { throw "Studio image build failed." }

$ExistingContainer = docker ps -a --filter 'name=^/ai-automation-studio$' --format '{{.Names}}'
if ($ExistingContainer -eq "ai-automation-studio") {
  docker rm -f ai-automation-studio | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Unable to replace the existing studio container." }
}

docker run -d `
  --name ai-automation-studio `
  --restart unless-stopped `
  -p 127.0.0.1:4173:4173 `
  -e STUDIO_HOST=0.0.0.0 `
  -e STUDIO_PORT=4173 `
  -e N8N_WEBHOOK_URL=http://host.docker.internal:5678/webhook/studio-command `
  -e OLLAMA_URL=http://host.docker.internal:11434 `
  -e OLLAMA_VISION_MODEL=qwen2.5vl:3b `
  -e MEDIA_INBOX_DIR=/media-inbox `
  -e STUDIO_OUTPUT_DIR=/studio-output `
  --mount "type=bind,source=$StudioDirectory,target=/app,readonly" `
  --mount "type=bind,source=$MediaDirectory,target=/media-inbox" `
  --mount "type=bind,source=$OutputDirectory,target=/studio-output" `
  ai-automation-studio:local
if ($LASTEXITCODE -ne 0) { throw "Studio container launch failed." }

Write-Host "Studio is running: http://localhost:4173"
Write-Host "Media inbox: $MediaDirectory"
Write-Host "Output folder: $OutputDirectory"

