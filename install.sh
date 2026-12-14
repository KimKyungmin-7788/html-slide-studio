#!/bin/bash
# HTML 슬라이드 스튜디오 설치(맥). 다시 실행하면 새 버전으로 바꾼다. 만든 발표(문서/HTML슬라이드)는 건드리지 않는다.
set -e
REPO="${HSS_REPO:-https://github.com/KimKyungmin-7788/html-slide-studio.git}"
DIR="${HSS_DIR:-$HOME/html-slide-studio}"
ICON="${HSS_ICON:-$HOME/Desktop/HTML 슬라이드 스튜디오.command}"

stop() { echo "설치를 멈췄습니다: $1" >&2; exit 1; }
command -v git >/dev/null || stop "git이 없습니다. 터미널에서 xcode-select --install 을 실행해 설치한 뒤 다시 설치해 주세요."
command -v node >/dev/null || stop "Node.js가 없습니다. https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 설치해 주세요."
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)' \
  || stop "Node.js $(node -v)는 오래된 버전입니다. https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 설치해 주세요."

if [ -d "$DIR/.git" ]; then
  echo "새 버전을 받습니다: $DIR"
  git -C "$DIR" pull --ff-only
else
  echo "내려받습니다: $DIR"
  git clone --depth 1 "$REPO" "$DIR"
fi
cd "$DIR"
npm ci --ignore-scripts --no-audit --no-fund
npm run build

# 바탕화면 아이콘. 누르면 검은 창(터미널)이 뜨고 편집 화면이 열린다. 검은 창을 닫으면 꺼진다.
cat > "$ICON" <<EOF
#!/bin/zsh -li
cd "$DIR" && exec node server/index.ts --open
EOF
chmod +x "$ICON"
echo "설치했습니다. 바탕화면의 'HTML 슬라이드 스튜디오' 아이콘을 두 번 누르면 열립니다."
[ -n "$HSS_NO_START" ] || open "$ICON"
