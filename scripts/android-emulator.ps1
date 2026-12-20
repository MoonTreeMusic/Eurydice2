<#
.SYNOPSIS
    Start, stop and inspect the Android emulator used to test the mobile app.

.DESCRIPTION
    The emulator on this machine has three traps, and this script handles all
    of them:

    1. The system image `android-36/google_apis_playstore/x86_64` (revision 7)
       is broken. The emulator attaches it as a legacy `system` partition, but
       the API 36 guest expects a `super` partition, so the guest kernel panics
       and reboot-loops before adb ever comes up. The images this script uses
       boot.

    2. A killed emulator leaves `*.lock` behind in the AVD directory. The next
       start then refuses with "Running multiple emulators with the same AVD is
       an experimental feature" and never boots.

    3. The emulator and adb must run in the same elevation context. An
       elevated emulator with a non-elevated adb shows up as "device offline"
       forever.

.EXAMPLE
    scripts\android-emulator.ps1 start
    scripts\android-emulator.ps1 status
    scripts\android-emulator.ps1 stop
#>

[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('start', 'stop', 'status', 'reset')]
    [string]$Command = 'status',

    # The AVD to use.
    [string]$Avd = 'eurydice',

    # The system image. This must be one that boots.
    [string]$Image = 'system-images/android-36.1/google_apis_playstore/x86_64/',

    # Seconds to wait for the device to come online.
    [int]$TimeoutSeconds = 300
)

$ErrorActionPreference = 'Stop'

$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$emulator = Join-Path $sdk 'emulator\emulator.exe'
$adb = Join-Path $sdk 'platform-tools\adb.exe'
$avdDir = Join-Path $env:USERPROFILE ".android\avd\$Avd.avd"
$config = Join-Path $avdDir 'config.ini'

function Get-EmulatorProcesses {
    Get-Process emulator, 'qemu-system-x86_64', 'qemu-system-x86_64-headless' -ErrorAction SilentlyContinue
}

function Clear-AvdLocks {
    if (-not (Test-Path $avdDir)) { return }
    Get-ChildItem $avdDir -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like '*.lock' } |
        ForEach-Object { Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
}

function Set-AvdImage {
    if (-not (Test-Path $config)) { throw "No AVD named '$Avd' at $config" }
    $lines = Get-Content $config
    $lines = $lines -replace '^image\.sysdir\.1=.*$', "image.sysdir.1=$Image"
    $lines | Set-Content $config -Encoding ASCII
}

switch ($Command) {
    'stop' {
        Get-EmulatorProcesses | ForEach-Object {
            Write-Host "stopping $($_.Name) (pid $($_.Id))"
            Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
        }
        Start-Sleep -Seconds 2
        Clear-AvdLocks
    }

    'reset' {
        Get-EmulatorProcesses | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
        Start-Sleep -Seconds 2
        Clear-AvdLocks
        if (Test-Path $avdDir) {
            Remove-Item (Join-Path $avdDir 'snapshots') -Recurse -Force -ErrorAction SilentlyContinue
        }
        Write-Host "reset $Avd"
    }

    'start' {
        if (-not (Test-Path $emulator)) { throw "The Android SDK is not at $sdk" }

        # Leave nothing of a previous run behind, locks included.
        Get-EmulatorProcesses | ForEach-Object {
            Write-Host "stopping the leftover $($_.Name) (pid $($_.Id))"
            Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
        }
        Start-Sleep -Seconds 2
        Clear-AvdLocks

        Set-AvdImage

        # -feature -Vulkan: the guest's Vulkan path is not reliable here.
        # -gpu host: use the real GPU rather than SwiftShader.
        # -no-boot-anim: a cold boot can otherwise hang on the animation.
        # -no-snapshot: a stale quickboot snapshot stops the guest booting.
        Write-Host "starting $Avd ($Image)"
        Start-Process -FilePath $emulator -ArgumentList @(
            '-avd', $Avd,
            '-gpu', 'host',
            '-feature', '-Vulkan',
            '-no-boot-anim',
            '-no-snapshot'
        ) | Out-Null

        Write-Host 'waiting for the device to come online...'
        $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
        while ((Get-Date) -lt $deadline) {
            Start-Sleep -Seconds 5
            $line = (& $adb devices | Select-String 'emulator-\d+') -join ''
            if ($line -match '\sdevice$') {
                Write-Host "ready: $line"
                Write-Host "the API server must be running for the app to reach it:"
                Write-Host "  cd api; npm run dev      # the emulator reaches the host at 10.0.2.2:3000"
                exit 0
            }
        }
        throw "The device did not come online within $TimeoutSeconds seconds. `n" +
              "The guest's own log is the only thing that explains a failure here:`n" +
              "  & `"$emulator`" -avd $Avd -show-kernel -verbose"
    }

    'status' {
        $processes = Get-EmulatorProcesses
        if ($processes) {
            $processes | ForEach-Object {
                Write-Host ("running  {0} (pid {1}, {2:n0}s cpu, {3:n0} MB)" -f `
                    $_.Name, $_.Id, $_.CPU, ($_.WorkingSet64 / 1MB))
            }
        } else {
            Write-Host 'not running'
        }
        & $adb devices
    }
}
