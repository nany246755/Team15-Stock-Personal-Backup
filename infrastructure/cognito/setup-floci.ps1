# Creates the Team 15 user pool, the web app client and the three role groups in Floci.
# Safe to run again: anything that already exists is reused.
# Usage (from the project folder):  powershell -ExecutionPolicy Bypass -File infrastructure\cognito\setup-floci.ps1
param(
  [string]$Endpoint = 'http://localhost:4566',
  [string]$Region = 'us-east-1',
  [string]$PoolName = 'team15-users',
  [string]$ClientName = 'team15-web'
)
$ErrorActionPreference = 'Stop'

# Floci accepts any keys. Real AWS keys on this computer are not used or changed.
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
if ($pool) {
  $poolId = $pool.Id
  Write-Host "User pool already exists: $poolId"
} else {
  $poolId = (Invoke-Cognito create-user-pool --pool-name $PoolName `
      --username-attributes email --auto-verified-attributes email `
      --admin-create-user-config 'AllowAdminCreateUserOnly=true' `
      --policies 'PasswordPolicy={MinimumLength=8,RequireUppercase=true,RequireLowercase=true,RequireNumbers=true,RequireSymbols=false}').UserPool.Id
  Write-Host "Created user pool: $poolId"
}

$client = (Invoke-Cognito list-user-pool-clients --user-pool-id $poolId --max-results 60).UserPoolClients | Where-Object { $_.ClientName -eq $ClientName } | Select-Object -First 1
if ($client) {
  $clientId = $client.ClientId
  Write-Host "App client already exists: $clientId"
} else {
  # No secret: a browser cannot keep one. Password sign-in is fine on Floci; real AWS should use SRP.
  $clientId = (Invoke-Cognito create-user-pool-client --user-pool-id $poolId --client-name $ClientName --no-generate-secret `
      --explicit-auth-flows ALLOW_USER_PASSWORD_AUTH ALLOW_REFRESH_TOKEN_AUTH `
      --prevent-user-existence-errors ENABLED `
      --access-token-validity 60 --id-token-validity 60 --refresh-token-validity 12 `
      --token-validity-units 'AccessToken=minutes,IdToken=minutes,RefreshToken=hours').UserPoolClient.ClientId
  Write-Host "Created app client: $clientId"
}

# Groups only choose menus in the page. The backend decides permissions from app_users.
$groups = (Invoke-Cognito list-groups --user-pool-id $poolId).Groups.GroupName
foreach ($group in 'OWNER', 'PRODUCT_MANAGER', 'CASHIER') {
  if ($groups -contains $group) { continue }
  Invoke-Cognito create-group --user-pool-id $poolId --group-name $group | Out-Null
  Write-Host "Created group: $group"
}

Write-Host ''
Write-Host 'Put these lines in frontend/.env.local:'
Write-Host "VITE_COGNITO_CLIENT_ID=$clientId"
Write-Host ''
Write-Host 'And these in backend/.env (every Lambda uses them to check sign-ins):'
Write-Host "COGNITO_USER_POOL_ID=$poolId"
Write-Host "COGNITO_CLIENT_ID=$clientId"
Write-Host "COGNITO_ENDPOINT=$Endpoint"