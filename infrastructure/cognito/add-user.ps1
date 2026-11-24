# Adds one person to the Floci user pool, in one role group, with a temporary password.
# They choose their own password the first time they sign in.
# Usage:  powershell -ExecutionPolicy Bypass -File infrastructure\cognito\add-user.ps1 -Email cashier@team15.test -Role CASHIER
param(
  [Parameter(Mandatory = $true)][string]$Email,
  [Parameter(Mandatory = $true)][ValidateSet('OWNER', 'PRODUCT_MANAGER', 'CASHIER')][string]$Role,
  [string]$Name = '',
  [securestring]$TemporaryPassword,
  [string]$Endpoint = 'http://localhost:4566',
  [string]$Region = 'us-east-1',
  [string]$PoolName = 'team15-users'
)
$ErrorActionPreference = 'Stop'
$env:AWS_ACCESS_KEY_ID = 'test'
$env:AWS_SECRET_ACCESS_KEY = 'test'
$env:AWS_DEFAULT_REGION = $Region

# Windows PowerShell 5 stops on any text the AWS CLI writes to its error output and hides it,
# so errors are collected here and shown in full.
function Invoke-Cognito {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & aws --endpoint-url $Endpoint --output json cognito-idp @args 2>&1
  } finally {
    $ErrorActionPreference = $previous
  }
  $errors = ($output | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] } | ForEach-Object { $_.ToString() }) -join ' '
  $json = ($output | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] } | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) { throw "aws cognito-idp $($args[0]) failed: $errors" }
  if ($json) { return ($json | ConvertFrom-Json) }
}

$pool = (Invoke-Cognito list-user-pools --max-results 60).UserPools | Where-Object { $_.Name -eq $PoolName } | Select-Object -First 1
if (-not $pool) { throw "No user pool named $PoolName. Run setup-floci.ps1 first." }
if (-not $Name) { $Name = $Email.Split('@')[0] }

# The password is typed, not written in this file or the command history.
if (-not $TemporaryPassword) { $TemporaryPassword = Read-Host "Temporary password for $Email" -AsSecureString }
$plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($TemporaryPassword))

$user = (Invoke-Cognito admin-create-user --user-pool-id $pool.Id --username $Email --temporary-password $plain `
    --message-action SUPPRESS --user-attributes "Name=email,Value=$Email" 'Name=email_verified,Value=true' "Name=name,Value=$Name").User
$plain = $null
Invoke-Cognito admin-add-user-to-group --user-pool-id $pool.Id --username $Email --group-name $Role | Out-Null

$sub = ($user.Attributes | Where-Object { $_.Name -eq 'sub' }).Value
Write-Host "Added $Email as $Role."
Write-Host "Cognito ID (sub), needed for app_users.cognito_sub: $sub"
