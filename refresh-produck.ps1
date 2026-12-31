# Publish only the public status fields of the unique saved QA workflow.
$ErrorActionPreference = 'Stop'
$cli = Join-Path $HOME '.produck/bin/produck.cmd'
if (!(Test-Path -LiteralPath $cli)) { $cli = 'produck' }
$json = & $cli journeys
if ($LASTEXITCODE -ne 0) { throw 'Could not read Produck journeys.' }
$entries = @(($json | ConvertFrom-Json) | Where-Object familyKey -eq 'node-release-checks')
if ($entries.Count -ne 1) { throw 'Expected one release QA variant. Review the registry before publishing.' }
$row = $entries[0]
if ($row.status -notin @('verified','unverified') -or $row.successfulRuns -isnot [long] -and $row.successfulRuns -isnot [int] -or $row.successfulRuns -lt 0 -or $row.version -lt 1) { throw 'Unexpected registry fields.' }
$path = Join-Path $PSScriptRoot 'produck-verified-replay.json'
$proof = Get-Content -Encoding UTF8 -Raw -LiteralPath $path | ConvertFrom-Json
if ($proof.developmentCheck.workflow -ne ('produck-' + $row.familyKey)) { throw 'Unexpected workflow.' }
$snapshot = [ordered]@{
  workflow = $proof.developmentCheck.workflow
  version = $row.version
  status = $row.status
  successfulRuns = $row.successfulRuns
  observedAt = [DateTime]::UtcNow.ToString('s') + 'Z'
}
$snapshot | ConvertTo-Json -Compress | node -e "const fs=require('node:fs');const file=process.argv[1];const proof=JSON.parse(fs.readFileSync(file,'utf8'));proof.developmentRegistry=JSON.parse(fs.readFileSync(0,'utf8').trim());fs.writeFileSync(file,JSON.stringify(proof,null,2)+'\n')" $path
if ($LASTEXITCODE -ne 0) { throw 'Failed to write snapshot.' }
$snapshot

