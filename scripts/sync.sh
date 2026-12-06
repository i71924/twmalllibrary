#!/usr/bin/env bash
# 本機同步：補跑本週還沒完成的組別（雲端被擋或失敗的），流程和 GitHub Actions 的每週更新相同：
# 擷取 → 比對 → 寫進本週同一個分支與 PR（一週一個 PR，報告與「需要看」清單自動彙整）→
# 用本機的 Claude 分類本週新品牌，結果也寫進同一個 PR（NO_AI=1 可略過）。
#
# 用法：
#   bash scripts/sync.sh                 只補本週還沒完成的組別（「立即同步」圖示就是跑這個）
#   bash scripts/sync.sh --force skm     不管狀態，重跑指定組別
#   bash scripts/sync.sh --auto          排程用：沒網路就安靜結束；週日 05:00 前不跑（讓雲端先跑）
#
# 一律在排程專用的 clone（~/twmalllibrary-weekly）裡執行：macOS 不讓背景工作在「桌面」資料夾執行 git，
# 而且不會動到你平常工作的資料夾。每次先拉最新的 main，程式有更新會自動以新版重跑。
set -euo pipefail
export PATH="/opt/homebrew/opt/node@20/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
cd "$(dirname "$0")/.."

AUTO=0
FORCE=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --auto) AUTO=1 ;;
    --force) shift; while [[ $# -gt 0 && "$1" != --* ]]; do FORCE+=("$1"); shift; done; continue ;;
    *) echo "不認得的參數：$1" >&2; exit 2 ;;
  esac
  shift
done
say() { [[ $AUTO -eq 1 ]] || echo "$@"; }

# 0. 同一時間只跑一個同步：每小時的排程和手動同步撞在一起時，後來的會把分支切回 main、
#    讓前一個的新品牌分類寫錯分支（2026-12-06 發生過）。以新版重跑（exec）時 PID 不變，沿用同一把鎖。
LOCK=raw/.sync.lock
mkdir -p raw
if [[ -z "${SYNC_REEXEC:-}" ]]; then
  if ! mkdir "$LOCK" 2>/dev/null; then
    pid=$(cat "$LOCK/pid" 2>/dev/null || true)
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      say "另一個同步正在執行（PID $pid），這次不執行。"
      exit 0
    fi
    rm -rf "$LOCK" && mkdir "$LOCK" # 上次異常結束留下的鎖
  fi
  # 執行期間不讓電腦閒置睡眠（睡眠會中斷擷取與 Claude 分類）；本程式結束 caffeinate 就跟著結束
  command -v caffeinate >/dev/null && { caffeinate -i -w $$ & }
fi
mkdir -p "$LOCK" # macOS 的 bash 3.2 在 exec 時也會執行 EXIT trap，以新版重跑時鎖已被刪，這裡補回
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

# 1. 網路：排程模式最多等 30 秒（沒網路就下個小時再說）；手動模式等 2 分鐘
tries=$([[ $AUTO -eq 1 ]] && echo 3 || echo 12)
for i in $(seq 1 "$tries"); do
  git ls-remote -q origin HEAD >/dev/null 2>&1 && break
  if [[ $i -eq $tries ]]; then say "連不上 GitHub，請確認網路後再試一次。"; exit $([[ $AUTO -eq 1 ]] && echo 0 || echo 1); fi
  sleep 10
done

# 2. 排程專用的 clone：上次若中途中斷（例如斷網）留下的變更直接丟掉
if [[ "${WEEKLY_DEDICATED:-}" == "1" ]]; then
  git switch -q -f main
  git reset -q --hard
  git clean -fdq -- data
elif [[ -n "$(git status --porcelain -- . ':!raw')" ]]; then
  echo "工作目錄有未提交的變更，為避免混進 PR，這次不執行。" >&2
  exit 1
fi

# 3. 拉最新的 main；拉到新版程式就以新版重跑（bash 會繼續讀舊檔）
git switch -q main
before_pull=$(git rev-parse HEAD)
git pull -q --ff-only origin main
if [[ "$(git rev-parse HEAD)" != "$before_pull" && -z "${SYNC_REEXEC:-}" ]]; then
  export SYNC_REEXEC=1
  args=(); [[ $AUTO -eq 1 ]] && args+=(--auto); [[ ${#FORCE[@]} -gt 0 ]] && args+=(--force "${FORCE[@]}")
  exec bash "$0" ${args[@]+"${args[@]}"} # bash 3.2：空陣列不能直接展開
fi

# 4. 套件（只在 package-lock 變動時重裝）
lock_sha=$(shasum package-lock.json | cut -d' ' -f1)
if [[ ! -f node_modules/.lock-sha || "$(cat node_modules/.lock-sha)" != "$lock_sha" ]]; then
  say "安裝套件…"
  npm ci --silent --no-audit --no-fund
  echo "$lock_sha" > node_modules/.lock-sha
fi

# 5. 決定要跑哪些組別
if [[ ${#FORCE[@]} -gt 0 ]]; then
  TARGETS=("${FORCE[@]}")
else
  read -r -a TARGETS <<< "$(npx tsx scripts/week-status.ts $([[ $AUTO -eq 1 ]] && echo --auto))"
fi
if [[ ${#TARGETS[@]} -eq 0 ]]; then
  say "本週 10 組都已完成（已合併或有待審的 PR），不需要同步。"
  # 新品牌分類若上次沒跑完（例如當時沒網路），這裡補跑；沒有新品牌時很快就結束
  [[ -z "${NO_AI:-}" ]] && bash scripts/weekly-ai.sh >/dev/null 2>&1 || true
  exit 0
fi

TODAY=$(TZ=Asia/Taipei date +%F)
mkdir -p raw/weekly-logs
exec > >(tee -a "raw/weekly-logs/$TODAY.log") 2>&1
echo "=== $(date '+%F %T') 同步：${TARGETS[*]}$([[ $AUTO -eq 1 ]] && echo '（排程自動）')"
if [[ " ${TARGETS[*]} " =~ \ (feds|mitsui|gloria)\  ]]; then
  npx playwright install chromium >/dev/null
fi

# 6. 依序跑各組，全部寫進本週同一個分支與 PR（scripts/weekly-run.sh，雲端也用同一支）
bash scripts/weekly-run.sh "${TARGETS[@]}"

# 7. 本週新品牌的業種分類：本機有 Claude 才跑，結果寫進同一個 PR（scripts/weekly-ai.sh）
if [[ -z "${NO_AI:-}" ]]; then
  bash scripts/weekly-ai.sh || echo "新品牌分類失敗，下次同步再試"
fi

git switch -q main
echo "=== 完成 $(date '+%F %T')"
