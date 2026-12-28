# =============================================================================
# ESP32 Code Symphony - Skrip Pengecekan & Instalasi Dependensi (Windows)
# =============================================================================
# Penggunaan (PowerShell):
#   powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
#   powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -CheckOnly
# =============================================================================

[CmdletBinding()]
param(
    [switch]$CheckOnly
)

$ErrorActionPreference = 'Continue'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir

$Summary = New-Object System.Collections.Generic.List[object]

function Add-Summary {
    param(
        [string]$Name,
        [string]$Status,
        [string]$Location
    )
    $Summary.Add([PSCustomObject]@{
        Komponen = $Name
        Status   = $Status
        Lokasi   = $Location
    })
}

function Write-Header {
    param([string]$Title)
    Write-Host ""
    Write-Host "=================================================================" -ForegroundColor Cyan
    Write-Host "  $Title" -ForegroundColor Cyan
    Write-Host "=================================================================" -ForegroundColor Cyan
}

function Write-Info { param([string]$Msg) Write-Host "[INFO] $Msg" -ForegroundColor Cyan }
function Write-Ok   { param([string]$Msg) Write-Host "[OK]   $Msg" -ForegroundColor Green }
function Write-Warn { param([string]$Msg) Write-Host "[WARN] $Msg" -ForegroundColor Yellow }
function Write-Err  { param([string]$Msg) Write-Host "[ERR]  $Msg" -ForegroundColor Red }

function Refresh-SessionPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable('Path', 'Machine')
    $userPath = [System.Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = (@($machinePath, $userPath) | Where-Object { $_ }) -join ';'
}

function Ask-YesNo {
    param(
        [string]$Prompt,
        [ValidateSet('Y', 'N')]
        [string]$Default = 'Y'
    )
    $hint = if ($Default -eq 'Y') { '[Y/n]' } else { '[y/N]' }
    while ($true) {
        $ans = Read-Host "$Prompt $hint"
        if ([string]::IsNullOrWhiteSpace($ans)) { $ans = $Default }
        switch ($ans.Trim().ToLowerInvariant()) {
            { $_ -in @('y', 'yes', 'ya') } { return $true }
            { $_ -in @('n', 'no', 't', 'tidak') } { return $false }
            default { Write-Host "  Masukkan Y (ya) atau n (tidak)." -ForegroundColor Gray }
        }
    }
}

function Ask-InstallOrSkip {
    param([string]$Label)
    if ($CheckOnly) {
        Write-Host "  (-CheckOnly aktif: instalasi dilewati)" -ForegroundColor Gray
        return $false
    }
    while ($true) {
        $ans = Read-Host "  '$Label' belum terinstal. Mau diinstalkan atau di-skip? [I]nstal / [S]kip"
        switch ($ans.Trim().ToLowerInvariant()) {
            { $_ -in @('i', 'instal', 'install', 'y', 'ya') } { return $true }
            { $_ -in @('s', 'skip', 'n', 'no', 'tidak') } { return $false }
            default { Write-Host "  Masukkan I untuk instal atau S untuk skip." -ForegroundColor Gray }
        }
    }
}

function Confirm-DetectedLocation {
    param(
        [string]$Label,
        [string]$DetectedPath,
        [string]$VersionInfo,
        [ValidateSet('File', 'Dir', 'Idf')]
        [string]$CheckType = 'File'
    )
    Write-Host "  Ditemukan : " -NoNewline -ForegroundColor Green
    Write-Host $DetectedPath -ForegroundColor White
    if ($VersionInfo) {
        Write-Host "  Versi     : $VersionInfo"
    }

    if ($CheckOnly) {
        return $DetectedPath
    }

    if (Ask-YesNo -Prompt "  Apakah lokasi '$Label' ini sudah benar?" -Default 'Y') {
        return $DetectedPath
    }

    while ($true) {
        $custom = Read-Host "  Masukkan path '$Label' yang benar (atau Enter untuk skip)"
        if ([string]::IsNullOrWhiteSpace($custom)) {
            return $null
        }
        $custom = $custom.Trim().Trim('"')
        $valid = switch ($CheckType) {
            'File' { Test-Path -LiteralPath $custom -PathType Leaf }
            'Dir'  { Test-Path -LiteralPath $custom -PathType Container }
            'Idf'  { (Test-Path -LiteralPath (Join-Path $custom 'export.bat') -PathType Leaf) }
        }
        if ($valid) {
            Write-Ok "Path custom valid: $custom"
            return $custom
        }
        Write-Warn "Path '$custom' tidak valid atau tidak sesuai ($CheckType). Coba lagi."
    }
}

function Has-Winget {
    return [bool](Get-Command winget -ErrorAction SilentlyContinue)
}

