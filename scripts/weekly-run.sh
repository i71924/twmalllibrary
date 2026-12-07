#!/usr/bin/env bash
# 依序跑多組週更，全部寫進「本週」同一個分支與 PR（雲端 workflow 和本機 sync.sh 共用）。
# 依序跑也確保品牌歸戶共用同一份索引（同時跑會產生重複品牌）。
# 用法：bash scripts/weekly-run.sh <組別…>
#   DRY_RUN=1：只產生報告，不推送、不開 PR（資料會還原）
#   WEEK_BRANCH=<分支>：指定分支（測試用）
# 只能在可以丟棄本機變更的 clone 裡跑（CI、~/twmalllibrary-weekly）：每組開始前會把分支重設成遠端的版本。
set -euo pipefail
cd "$(dirname "$0")/.."

branch=$(npx tsx scripts/weekly-pr.ts branch)
echo "本週分支：$branch"

# 切到本週分支的最新版本，並帶進 main 的最新資料（例如週中合併的分類 PR）
sync_branch() {
  git fetch -q origin main
  if git ls-remote --exit-code --heads origin "$branch" >/dev/null 2>&1; then
    git fetch -q origin "$branch"
    git switch -q -C "$branch" FETCH_HEAD
    if ! git merge -q --no-edit origin/main >/dev/null 2>&1; then
      git merge --abort || true
      echo "（本週分支和 main 有衝突，這次先不帶進 main 的新變更）"
    fi
  else
    git switch -q -C "$branch" origin/main
  fi
}

push_branch() {
  if ! git push -q origin "HEAD:refs/heads/$branch"; then
    # 別處剛推過（例如雲端和本機同時在跑）：疊在最新版本上再推一次
    git fetch -q origin "$branch"
    git rebase -q FETCH_HEAD
    git push -q origin "HEAD:refs/heads/$branch"
  fi
}

for g in "$@"; do
  echo "--- $g"
  sync_branch
  report="raw/weekly-$g.md"
  out="raw/weekly-$g.out"
  rm -f "$out" "${report%.md}.json"
  REPORT_FILE="$report" GITHUB_OUTPUT="$out" npx tsx scripts/weekly.ts "$g" | grep -E "個櫃位|個品牌|⚠|資料有變更|自動重跑" || true
  if [[ ! -f "${report%.md}.json" ]]; then
    echo "$g：比對程式沒有產生結果"
    continue
  fi
  if [[ "${DRY_RUN:-}" == "1" ]]; then
    git checkout -q -- data && git clean -fdq -- data
    echo "（試跑：報告在 $report，資料已還原）"
    continue
  fi
  # 提交前確認櫃位都指到存在的品牌；不正常就整組不提交、不更新 PR（下次同步會再補跑這組）
  if ! npx tsx scripts/check-refs.ts; then
    git checkout -q -- data && git clean -fdq -- data
    echo "⚠ $g：有櫃位指向不存在的品牌，這組本次不提交（下次同步再試）"
    continue
  fi
  if [[ -n "$(git status --porcelain -- data)" ]]; then
    git add data
    git commit -q -m "$(grep -m1 '^title=' "$out" | cut -d= -f2-)"
    push_branch
  fi
  # 分支已經在遠端（有異動）才能開／更新 PR
  if git ls-remote --exit-code --heads origin "$branch" >/dev/null 2>&1; then
    npx tsx scripts/weekly-pr.ts publish "$report"
  fi
done
