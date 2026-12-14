# HTML 슬라이드 스튜디오 설치(윈도우). 다시 실행하면 새 버전으로 바꾼다. 만든 발표(문서\HTML슬라이드)는 건드리지 않는다.
$ErrorActionPreference = 'Stop'
$Repo = if ($env:HSS_REPO) { $env:HSS_REPO } else { 'https://github.com/KimKyungmin-7788/html-slide-studio.git' }
$Dir = if ($env:HSS_DIR) { $env:HSS_DIR } else { Join-Path $env:USERPROFILE 'html-slide-studio' }

function Stop-Install($why) { Write-Host "설치를 멈췄습니다: $why" -ForegroundColor Red; throw $why }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Stop-Install 'git이 없습니다. https://git-scm.com 에서 설치한 뒤(또는 winget install Git.Git) 다시 설치해 주세요.' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Stop-Install 'Node.js가 없습니다. https://nodejs.org 에서 LTS 버전을 설치한 뒤(또는 winget install OpenJS.NodeJS.LTS) 다시 설치해 주세요.' }
# 윈도우 PowerShell은 바깥 프로그램에 넘기는 글의 큰따옴표를 지우므로 작은따옴표만 쓴다
node -e 'const [a,b]=process.versions.node.split(''.'').map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)'
if ($LASTEXITCODE -ne 0) { Stop-Install "Node.js $(node -v)는 오래된 버전입니다. https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 설치해 주세요." }

if (Test-Path (Join-Path $Dir '.git')) {
  Write-Host "새 버전을 받습니다: $Dir"
  git -C $Dir pull --ff-only
} else {
  Write-Host "내려받습니다: $Dir"
  git -c core.autocrlf=false clone --depth 1 $Repo $Dir
}
if ($LASTEXITCODE -ne 0) { Stop-Install '프로그램을 내려받지 못했습니다. 인터넷 연결을 확인해 주세요.' }
Set-Location $Dir
# npm.ps1은 윈도우 기본 설정에서 막히므로 npm.cmd를 부른다
npm.cmd ci --ignore-scripts --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Stop-Install '필요한 부품을 설치하지 못했습니다.' }
npm.cmd run build
if ($LASTEXITCODE -ne 0) { Stop-Install '편집 화면을 만들지 못했습니다.' }

# 바탕화면 아이콘. 누르면 검은 창이 뜨고 편집 화면이 열린다. 검은 창을 닫으면 꺼진다.
$Start = Join-Path $Dir 'start.cmd'
Set-Content -Path $Start -Encoding ASCII -Value "@echo off`r`ncd /d `"%~dp0`"`r`nnode server\index.ts --open`r`npause"
$Desktop = [Environment]::GetFolderPath('Desktop')
$Link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $Desktop 'HTML 슬라이드 스튜디오.lnk'))
$Link.TargetPath = $Start
$Link.WorkingDirectory = $Dir
$Link.Save()
Write-Host "설치했습니다. 바탕화면의 'HTML 슬라이드 스튜디오' 아이콘을 두 번 누르면 열립니다."
if (-not $env:HSS_NO_START) { Start-Process $Start }
