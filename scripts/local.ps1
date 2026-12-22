$nodeDir = Join-Path $PSScriptRoot '..\.local\tools\node-v26.15.1-win-x64'
$nodeExe = Join-Path $nodeDir 'node.exe'
if (Test-Path -LiteralPath $nodeExe -PathType Leaf) {
    $digest = (Get-FileHash -LiteralPath $nodeExe -Algorithm SHA256).Hash
    if ($digest -ne 'b1ace379282a421fdd144e7b4b6870bec23daba268f8919e3405b307d7c5500e') {
        throw 'Unexpected local Node.js executable. Check the official release checksum.'
    }
    $nodeDir = (Resolve-Path -LiteralPath $nodeDir).Path
    if (($env:Path -split ';', 2)[0] -ne $nodeDir) {
        $env:Path = "$nodeDir;$env:Path"
    }
}

$workspace = node (Join-Path $PSScriptRoot 'local.mjs') | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the project workspace.' }
foreach ($entry in $workspace.PSObject.Properties) {
    [Environment]::SetEnvironmentVariable($entry.Name, $entry.Value, 'Process')
}
