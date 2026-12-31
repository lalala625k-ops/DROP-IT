param(
  [ValidateSet('all', 'chromium', 'firefox')]
  [string]$Target = 'all',
  [string]$OutputPath,
  [string]$StageDir
)

$ErrorActionPreference = 'Stop'
$extensionRoot = $PSScriptRoot
$extensionsDir = Split-Path $extensionRoot -Parent
$manifestData = Get-Content -LiteralPath (Join-Path $extensionRoot 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $manifestData.version

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

# Explicit allowlist: never include personal files, browser profiles or dependencies.
$sharedFiles = @(
  'background.js', 'ext-api.js', 'processor.js', 'source-reader.js', 'core.js', 'source-rules.js',
  'drag-source.js', 'image-data.js', 'clipboard.js', 'popup.html', 'popup.css', 'popup.js',
  'README.md', 'icons/16.png', 'icons/32.png', 'icons/48.png', 'icons/128.png', 'icons/icon.svg'
)

$chromiumFiles = @('manifest.json', 'offscreen.html', 'offscreen.js') + $sharedFiles
$firefoxFiles = $sharedFiles

if (($OutputPath -or $StageDir) -and $Target -eq 'all') {
  $Target = if ($OutputPath -and $OutputPath.ToLowerInvariant().EndsWith('.xpi')) { 'firefox' } else { 'chromium' }
}

function Copy-StagedExtension {
  param([string]$Browser, [string]$Destination)
  $Destination = [System.IO.Path]::GetFullPath($Destination)
  if (Test-Path -LiteralPath $Destination) {
    Remove-Item -LiteralPath $Destination -Recurse -Force
  }
  New-Item -ItemType Directory -Path $Destination -Force | Out-Null
  $entries = if ($Browser -eq 'firefox') {
    @( @{ Source = 'manifest.firefox.json'; Dest = 'manifest.json' } ) + ($firefoxFiles | ForEach-Object { @{ Source = $_; Dest = $_ } })
  } else {
    $chromiumFiles | ForEach-Object { @{ Source = $_; Dest = $_ } }
  }
  foreach ($entry in $entries) {
    $sourcePath = Join-Path $extensionRoot $entry.Source
    $destPath = Join-Path $Destination $entry.Dest
    New-Item -ItemType Directory -Path (Split-Path $destPath -Parent) -Force | Out-Null
    Copy-Item -LiteralPath $sourcePath -Destination $destPath -Force
  }
  Write-Output $Destination
}

function New-ExtensionArchive {
  param([string]$Browser, [string]$ArchivePath)
  $ArchivePath = [System.IO.Path]::GetFullPath($ArchivePath)
  New-Item -ItemType Directory -Path (Split-Path $ArchivePath -Parent) -Force | Out-Null
  $entries = if ($Browser -eq 'firefox') {
    @( @{ Source = 'manifest.firefox.json'; Entry = 'manifest.json' } ) + ($firefoxFiles | ForEach-Object { @{ Source = $_; Entry = $_ } })
  } else {
    $chromiumFiles | ForEach-Object { @{ Source = $_; Entry = "edge-image-source/$_" } }
  }
  $stream = [System.IO.File]::Open($ArchivePath, [System.IO.FileMode]::Create)
  try {
    $archive = [System.IO.Compression.ZipArchive]::new($stream, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
      foreach ($item in $entries) {
        $sourcePath = Join-Path $extensionRoot $item.Source
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
          $archive, $sourcePath, $item.Entry, [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
      }
    } finally { $archive.Dispose() }
  } finally { $stream.Dispose() }
  Write-Output $ArchivePath
}

if ($StageDir) {
  Copy-StagedExtension -Browser $Target -Destination $StageDir
  exit 0
}

$targets = if ($Target -eq 'all') { @('chromium', 'firefox') } else { @($Target) }
foreach ($browser in $targets) {
  $path = if ($OutputPath) {
    $OutputPath
  } elseif ($browser -eq 'firefox') {
    Join-Path $extensionsDir "firefox-image-source-$version.xpi"
  } else {
    Join-Path $extensionsDir "edge-image-source-$version.zip"
  }
  New-ExtensionArchive -Browser $browser -ArchivePath $path
}
