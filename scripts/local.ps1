$workspace = node (Join-Path $PSScriptRoot 'local.mjs') | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the project workspace.' }
foreach ($entry in $workspace.PSObject.Properties) {
    [Environment]::SetEnvironmentVariable($entry.Name, $entry.Value, 'Process')
}
