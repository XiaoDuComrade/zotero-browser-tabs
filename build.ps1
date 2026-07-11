$ErrorActionPreference = "Stop"

$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$distDir = Join-Path $projectDir "dist"
$xpiPath = Join-Path $distDir "browser-tabs-0.1.2.xpi"

New-Item -ItemType Directory -Force -Path $distDir | Out-Null
Remove-Item -LiteralPath $xpiPath -Force -ErrorAction SilentlyContinue

Add-Type -AssemblyName System.IO.Compression
$stream = [IO.File]::Open($xpiPath, [IO.FileMode]::CreateNew)
$archive = [IO.Compression.ZipArchive]::new(
  $stream,
  [IO.Compression.ZipArchiveMode]::Create,
  $false
)

try {
  $files = @{
    "manifest.json" = Join-Path $projectDir "manifest.json"
    "bootstrap.js" = Join-Path $projectDir "bootstrap.js"
  }
  Get-ChildItem -LiteralPath (Join-Path $projectDir "icons") -File | ForEach-Object {
    $files["icons/$($_.Name)"] = $_.FullName
  }
  foreach ($entryName in $files.Keys) {
    $entry = $archive.CreateEntry($entryName, [IO.Compression.CompressionLevel]::Optimal)
    $entryStream = $entry.Open()
    $fileStream = [IO.File]::OpenRead($files[$entryName])
    try {
      $fileStream.CopyTo($entryStream)
    }
    finally {
      $fileStream.Dispose()
      $entryStream.Dispose()
    }
  }
}
finally {
  $archive.Dispose()
  $stream.Dispose()
}

Write-Output $xpiPath
