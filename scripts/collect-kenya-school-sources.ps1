[CmdletBinding()]
param(
  [switch]$Collect
)

# Strict local-source collector. It has no imports from app/, lib/textbooks/, or
# lib/textbook-workflow/ and never creates chunks, embeddings, database rows, or index entries.
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$packRoot = Join-Path $projectRoot "data\kenya-school-source-pack"
$planPath = Join-Path $packRoot "collection-plan.json"
$downloadRoot = Join-Path $packRoot "downloads"
$manifestRoot = Join-Path $packRoot "manifests"
$allowedHosts = @("kicd.ac.ke", "www.kicd.ac.ke", "lms.kec.ac.ke", "epubs.kec.ac.ke", "knec.ac.ke", "www.knec.ac.ke")
$userAgent = "KenyaSchoolSourceCollector/2.0 (+local catalogue; no RAG ingestion)"

function Assert-PathInsidePack([string]$Path) {
  $full = [IO.Path]::GetFullPath($Path)
  $root = [IO.Path]::GetFullPath($packRoot).TrimEnd('\') + '\'
  if (-not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw "Path escaped source pack: $Path" }
  return $full
}

function Safe-Name([string]$Value) {
  $clean = [Uri]::UnescapeDataString($Value) -replace '[<>:"/\\|?*\x00-\x1f]', '_' -replace '\s+', ' '
  $clean = $clean.Trim(' ', '.')
  if (!$clean) { return "source" }
  return $clean.Substring(0, [Math]::Min($clean.Length, 120))
}

function Assert-OfficialUrl([string]$Url) {
  $uri = [Uri]$Url
  if ($uri.Scheme -ne "https" -or $allowedHosts -notcontains $uri.Host.ToLowerInvariant()) { throw "Rejected non-official URL: $Url" }
  return $uri
}

function Get-Sha256([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }

function Get-FileKind([string]$Path) {
  $bytes = [IO.File]::ReadAllBytes($Path)
  if ($bytes.Length -lt 8) { return $null }
  $ascii = [Text.Encoding]::ASCII.GetString($bytes, 0, [Math]::Min($bytes.Length, 1024)).TrimStart()
  if ($ascii -match '(?i)^<(?:!doctype|html|head|body)|<html') { return $null }
  if ($bytes[0] -eq 0x25 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x44 -and $bytes[3] -eq 0x46 -and $bytes[4] -eq 0x2D) { return @{ type="PDF"; extension=".pdf" } }
  if ($bytes[0] -eq 0xD0 -and $bytes[1] -eq 0xCF -and $bytes[2] -eq 0x11 -and $bytes[3] -eq 0xE0 -and $bytes[4] -eq 0xA1 -and $bytes[5] -eq 0xB1 -and $bytes[6] -eq 0x1A -and $bytes[7] -eq 0xE1) { return @{ type="DOC"; extension=".doc" } }
  if ($bytes[0] -eq 0x50 -and $bytes[1] -eq 0x4B -and $bytes[2] -in 3,5 -and $bytes[3] -in 4,6,8) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    try {
      $zip = [IO.Compression.ZipFile]::OpenRead($Path)
      $names = @($zip.Entries | ForEach-Object FullName)
      $zip.Dispose()
      if ($names -contains "mimetype" -and $names -contains "META-INF/container.xml") { return @{ type="EPUB"; extension=".epub" } }
      if ($names -contains "[Content_Types].xml" -and ($names | Where-Object { $_ -like "word/*" })) { return @{ type="DOCX"; extension=".docx" } }
    } catch {}
  }
  return $null
}

function Get-ReadiumResourceUrl([string]$Url) {
  $uri = [Uri]$Url
  if ($uri.Host -notin @("epubs.kec.ac.ke", "www.epubs.kec.ac.ke") -or $uri.AbsolutePath -notmatch '/readium/?$') { return $null }
  $query = [Web.HttpUtility]::ParseQueryString($uri.Query)
  $value = $query.Get("epub")
  if (!$value) { return $null }
  $candidate = [Uri]::UnescapeDataString($value)
  Assert-OfficialUrl $candidate | Out-Null
  return $candidate
}

function Get-Page([string]$Url) {
  Assert-OfficialUrl $Url | Out-Null
  return Invoke-WebRequest -Uri $Url -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 20 -Headers @{ "User-Agent"=$userAgent; "Accept"="text/html,application/xhtml+xml" }
}

function Get-PageTitle($Response) {
  if ($Response.Content -match '(?is)<title[^>]*>(.*?)</title>') { return ([Net.WebUtility]::HtmlDecode($Matches[1]) -replace '<[^>]+>', ' ' -replace '\s+', ' ').Trim() }
  return ""
}

function Get-AbsoluteUrl([string]$Base, [string]$Href) {
  if (!$Href -or $Href -match '^(?i)(javascript:|mailto:|#)') { return $null }
  try { return ([Uri]::new([Uri]$Base, $Href)).AbsoluteUri } catch { return $null }
}

function Get-LinkHref($Link) {
  if ($Link.PSObject.Properties["href"]) { return [string]$Link.href }
  if ($Link.PSObject.Properties["Href"]) { return [string]$Link.Href }
  return $null
}

function Get-PageLinks($Response) {
  $links = New-Object Collections.Generic.List[object]
  # Invoke-WebRequest has different link object shapes between PowerShell
  # versions, so parse anchors from the received HTML rather than trusting it.
  foreach ($match in [regex]::Matches([string]$Response.Content, '(?is)<a\b[^>]*\bhref\s*=\s*["'']([^"'']+)["''][^>]*>(.*?)</a>')) {
    $links.Add([pscustomobject]@{ href=[Net.WebUtility]::HtmlDecode($match.Groups[1].Value); label=(([Net.WebUtility]::HtmlDecode($match.Groups[2].Value) -replace '<[^>]+>', ' ' -replace '\s+', ' ').Trim()) })
  }
  return $links
}

function Get-DocumentCandidates($Response, [string]$SourcePage) {
  $out = New-Object Collections.Generic.List[object]
  foreach ($link in Get-PageLinks $Response) {
    $url = Get-AbsoluteUrl $SourcePage $link.href
    if (!$url) { continue }
    $label = $link.label
    $readium = Get-ReadiumResourceUrl $url
    if ($readium) { $url = $readium }
    if ($url -match '(?i)\.(pdf|epub|docx?|zip)(?:[?#].*)?$') { $out.Add([pscustomobject]@{ Url=$url; Label=$label }) }
  }
  $html = [Net.WebUtility]::HtmlDecode([string]$Response.Content)
  foreach ($match in [regex]::Matches($html, 'https?://[^"''<>\s]+?\.(?:pdf|epub|docx?)(?:\?[^"''<>\s]*)?')) {
    $out.Add([pscustomobject]@{ Url=$match.Value; Label=(Get-PageTitle $Response) })
  }
  foreach ($match in [regex]::Matches($html, '(?i)(?:[?&])file=([^&"''<>\s]+)')) {
    $candidate = [Uri]::UnescapeDataString($match.Groups[1].Value)
    if ($candidate -match '(?i)^https://.+\.(pdf|epub|docx?)(?:[?#].*)?$') { $out.Add([pscustomobject]@{ Url=$candidate; Label=(Get-PageTitle $Response) }) }
  }
  return $out | Sort-Object Url -Unique
}

function Test-Context([object]$Source, [string]$PageTitle, [string]$LinkLabel) {
  $context = "$PageTitle $LinkLabel"
  if ($context -match '(?i)teacher\s*(guide|manual)|facilitator|tusome|story\s*reader|novel|carbon\s*literacy|health\s*literacy|financial\s*literacy|special\s*needs|sne') { return $false }
  switch ($Source.kind) {
    "STUDENT_BOOK" {
      $hasBookRole = $context -match '(?i)(learner|pupil|student).{0,30}(book|coursebook|textbook)|\b(coursebook|course book|textbook)\b'
      # A course landing page alone is not enough. The visible title or link must
      # also establish the requested grade/form before the file can be accepted.
      $levelPattern = if ($Source.level -match '^Grade\s+(\d+)$') { "(?i)\\bgrade\\s*$($Matches[1])\\b" } elseif ($Source.level -match '^Form\s+(\d+)$') { "(?i)\\bform\\s*$($Matches[1])\\b" } else { "(?i)\\b$([regex]::Escape($Source.level))\\b" }
      return $hasBookRole -and $context -match $levelPattern
    }
    "CURRICULUM_DESIGN" { return $context -match '(?i)curriculum\s+design' }
    "APPROVED_LIST" { return $context -match '(?i)(approved|orange\s+book).{0,60}(course|material|book)|list\s+of\s+approved' }
    "ASSESSMENT_REFERENCE" { return $context -match '(?i)(kpsea|kjsea|kcse|school.?based assessment|sba|timetable|regulation|project|practical|format|instruction|guideline)' }
    default { return $false }
  }
}

function Get-RelativeDirectory([object]$Source) {
  if ($Source.system -eq "ASSESSMENT_FORMATS") { return "ASSESSMENT_FORMATS" }
  return Join-Path $Source.system $Source.level
}

function New-ManifestEntry([object]$Source, [string]$Title, [string]$SourcePage, [string]$DirectResourceUrl, [string]$Status, $File, $Kind, [string]$Message) {
  [pscustomobject][ordered]@{
    system=$Source.system; grade_or_form=$Source.level; subject=$Source.subject; title=$Title; publisher_or_source=$Source.publisher
    document_type=if ($Kind) { $Kind.type } else { $null }; source_page=$SourcePage; direct_resource_url=$DirectResourceUrl
    local_path=if ($File) { $File.FullName.Substring($projectRoot.Length + 1).Replace('\','/') } else { $null }
    file_size=if ($File) { $File.Length } else { $null }; sha256=if ($File) { Get-Sha256 $File.FullName } else { $null }
    rights_licence_status=$Source.rights_status; intended_later_use=$Source.intended_later_use; collection_status=$Status; note=$Message
  }
}

function Save-Document([object]$Source, [string]$Title, [string]$SourcePage, [string]$ResourceUrl, [hashtable]$KnownHashes) {
  $temp = Join-Path $env:TEMP ("kenya-source-" + [Guid]::NewGuid().ToString("N") + ".part")
  try {
    Assert-OfficialUrl $ResourceUrl | Out-Null
    Invoke-WebRequest -Uri $ResourceUrl -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 120 -Headers @{ "User-Agent"=$userAgent; "Accept"="application/pdf,application/epub+zip,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" } -OutFile $temp
    $kind = Get-FileKind $temp
    if (!$kind) { return New-ManifestEntry $Source $Title $SourcePage $ResourceUrl "REJECTED" $null $null "Rejected: response is HTML or an unsupported/unverified file type." }
    $hash = Get-Sha256 $temp
    if ($KnownHashes.ContainsKey($hash)) { return New-ManifestEntry $Source $Title $SourcePage $ResourceUrl "DUPLICATE" (Get-Item -LiteralPath $KnownHashes[$hash]) $kind "SHA-256 duplicate; no second copy saved." }
    $directory = Assert-PathInsidePack (Join-Path $downloadRoot (Get-RelativeDirectory $Source))
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
    $stem = Safe-Name ([IO.Path]::GetFileNameWithoutExtension(([Uri]$ResourceUrl).AbsolutePath))
    if ($stem -eq "source") { $stem = Safe-Name $Title }
    $destination = Assert-PathInsidePack (Join-Path $directory ("{0}-{1}{2}" -f $stem, $hash.Substring(0,12), $kind.extension))
    Move-Item -LiteralPath $temp -Destination $destination
    $file = Get-Item -LiteralPath $destination
    $KnownHashes[$hash] = $destination
    return New-ManifestEntry $Source $Title $SourcePage $ResourceUrl "ACCEPTED" $file $kind "Signature and container validation passed."
  } catch { return New-ManifestEntry $Source $Title $SourcePage $ResourceUrl "ERROR" $null $null $_.Exception.Message }
  finally { if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force } }
}

function Get-KecStudentBookEntries([object]$Seed, [hashtable]$KnownHashes) {
  $entries = New-Object Collections.Generic.List[object]
  $source = [pscustomobject]@{
    system=if ($Seed.level -match '^Form') { "KCSE" } else { "CBC" }; level=$Seed.level; subject="Unspecified"
    title="Kenya Education Cloud student book discovery"; publisher="Kenya Education Cloud"; kind="STUDENT_BOOK"
    source_page=$Seed.source_page; direct_resource_url=$null; rights_status="PUBLICLY_ACCESSIBLE_RIGHTS_REVIEW_BEFORE_RAG"
    intended_later_use="manual rights review and possible authorised textbook grounding"
  }
  $queue = [Collections.Generic.Queue[object]]::new()
  $queue.Enqueue([pscustomobject]@{ url=$Seed.source_page; depth=0 })
  $visited = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  $pageBudget = 8
  while ($queue.Count -gt 0) {
    $node = $queue.Dequeue()
    if ($pageBudget -le 0 -or $node.depth -gt 3 -or !$visited.Add($node.url)) { continue }
    $pageBudget--
    try { $page = Get-Page $node.url } catch { $entries.Add((New-ManifestEntry $source $source.title $node.url $null "ERROR" $null $null $_.Exception.Message)); continue }
    $pageTitle = Get-PageTitle $page
    foreach ($candidate in Get-DocumentCandidates $page $node.url) {
      if (Test-Context $source $pageTitle $candidate.Label) { $entries.Add((Save-Document $source $candidate.Label $node.url $candidate.Url $KnownHashes)) }
      else { $entries.Add((New-ManifestEntry $source $candidate.Label $node.url $candidate.Url "REJECTED" $null $null "Title/resource context does not prove a permitted student book for the requested grade/form.")) }
    }
    if ($node.depth -eq 3) { continue }
    foreach ($link in Get-PageLinks $page) {
      $next = Get-AbsoluteUrl $node.url $link.href
      if (!$next) { continue }
      try { $uri = Assert-OfficialUrl $next } catch { continue }
      if ($uri.Host -notin @("lms.kec.ac.ke", "epubs.kec.ac.ke")) { continue }
      if ($uri.AbsolutePath -match '^/(course|mod/(?:resource|book|page))/') { $queue.Enqueue([pscustomobject]@{ url=$next; depth=($node.depth + 1) }) }
    }
  }
  return $entries
}

if (!(Test-Path -LiteralPath $planPath)) { throw "Missing collection plan: $planPath" }
$plan = Get-Content -LiteralPath $planPath -Raw | ConvertFrom-Json
New-Item -ItemType Directory -Force -Path $manifestRoot | Out-Null

if (!$Collect) {
  $plan | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $manifestRoot "collection-plan.json") -Encoding utf8
  Write-Host "PLAN ONLY. No files were downloaded. No RAG, embeddings, chunks, database, or index code was executed."
  Write-Host "Run only after approval: powershell -ExecutionPolicy Bypass -File scripts/collect-kenya-school-sources.ps1 -Collect"
  exit 0
}

$hashes = @{}
Get-ChildItem -LiteralPath $downloadRoot -File -Recurse -ErrorAction SilentlyContinue | ForEach-Object { $hashes[(Get-Sha256 $_.FullName)] = $_.FullName }
$manifest = New-Object Collections.Generic.List[object]
foreach ($source in $plan.sources) {
  $page = $null
  try { $page = Get-Page $source.source_page } catch { $manifest.Add((New-ManifestEntry $source $source.title $source.source_page $source.direct_resource_url "ERROR" $null $null $_.Exception.Message)); continue }
  $pageTitle = Get-PageTitle $page
  $candidates = if ($source.direct_resource_url) { @([pscustomobject]@{ Url=$source.direct_resource_url; Label=$source.title }) } else { Get-DocumentCandidates $page $source.source_page }
  foreach ($candidate in $candidates) {
    if (!(Test-Context $source $pageTitle $candidate.Label)) { $manifest.Add((New-ManifestEntry $source $candidate.Label $source.source_page $candidate.Url "REJECTED" $null $null "Title/resource context does not meet this source's permitted scope.")); continue }
    $manifest.Add((Save-Document $source $candidate.Label $source.source_page $candidate.Url $hashes))
  }
}
foreach ($seed in $plan.kenya_education_cloud_student_book_discovery.seeds) {
  foreach ($entry in Get-KecStudentBookEntries $seed $hashes) { $manifest.Add($entry) }
}
$manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $manifestRoot "documents.json") -Encoding utf8
$manifest | Export-Csv -LiteralPath (Join-Path $manifestRoot "documents.csv") -NoTypeInformation -Encoding utf8
Write-Host "Local collection complete. This script created only local files and manifests; it did not execute the RAG pipeline."