function Install-WithWinget {
    param(
        [string]$PackageId,
        [string[]]$ExtraArgs = @()
    )
    if (-not (Has-Winget)) {
        Write-Err "winget tidak tersedia di komputer ini. Instal manual atau aktifkan 'App Installer' dari Microsoft Store."
        return $false
    }
    $wingetArgs = @(
        'install', '--id', $PackageId, '-e',
        '--source', 'winget',
        '--accept-package-agreements',
        '--accept-source-agreements'
    )
    if ($ExtraArgs.Count -gt 0) {
        $wingetArgs += $ExtraArgs
    }
    Write-Info "Menjalankan: winget $($wingetArgs -join ' ')"
    & winget @wingetArgs
    $ok = ($LASTEXITCODE -eq 0)
    Refresh-SessionPath
    return $ok
}

function Get-EspressifToolRoots {
    $roots = @()
    if ($env:IDF_TOOLS_PATH) { $roots += $env:IDF_TOOLS_PATH }
    if ($env:USERPROFILE) { $roots += (Join-Path $env:USERPROFILE '.espressif') }
    $roots += 'C:\Espressif'
    $unique = @()
    $seen = @{}
    foreach ($r in $roots) {
        if ($r -and (Test-Path -LiteralPath $r -PathType Container)) {
            $key = $r.TrimEnd('\').ToLowerInvariant()
            if (-not $seen.ContainsKey($key)) {
                $seen[$key] = $true
                $unique += $r
            }
        }
    }
    return $unique
}

function Find-EspressifToolPaths {
    param([ValidateSet('python', 'cmake', 'ninja')][string]$ToolName)
    $results = @()
    foreach ($root in (Get-EspressifToolRoots)) {
        switch ($ToolName) {
            'python' {
                $pyEnvRoot = Join-Path $root 'python_env'
                if (Test-Path -LiteralPath $pyEnvRoot -PathType Container) {
                    Get-ChildItem -LiteralPath $pyEnvRoot -Directory -ErrorAction SilentlyContinue |
                        Sort-Object Name -Descending |
                        ForEach-Object {
                            $exe = Join-Path $_.FullName 'Scripts\python.exe'
                            if (Test-Path -LiteralPath $exe -PathType Leaf) { $results += $exe }
                        }
                }
            }
            'cmake' {
                $cmakeRoot = Join-Path $root 'tools\cmake'
                if (Test-Path -LiteralPath $cmakeRoot -PathType Container) {
                    Get-ChildItem -LiteralPath $cmakeRoot -Directory -ErrorAction SilentlyContinue |
                        Sort-Object {
                            $v = $null
                            if ([version]::TryParse(($_.Name -replace '[^0-9.]', ''), [ref]$v)) { $v } else { [version]'0.0.0' }
                        } -Descending |
                        ForEach-Object {
                            $exe = Join-Path $_.FullName 'bin\cmake.exe'
                            if (Test-Path -LiteralPath $exe -PathType Leaf) { $results += $exe }
                        }
                }
            }
            'ninja' {
                $ninjaRoot = Join-Path $root 'tools\ninja'
                if (Test-Path -LiteralPath $ninjaRoot -PathType Container) {
                    Get-ChildItem -LiteralPath $ninjaRoot -Directory -ErrorAction SilentlyContinue |
                        Sort-Object {
                            $v = $null
                            if ([version]::TryParse(($_.Name -replace '[^0-9.]', ''), [ref]$v)) { $v } else { [version]'0.0.0' }
                        } -Descending |
                        ForEach-Object {
                            $exe = Join-Path $_.FullName 'ninja.exe'
                            if (Test-Path -LiteralPath $exe -PathType Leaf) { $results += $exe }
                        }
                }
            }
        }
    }
    return $results
}

function Find-EspIdfInstallations {
    $found = New-Object System.Collections.Generic.List[string]
    $seen = @{}
    $skipNames = @('.git', 'components', 'examples', 'docs', 'tools', 'python_env', 'node_modules', 'dist', 'managed_components', 'test_apps', 'build')

    $addIfIdf = {
        param([string]$Dir)
        if (-not $Dir) { return }
        $norm = $Dir.TrimEnd('\')
        $key = $norm.ToLowerInvariant()
        if ($seen.ContainsKey($key)) { return }
        if (Test-Path -LiteralPath (Join-Path $norm 'export.bat') -PathType Leaf) {
            $seen[$key] = $true
            $found.Add($norm)
        }
    }

    if ($env:IDF_PATH) { & $addIfIdf $env:IDF_PATH }

    $roots = @('C:\Espressif', 'C:\esp')
    if ($env:USERPROFILE) {
        $roots += (Join-Path $env:USERPROFILE 'esp')
        $roots += (Join-Path $env:USERPROFILE '.espressif')
    }
    if ($env:IDF_TOOLS_PATH) { $roots += $env:IDF_TOOLS_PATH }

    $visited = @{}
    $queue = New-Object System.Collections.Generic.Queue[object]
    foreach ($r in $roots) {
        if ($r -and (Test-Path -LiteralPath $r -PathType Container)) {
            $rk = $r.TrimEnd('\').ToLowerInvariant()
            if (-not $visited.ContainsKey($rk)) {
                $visited[$rk] = $true
                $queue.Enqueue(@{ Path = $r.TrimEnd('\'); Depth = 0 })
            }
        }
    }

    while ($queue.Count -gt 0) {
        $item = $queue.Dequeue()
        $cur = $item.Path
        $depth = $item.Depth

        if (Test-Path -LiteralPath (Join-Path $cur 'export.bat') -PathType Leaf) {
            & $addIfIdf $cur
            continue
        }
        if ($depth -ge 4) { continue }

        Get-ChildItem -LiteralPath $cur -Directory -ErrorAction SilentlyContinue | ForEach-Object {
            $nm = $_.Name.ToLowerInvariant()
            if ($skipNames -contains $nm) { return }
            $ck = $_.FullName.TrimEnd('\').ToLowerInvariant()
            if (-not $visited.ContainsKey($ck)) {
                $visited[$ck] = $true
                $queue.Enqueue(@{ Path = $_.FullName.TrimEnd('\'); Depth = $depth + 1 })
            }
        }
    }

    return ($found | Sort-Object {
        $ver = Read-IdfVersion -Dir $_
        $v = $null
        if ([version]::TryParse(($ver -replace '^v', '' -replace '[^0-9.]', ''), [ref]$v)) { $v } else { [version]'0.0.0' }
    } -Descending)
}

function Check-And-InstallCommand {
    param(
        [string]$Label,
        [string]$CommandName,
        [string[]]$VersionArgs,
        [string]$WingetId,
        [string[]]$PreferredPaths = @(),
        [string[]]$FallbackPaths = @(),
        [scriptblock]$PostVerify = $null,
        [string[]]$ExtraWingetArgs = @()
    )

    Write-Host ""
    Write-Host ">> Memeriksa: $Label" -ForegroundColor White

    $foundPath = $null
    foreach ($pp in $PreferredPaths) {
        if ($pp -and (Test-Path -LiteralPath $pp -PathType Leaf)) {
            $foundPath = $pp
            break
        }
    }

    if (-not $foundPath) {
        $cmd = Get-Command $CommandName -ErrorAction SilentlyContinue | Select-Object -First 1
        $foundPath = if ($cmd) { $cmd.Source } else { $null }
    }

    if (-not $foundPath) {
        foreach ($fp in $FallbackPaths) {
            if (Test-Path -LiteralPath $fp -PathType Leaf) {
                $foundPath = $fp
                break
            }
        }
    }

    if ($foundPath) {
        $ver = ''
        try {
            $ver = (& $foundPath @VersionArgs 2>&1 | Select-Object -First 1) -as [string]
        } catch {
            $ver = ''
        }
        $confirmed = Confirm-DetectedLocation -Label $Label -DetectedPath $foundPath -VersionInfo $ver -CheckType 'File'
        if ($confirmed) {
            if ($PostVerify) { & $PostVerify $confirmed }
            Add-Summary -Name $Label -Status 'OK (Terkonfirmasi)' -Location $confirmed
        } else {
            Add-Summary -Name $Label -Status 'SKIP (Path ditolak)' -Location '-'
        }
        return
    }

    Write-Warn "'$Label' ($CommandName) tidak ditemukan."
    if (-not (Ask-InstallOrSkip -Label $Label)) {
        Add-Summary -Name $Label -Status 'SKIP' -Location '-'
        return
    }

    $installed = Install-WithWinget -PackageId $WingetId -ExtraArgs $ExtraWingetArgs
    if (-not $installed) {
        Write-Err "Gagal menginstal $Label."
        Add-Summary -Name $Label -Status 'GAGAL' -Location '-'
        return
    }

    # Verifikasi hasil instalasi
    $cmdAfter = Get-Command $CommandName -ErrorAction SilentlyContinue | Select-Object -First 1
    $afterPath = if ($cmdAfter) { $cmdAfter.Source } else { $null }
    if (-not $afterPath) {
        foreach ($fp in $FallbackPaths) {
            if (Test-Path -LiteralPath $fp -PathType Leaf) {
                $afterPath = $fp
                break
            }
        }
    }

    if ($afterPath) {
        $verAfter = ''
        try {
            $verAfter = (& $afterPath @VersionArgs 2>&1 | Select-Object -First 1) -as [string]
        } catch {
            $verAfter = ''
        }
        Write-Ok "Verifikasi berhasil: $Label -> $afterPath ($verAfter)"
        if ($PostVerify) { & $PostVerify $afterPath }
        Add-Summary -Name $Label -Status 'TERINSTAL & OK' -Location $afterPath
    } else {
        Write-Err "Verifikasi gagal: '$CommandName' belum terdeteksi setelah instalasi. Coba buka terminal baru."
        Add-Summary -Name $Label -Status 'GAGAL VERIFIKASI' -Location '-'
    }
}

function Read-IdfVersion {
    param([string]$Dir)
    $vf = Join-Path $Dir 'tools\cmake\version.cmake'
    if (Test-Path -LiteralPath $vf -PathType Leaf) {
        $content = Get-Content -LiteralPath $vf -Raw -ErrorAction SilentlyContinue
        $maj = [regex]::Match($content, 'IDF_VERSION_MAJOR\s+(\d+)').Groups[1].Value
        $min = [regex]::Match($content, 'IDF_VERSION_MINOR\s+(\d+)').Groups[1].Value
        $pat = [regex]::Match($content, 'IDF_VERSION_PATCH\s+(\d+)').Groups[1].Value
        if ($maj -and $min) {
            return "v$maj.$min.$(if ($pat) { $pat } else { '0' })"
        }
    }
    return 'tidak diketahui'
}

function Check-VsBuildTools {
    Write-Host ""
    Write-Host ">> Memeriksa: Visual Studio C++ Build Tools (untuk native better-sqlite3)" -ForegroundColor White

    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    $foundPath = $null
    $ver = ''

    if (Test-Path -LiteralPath $vswhere -PathType Leaf) {
        try {
            $foundPath = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null | Select-Object -First 1)
            $ver = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationVersion 2>$null | Select-Object -First 1)
        } catch {
            $foundPath = $null
        }
    }

    if ($foundPath) {
        $confirmed = Confirm-DetectedLocation -Label 'VS C++ Build Tools' -DetectedPath $foundPath -VersionInfo $ver -CheckType 'Dir'
        if ($confirmed) {
            Add-Summary -Name 'VS C++ Build Tools' -Status 'OK (Terkonfirmasi)' -Location $confirmed
        } else {
            Add-Summary -Name 'VS C++ Build Tools' -Status 'SKIP (Path ditolak)' -Location '-'
        }
        return
    }

    Write-Warn "Visual Studio C++ Build Tools tidak ditemukan (opsional jika better-sqlite3 prebuilt tersedia, wajib jika compile dari source)."
    if (-not (Ask-InstallOrSkip -Label 'VS C++ Build Tools 2022')) {
        Add-Summary -Name 'VS C++ Build Tools' -Status 'SKIP' -Location '-'
        return
    }

    $ok = Install-WithWinget -PackageId 'Microsoft.VisualStudio.2022.BuildTools' -ExtraArgs @('--override', '--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended')
    if (-not $ok) {
        Write-Err "Gagal menginstal Visual Studio C++ Build Tools."
        Add-Summary -Name 'VS C++ Build Tools' -Status 'GAGAL' -Location '-'
        return
    }

    if (Test-Path -LiteralPath $vswhere -PathType Leaf) {
        $after = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null | Select-Object -First 1)
        if ($after) {
            Write-Ok "Verifikasi berhasil: VS C++ Build Tools -> $after"
            Add-Summary -Name 'VS C++ Build Tools' -Status 'TERINSTAL & OK' -Location $after
            return
        }
    }
    Write-Err "Verifikasi gagal: komponen VC.Tools belum terdeteksi."
    Add-Summary -Name 'VS C++ Build Tools' -Status 'GAGAL VERIFIKASI' -Location '-'
}

function Verify-EspIdfPath {
    param([string]$IdfDir)
    $ver = Read-IdfVersion -Dir $IdfDir
    Write-Info "Memverifikasi idf.py & cross-compiler di '$IdfDir' ($ver) via export.bat..."
    $exportBat = Join-Path $IdfDir 'export.bat'
    $checkCmd = "call `"$exportBat`" >nul 2>&1 && (where idf.py 2>nul & where xtensa-esp32-elf-gcc 2>nul & where xtensa-esp32s3-elf-gcc 2>nul & where riscv32-esp-elf-gcc 2>nul)"
    $tcOut = & cmd.exe /d /s /c $checkCmd 2>$null
    if ($tcOut) {
        foreach ($line in $tcOut) {
            if ($line.Trim()) { Write-Ok "  Toolchain: $line" }
        }
        Add-Summary -Name 'ESP-IDF SDK' -Status 'OK (Terkonfirmasi)' -Location "$IdfDir ($ver)"
        return
    }

    Write-Warn "ESP-IDF ditemukan ($ver), tetapi toolchains belum terinstal."
    if (Ask-InstallOrSkip -Label "ESP-IDF Tools ($IdfDir\install.bat all)") {
        $installBat = Join-Path $IdfDir 'install.bat'
        & cmd.exe /d /s /c "call `"$installBat`" all"
        if ($LASTEXITCODE -eq 0) {
            $verOut = & cmd.exe /d /s /c "call `"$exportBat`" >nul 2>&1 && idf.py --version" 2>&1
            if ($verOut -match 'ESP-IDF') {
                Write-Ok "Verifikasi ESP-IDF berhasil: $verOut"
                Add-Summary -Name 'ESP-IDF SDK' -Status 'TERINSTAL & OK' -Location "$IdfDir ($ver)"
            } else {
                Add-Summary -Name 'ESP-IDF SDK' -Status 'GAGAL VERIFIKASI' -Location $IdfDir
            }
        } else {
            Add-Summary -Name 'ESP-IDF SDK' -Status 'GAGAL' -Location $IdfDir
        }
    } else {
        Add-Summary -Name 'ESP-IDF SDK' -Status 'OK (Tools di-skip)' -Location "$IdfDir ($ver)"
    }
}

function Prompt-EspIdfAction {
    if ($CheckOnly) {
        Write-Host "  (-CheckOnly aktif: instalasi dilewati)" -ForegroundColor Gray
        return 'skip'
    }
    while ($true) {
        $ans = Read-Host "  'ESP-IDF SDK' belum terdeteksi. Pilih aksi: [I]nstal baru / [P]ath custom / [S]kip"
        switch ($ans.Trim().ToLowerInvariant()) {
            { $_ -in @('i', 'instal', 'install') } { return 'install' }
            { $_ -in @('p', 'path', 'custom', 'lokasi') } { return 'path' }
            { $_ -in @('s', 'skip', 'n', 'no', 'tidak') } { return 'skip' }
            default { Write-Host "  Masukkan I (instal), P (input path yang sudah ada), atau S (skip)." -ForegroundColor Gray }
        }
    }
}

function Check-EspIdf {
    Write-Host ""
    Write-Host ">> Memeriksa: ESP-IDF SDK & Embedded Toolchains" -ForegroundColor White

    $matches = @(Find-EspIdfInstallations)

    if ($matches.Count -eq 1) {
        $detected = $matches[0]
        $ver = Read-IdfVersion -Dir $detected
        $confirmed = Confirm-DetectedLocation -Label 'ESP-IDF SDK' -DetectedPath $detected -VersionInfo $ver -CheckType 'Idf'
        if (-not $confirmed) {
            Add-Summary -Name 'ESP-IDF SDK' -Status 'SKIP (Path ditolak)' -Location '-'
            return
        }
        Verify-EspIdfPath -IdfDir $confirmed
        return
    }

    if ($matches.Count -gt 1) {
        Write-Host "  Ditemukan $($matches.Count) instalasi ESP-IDF:" -ForegroundColor Green
        for ($i = 0; $i -lt $matches.Count; $i++) {
            $v = Read-IdfVersion -Dir $matches[$i]
            Write-Host "    [$($i + 1)] $($matches[$i]) ($v)"
        }
        if ($CheckOnly) {
            Verify-EspIdfPath -IdfDir $matches[0]
            return
        }
        while ($true) {
            $pick = Read-Host "  Pilih nomor [1-$($matches.Count)], [P]ath custom, atau [S]kip (default 1)"
            if ([string]::IsNullOrWhiteSpace($pick)) { $pick = '1' }
            $pl = $pick.Trim().ToLowerInvariant()
            if ($pl -in @('s', 'skip')) {
                Add-Summary -Name 'ESP-IDF SDK' -Status 'SKIP' -Location '-'
                return
            }
            if ($pl -in @('p', 'path', 'custom')) {
                break
            }
            $idx = 0
            if ([int]::TryParse($pl, [ref]$idx) -and $idx -ge 1 -and $idx -le $matches.Count) {
                Verify-EspIdfPath -IdfDir $matches[$idx - 1]
                return
            }
            Write-Warn "Pilihan tidak valid."
        }
        while ($true) {
            $custom = Read-Host "  Masukkan lokasi folder ESP-IDF yang berisi export.bat (atau Enter untuk skip)"
            if ([string]::IsNullOrWhiteSpace($custom)) {
                Add-Summary -Name 'ESP-IDF SDK' -Status 'SKIP' -Location '-'
                return
            }
            $custom = $custom.Trim().Trim('"')
            if (Test-Path -LiteralPath (Join-Path $custom 'export.bat') -PathType Leaf) {
                Write-Ok "Lokasi ESP-IDF custom valid: $custom"
                Verify-EspIdfPath -IdfDir $custom
                return
            }
            Write-Warn "File 'export.bat' tidak ditemukan di '$custom'."
        }
    }

    Write-Warn "ESP-IDF SDK tidak ditemukan di IDF_PATH, C:\Espressif, C:\esp, maupun %USERPROFILE%\esp."
    Write-Host "  Catatan: Aplikasi web & code generator berjalan tanpa ESP-IDF, tapi build/flash lokal memerlukannya." -ForegroundColor Gray

    $action = Prompt-EspIdfAction
    if ($action -eq 'skip') {
        Add-Summary -Name 'ESP-IDF SDK' -Status 'SKIP' -Location '-'
        return
    }
    if ($action -eq 'path') {
        while ($true) {
            $custom = Read-Host "  Masukkan lokasi folder ESP-IDF yang berisi export.bat (atau Enter untuk skip)"
            if ([string]::IsNullOrWhiteSpace($custom)) {
                Add-Summary -Name 'ESP-IDF SDK' -Status 'SKIP' -Location '-'
                return
            }
            $custom = $custom.Trim().Trim('"')
            if (Test-Path -LiteralPath (Join-Path $custom 'export.bat') -PathType Leaf) {
                Write-Ok "Lokasi ESP-IDF custom valid: $custom"
                Verify-EspIdfPath -IdfDir $custom
                return
            }
            Write-Warn "File 'export.bat' tidak ditemukan di '$custom'. Pastikan path mengarah ke root folder esp-idf."
        }
    }

    if (-not (Get-Command git -ErrorAction SilentlyContinue) -or -not (Get-Command python -ErrorAction SilentlyContinue)) {
        Write-Err "Git dan Python wajib tersedia sebelum menginstal ESP-IDF."
        Add-Summary -Name 'ESP-IDF SDK' -Status 'GAGAL (Git/Python belum ada)' -Location '-'
        return
    }

    $defaultDir = 'C:\esp\esp-idf'
    $defaultVer = 'v5.3.2'
    $targetDir = Read-Host "  Lokasi instalasi ESP-IDF [$defaultDir]"
    if ([string]::IsNullOrWhiteSpace($targetDir)) { $targetDir = $defaultDir }
    $targetVer = Read-Host "  Branch/tag ESP-IDF [$defaultVer]"
    if ([string]::IsNullOrWhiteSpace($targetVer)) { $targetVer = $defaultVer }

    $parent = Split-Path -Parent $targetDir
    if (-not (Test-Path -LiteralPath $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }

    Write-Info "Mengkloning espressif/esp-idf ($targetVer) ke $targetDir ..."
    & git clone -b $targetVer --recursive https://github.com/espressif/esp-idf.git $targetDir
    if ($LASTEXITCODE -ne 0) {
        Write-Err "Gagal clone ESP-IDF."
        Add-Summary -Name 'ESP-IDF SDK' -Status 'GAGAL' -Location '-'
        return
    }

    $installBat = Join-Path $targetDir 'install.bat'
    Write-Info "Menjalankan $installBat all (mungkin memakan waktu beberapa menit)..."
    & cmd.exe /d /s /c "call `"$installBat`" all"
    if ($LASTEXITCODE -ne 0) {
        Write-Err "Gagal menjalankan install.bat ESP-IDF."
        Add-Summary -Name 'ESP-IDF SDK' -Status 'GAGAL' -Location $targetDir
        return
    }

    # Verifikasi hasil instalasi
    $exportBat = Join-Path $targetDir 'export.bat'
    $verOut = & cmd.exe /d /s /c "call `"$exportBat`" >nul 2>&1 && idf.py --version" 2>&1
    if ($verOut -match 'ESP-IDF') {
        Write-Ok "Verifikasi ESP-IDF berhasil: $verOut"
        Write-Info "Untuk mengaktifkan di sesi baru, jalankan:"
        Write-Host "    setx IDF_PATH `"$targetDir`""
        Add-Summary -Name 'ESP-IDF SDK' -Status 'TERINSTAL & OK' -Location $targetDir
    } else {
        Write-Err "Verifikasi ESP-IDF gagal: $verOut"
        Add-Summary -Name 'ESP-IDF SDK' -Status 'GAGAL VERIFIKASI' -Location $targetDir
    }
}

function Check-NpmDependencies {
    Write-Host ""
    Write-Host ">> Memeriksa: Dependensi Node.js Project (node_modules & better-sqlite3)" -ForegroundColor White

    $pkgJson = Join-Path $ProjectRoot 'package.json'
    if (-not (Test-Path -LiteralPath $pkgJson -PathType Leaf)) {
        Write-Err "package.json tidak ditemukan di $ProjectRoot"
        Add-Summary -Name 'Project node_modules' -Status 'GAGAL' -Location $ProjectRoot
        return
    }

    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        Write-Warn "npm tidak ditemukan; lewati instalasi dependensi project."
        Add-Summary -Name 'Project node_modules' -Status 'SKIP (npm belum ada)' -Location '-'
        return
    }

    $nodeModules = Join-Path $ProjectRoot 'node_modules'
    $sqliteMod = Join-Path $nodeModules 'better-sqlite3'
    if ((Test-Path -LiteralPath $nodeModules -PathType Container) -and (Test-Path -LiteralPath $sqliteMod -PathType Container)) {
        $confirmed = Confirm-DetectedLocation -Label 'node_modules' -DetectedPath $nodeModules -VersionInfo "Project root: $ProjectRoot" -CheckType 'Dir'
        if (-not $confirmed) {
            Add-Summary -Name 'Project node_modules' -Status 'SKIP (Path ditolak)' -Location '-'
            return
        }
        Write-Info "Memverifikasi native addon better-sqlite3..."
        Push-Location $ProjectRoot
        & node --input-type=module -e "import Database from 'better-sqlite3'; const db = new Database(':memory:'); db.close();" 2>$null
        $sqliteOk = ($LASTEXITCODE -eq 0)
        Pop-Location
        if ($sqliteOk) {
            Write-Ok "better-sqlite3 berjalan normal."
            Add-Summary -Name 'Project node_modules' -Status 'OK (Terkonfirmasi)' -Location $nodeModules
            return
        }
        Write-Warn "better-sqlite3 gagal dimuat (perlu rebuild / VS C++ Build Tools)."
    }

    if (-not (Ask-InstallOrSkip -Label 'Project node_modules (npm install)')) {
        Add-Summary -Name 'Project node_modules' -Status 'SKIP' -Location '-'
        return
    }

    Write-Info "Menjalankan 'npm install' di $ProjectRoot ..."
    Push-Location $ProjectRoot
    & npm install
    $installOk = ($LASTEXITCODE -eq 0)
    if ($installOk) {
        Write-Info "Memverifikasi better-sqlite3..."
        & node --input-type=module -e "import Database from 'better-sqlite3'; const db = new Database(':memory:'); db.close();" 2>$null
        $sqliteOk = ($LASTEXITCODE -eq 0)
        Pop-Location
        if ($sqliteOk) {
            Write-Ok "Verifikasi berhasil: node_modules & better-sqlite3 siap digunakan."
            Add-Summary -Name 'Project node_modules' -Status 'TERINSTAL & OK' -Location $nodeModules
        } else {
            Write-Err "better-sqlite3 gagal dimuat setelah npm install. Pastikan VS C++ Build Tools tersedia lalu jalankan 'npm rebuild better-sqlite3'."
            Add-Summary -Name 'Project node_modules' -Status 'GAGAL VERIFIKASI' -Location $nodeModules
        }
    } else {
        Pop-Location
        Write-Err "Gagal menjalankan npm install."
        Add-Summary -Name 'Project node_modules' -Status 'GAGAL' -Location $ProjectRoot
    }
}

function Check-EnvAndWorkspace {
    Write-Host ""
    Write-Host ">> Memeriksa: File .env & Folder Workspace" -ForegroundColor White

    $envFile = Join-Path $ProjectRoot '.env'
    $envExample = Join-Path $ProjectRoot '.env.example'
    if (Test-Path -LiteralPath $envFile -PathType Leaf) {
        $confirmed = Confirm-DetectedLocation -Label 'File .env' -DetectedPath $envFile -VersionInfo 'Sudah ada' -CheckType 'File'
        if ($confirmed) {
            Add-Summary -Name 'File .env' -Status 'OK (Terkonfirmasi)' -Location $confirmed
        } else {
            Add-Summary -Name 'File .env' -Status 'SKIP' -Location '-'
        }
    } elseif (Test-Path -LiteralPath $envExample -PathType Leaf) {
        Write-Warn "File .env belum ditemukan."
        if ((-not $CheckOnly) -and (Ask-YesNo -Prompt "  Buat .env dari .env.example?" -Default 'Y')) {
            Copy-Item -LiteralPath $envExample -Destination $envFile
            Write-Ok "File .env dibuat di $envFile"
            Add-Summary -Name 'File .env' -Status 'DIBUAT' -Location $envFile
        } else {
            Add-Summary -Name 'File .env' -Status 'SKIP' -Location '-'
        }
    }

    $wsDir = if ($env:ESP32_WORKSPACE_ROOT) { $env:ESP32_WORKSPACE_ROOT } else { Join-Path $env:USERPROFILE 'esp32-workspaces' }
    if (Test-Path -LiteralPath $wsDir -PathType Container) {
        $confirmed = Confirm-DetectedLocation -Label 'Workspace ESP32' -DetectedPath $wsDir -VersionInfo 'Direktori output project' -CheckType 'Dir'
        if ($confirmed) {
            Add-Summary -Name 'Workspace ESP32' -Status 'OK (Terkonfirmasi)' -Location $confirmed
        } else {
            Add-Summary -Name 'Workspace ESP32' -Status 'SKIP' -Location '-'
        }
    } else {
        Write-Warn "Direktori workspace '$wsDir' belum ada."
        if (Ask-InstallOrSkip -Label "Buat folder workspace ($wsDir)") {
            New-Item -ItemType Directory -Path $wsDir -Force | Out-Null
            Write-Ok "Folder workspace dibuat: $wsDir"
            Add-Summary -Name 'Workspace ESP32' -Status 'DIBUAT & OK' -Location $wsDir
        } else {
            Add-Summary -Name 'Workspace ESP32' -Status 'SKIP' -Location '-'
        }
    }
}

# =============================================================================
# MAIN
# =============================================================================
Write-Header "ESP32 Code Symphony - Setup & Dependency Checker (Windows)"
Write-Host "Project Root : $ProjectRoot"
Write-Host "winget       : $(if (Has-Winget) { 'Tersedia' } else { 'Tidak tersedia' })"
Write-Host "Mode         : $(if ($CheckOnly) { 'CHECK ONLY' } else { 'INTERAKTIF' })"

# 1. Tool dasar & compiler (utamakan toolchain Espressif di %USERPROFILE%\.espressif & C:\Espressif)
$espPyPaths = @(Find-EspressifToolPaths -ToolName 'python')
$espCmakePaths = @(Find-EspressifToolPaths -ToolName 'cmake')
$espNinjaPaths = @(Find-EspressifToolPaths -ToolName 'ninja')

Check-And-InstallCommand -Label 'Git' -CommandName 'git' -VersionArgs @('--version') -WingetId 'Git.Git' -FallbackPaths @('C:\Program Files\Git\cmd\git.exe')
Check-And-InstallCommand -Label 'Python 3' -CommandName 'python' -VersionArgs @('--version') -WingetId 'Python.Python.3.12' -PreferredPaths $espPyPaths
Check-VsBuildTools

# 2. Runtime Node.js & npm
$nodeVerify = {
    param([string]$nodeBin)
    $maj = (& $nodeBin -p "process.versions.node.split('.')[0]" 2>$null) -as [int]
    if ($maj -lt 20) {
        Write-Warn "Node.js versi $maj terdeteksi. Disarankan minimal Node.js v20 LTS."
    } else {
        Write-Ok "Versi Node.js memenuhi syarat (v$maj)."
    }
}
Check-And-InstallCommand -Label 'Node.js (>= 20 LTS)' -CommandName 'node' -VersionArgs @('--version') -WingetId 'OpenJS.NodeJS.LTS' -FallbackPaths @('C:\Program Files\nodejs\node.exe') -PostVerify $nodeVerify
Check-And-InstallCommand -Label 'npm' -CommandName 'npm' -VersionArgs @('--version') -WingetId 'OpenJS.NodeJS.LTS' -FallbackPaths @('C:\Program Files\nodejs\npm.cmd')

# 3. Toolchain Build Embedded (ESP-IDF Prerequisites)
Check-And-InstallCommand -Label 'CMake' -CommandName 'cmake' -VersionArgs @('--version') -WingetId 'Kitware.CMake' -PreferredPaths $espCmakePaths -FallbackPaths @('C:\Program Files\CMake\bin\cmake.exe')
Check-And-InstallCommand -Label 'Ninja Build' -CommandName 'ninja' -VersionArgs @('--version') -WingetId 'Ninja-build.Ninja' -PreferredPaths $espNinjaPaths

# 4. ESP-IDF SDK & Xtensa/RISC-V Toolchains
Check-EspIdf

# 5. Project Dependencies (npm install & better-sqlite3)
Check-NpmDependencies

# 6. Environment & Workspace Folder
Check-EnvAndWorkspace

# Ringkasan akhir
Write-Header "RINGKASAN HASIL PENGECEKAN & INSTALASI"
$Summary | Format-Table -AutoSize

Write-Host "Langkah berikutnya untuk menjalankan aplikasi:" -ForegroundColor White
Write-Host "  cd `"$ProjectRoot`""
Write-Host "  npm run dev      # mode development (http://localhost:3000)"
Write-Host "  npm run build    # build production"
Write-Host "  npm start        # jalankan server production"
Write-Host ""
