$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot)
.\scripts\local.ps1
if (-not [Environment]::Is64BitOperatingSystem -or [Environment]::OSVersion.Version.Major -lt 10) {
  throw "Use Windows 10 or later, x64."
}
$archive = ".local/tools/ffmpeg.zip"
$checksum = "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd"
New-Item -ItemType Directory .local/tools -Force | Out-Null
if (-not (Test-Path -LiteralPath $archive) -or (Get-FileHash $archive).Hash -ne $checksum) {
  curl.exe -fsSL "https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip" -o $archive
  if ($LASTEXITCODE -ne 0 -or (Get-FileHash $archive).Hash -ne $checksum) {
    throw "Could not verify FFmpeg 9.1 Essentials."
  }
}
Expand-Archive -LiteralPath $archive -DestinationPath .local/tools -Force
Get-FileHash .local/tools/ffmpeg-9.1-essentials_build/bin/ffmpeg.exe, .local/tools/ffmpeg-9.1-essentials_build/bin/ffprobe.exe
