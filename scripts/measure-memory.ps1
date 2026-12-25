# Sample already-open desktop windows. The WebView2 child processes belong
# to the desktop process tree. Shared working-set pages are excluded.
param(
    [ValidateRange(1, 60)][int]$Samples = 3,
    [ValidateRange(1, 60)][int]$IntervalSeconds = 2
)
$ErrorActionPreference = 'Stop'
$release = (Resolve-Path (Join-Path $PSScriptRoot '..\release')).Path
$apps = @(Get-Process | Where-Object {
    $_.Path -and [IO.Path]::GetDirectoryName($_.Path) -eq $release -and $_.MainWindowHandle
})
if (!$apps.Count) { throw 'First open the desktop apps from release/.' }

for ($i = 1; $i -le $Samples; $i++) {
    if ($i -gt 1) { Start-Sleep -Seconds $IntervalSeconds }
    $children = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId |
        Group-Object -Property ParentProcessId -AsHashTable -AsString
    $memory = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property IDProcess,WorkingSetPrivate,PrivateBytes
    foreach ($app in $apps) {
        $ids = [Collections.Generic.HashSet[int]]::new()
        $pending = [Collections.Generic.Queue[int]]::new()
        $pending.Enqueue($app.Id)
        while ($pending.Count) {
            $current = $pending.Dequeue()
            if (!$ids.Add($current)) { continue }
            foreach ($child in $children[[string]$current]) {
                $pending.Enqueue($child.ProcessId)
            }
        }
        $tree = @($memory | Where-Object { $ids.Contains($_.IDProcess) })
        if ($tree.Count -ne $ids.Count) { Write-Warning 'Process tree changed during sampling.' }
        [pscustomobject]@{
            Sample = $i
            Application = $app.ProcessName
            Processes = $tree.Count
            PrivateWorkingSetMiB = [math]::Round(($tree | Measure-Object WorkingSetPrivate -Sum).Sum / 1MB, 2)
            PrivateCommitMiB = [math]::Round(($tree | Measure-Object PrivateBytes -Sum).Sum / 1MB, 2)
        }
    }
}
