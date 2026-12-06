#!/usr/bin/env bash
# 本週新品牌的業種分類，結果直接寫進本週的週更 PR（不另開 PR）。
# 流程和 M2 一樣（docs/AI-CLAUDE-RUN.md）：本機 Claude 跑兩個獨立查證者 → ai-verify 驗證原文 →
#   1. 自動通過（兩個一致、high、原文在官網上）：直接寫入
#   2. 兩個一致但信心不夠：照代填判例寫入（兩個都只是推測、沒證據的略過）
#   3. 意見不一致、查不到：列進 PR 的「需要看」，等人決定
# 用法：bash scripts/weekly-ai.sh   （sync.sh 跑完各組後呼叫；本機要有 claude 指令）
# 只能在可以丟棄本機變更的 clone 裡跑（~/twmalllibrary-weekly）。
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/opt/node@20/bin:$PATH"

command -v claude >/dev/null || { echo "沒有 claude 指令，略過新品牌分類"; exit 0; }
branch=$(npx tsx scripts/weekly-pr.ts branch)
if ! git ls-remote --exit-code --heads origin "$branch" >/dev/null 2>&1; then
  echo "本週還沒有週更分支，略過新品牌分類"
  exit 0
fi
git fetch -q origin "$branch"
git switch -q -C "$branch" FETCH_HEAD

# 1. 產生批次：只挑本週分支上新增、還沒分類的品牌（排程用的 clone 沒有過去的批次紀錄，所以不用「沒問過」來挑）
git fetch -q origin main
git -c core.quotePath=false diff --name-only --diff-filter=A origin/main...HEAD -- data/brands | sed 's|data/brands/||; s|\.yaml$||' > raw/weekly-new-brands.txt
if [[ ! -s raw/weekly-new-brands.txt ]]; then
  echo "本週沒有新品牌"
  exit 0
fi
latest_before=$(ls -d raw/ai/*/ 2>/dev/null | sort | tail -1 || true)
npx tsx scripts/ai-batch.ts --ids raw/weekly-new-brands.txt --size 60 | head -1
batch=$(ls -d raw/ai/*/ 2>/dev/null | sort | tail -1 || true)
if [[ -z "$batch" || "$batch" == "$latest_before" ]]; then
  echo "沒有新的未分類品牌"
  exit 0
fi
batch=${batch%/}
npx tsx scripts/ai-hints.ts "$batch" | tail -1

# 2. 兩個獨立查證者（互不讀對方的檔）。只准讀檔、寫自己的 JSON、上網查、用 ai-peek 讀網頁
ask() {
  local name=$1 extra=$2
  claude -p "在這個專案裡，照 docs/AI-CLAUDE-RUN.md 的做法處理批次 $batch，產出 $batch/$name.json（每筆加 \"source\": \"$name\"）。只產出這一個 JSON，不要讀另一個查證者的檔案。暫存檔放 $batch/work-$name/。Node 要先 export PATH=/opt/homebrew/opt/node@20/bin:\$PATH。整批搜尋 25 次以內、每個品牌最多 1 次；先從商場官網清單找品牌頁，證據優先用商場或品牌官網；引述從 ai-peek 逐字複製，不要猜網址。和已分類的同一品牌保持一致。不要 commit、不要改 data/、不要在 scripts/ 留檔。$extra" \
    --permission-mode acceptEdits \
    --allowedTools "Read" "Write" "Edit" "Glob" "Grep" "WebSearch" "WebFetch" "Bash(npx tsx scripts/ai-peek.ts:*)" "Bash(export PATH=*)" "Bash(ls:*)" "Bash(mkdir:*)" "Bash(python3:*)" \
    > "$batch/$name.log" 2>&1 || echo "（$name 查證中斷，看 $batch/$name.log）"
}
echo "查證中（兩個 Claude 同時跑，約 10～20 分鐘）…"
ask claude "" &
ask claude-2 "盡量挑和別人不同的證據頁。" &
wait
if [[ ! -f "$batch/claude.json" || ! -f "$batch/claude-2.json" ]]; then
  echo "查證者沒有產生結果，略過這次（下次同步會再試）"
  mkdir -p raw/weekly-logs
  cp "$batch"/*.log raw/weekly-logs/ 2>/dev/null || true
  why="查證者中斷"
  if grep -qiE "authenticate|OAuth|log ?in" "$batch"/*.log 2>/dev/null; then
    why="這台電腦的 Claude 登入過期了：打開「終端機」輸入 claude，照畫面登入一次即可"
  fi
  printf -- '- 👀 本週新品牌（%s 個）還沒分類：%s。修好後下次同步會自動補跑。\n' "$(wc -l < raw/weekly-new-brands.txt | tr -d ' ')" "$why" > raw/weekly-ai.md
  WEEK_BRANCH="$branch" npx tsx scripts/weekly-pr.ts section ai raw/weekly-ai.md || true
  rm -rf "$batch" # 讓下次還能挑到這些品牌（錯誤紀錄已複製到 raw/weekly-logs）
  exit 0
fi

# 3. 驗證、寫入
npx tsx scripts/ai-verify.ts "$batch" | tr '\r' '\n' | tail -2
npx tsx scripts/ai-apply.ts | grep -E '寫入' || true
npx tsx scripts/ai-review.ts >/dev/null
npx tsx scripts/weekly-ai-summary.ts "$batch" > raw/weekly-ai.md # 依判例填 decision，並寫出 PR 段落
npx tsx scripts/ai-apply.ts --confirm raw/ai/review.yaml | grep -E '寫入' || true

if [[ -n "$(git status --porcelain -- data)" ]]; then
  git add data
  git commit -q -m "本週新品牌分類（$(basename "$batch")）"
  git push -q origin "HEAD:refs/heads/$branch" || { git fetch -q origin "$branch"; git rebase -q FETCH_HEAD; git push -q origin "HEAD:refs/heads/$branch"; }
fi
WEEK_BRANCH="$branch" npx tsx scripts/weekly-pr.ts section ai raw/weekly-ai.md
