# Runs Microsoft's template test toolkit (github.com/Azure/arm-ttk) on the generated files.
param([Parameter(Mandatory)] [string] $Toolkit)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $Toolkit 'arm-ttk/arm-ttk.psd1')
$generated = Join-Path $PSScriptRoot '../../infra/generated'
$failed = 0
foreach ($case in @(
        @{ Template = 'azuredeploy.json'; Form = 'createUiDefinition.json' }
        @{ Template = 'azuredeploy.update.json'; Form = $null })) {
    # The toolkit expects the names of a marketplace package.
    $folder = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) "ttk-$([guid]::NewGuid())")
    try {
        Copy-Item (Join-Path $generated $case.Template) (Join-Path $folder 'mainTemplate.json')
        if ($case.Form) { Copy-Item (Join-Path $generated $case.Form) (Join-Path $folder 'createUiDefinition.json') }
        $ErrorActionPreference = 'Continue'
        $results = @(Test-AzTemplate -TemplatePath $folder.FullName)
        $ErrorActionPreference = 'Stop'
        if ($results.Count -lt 10) { throw "The toolkit ran only $($results.Count) tests." }
        foreach ($result in $results | Where-Object { -not $_.Passed }) {
            $failed++
            Write-Output "FAIL $($case.Template): $($result.Name): $(@($result.Errors | ForEach-Object { $_.Exception.Message }) -join '; ')"
        }
        Write-Output "$($case.Template): $($results.Count) tests, $(@($results | Where-Object { -not $_.Passed }).Count) failed"
    }
    finally { Remove-Item $folder -Recurse -Force }
}
if ($failed) { exit 1 }
