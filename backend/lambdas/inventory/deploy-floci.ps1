
$ErrorActionPreference = "Stop"

Set-Location $PSScriptRoot

$endpoint = "http://localhost:4566"
$zip = Join-Path $PSScriptRoot "team15-inventory-lambda.zip"
$dotenv = Join-Path $PSScriptRoot ".env"
$tempConfig = Join-Path $env:TEMP "team15-floci-lambda-env.json"

if (-not (Test-Path $zip)) {
    throw "Lambda ZIP not found. Run package-lambda.ps1 first."
}

if (-not (Test-Path $dotenv)) {
    throw ".env file not found."
}

# Read DATABASE_URL without printing the password
$databaseUrl = $null

foreach ($line in Get-Content $dotenv) {
    if ($line -match '^\s*DATABASE_URL\s*=(.*)$') {
        $databaseUrl = $Matches[1].Trim().Trim('"').Trim("'")
        break
    }
}

if (-not $databaseUrl) {
    throw "DATABASE_URL missing from .env"
}

if ($databaseUrl -notmatch '^postgres(ql)?://') {
    throw "DATABASE_URL does not have a valid PostgreSQL protocol."
}

# Make sure this terminal uses local test credentials
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_DEFAULT_REGION = "us-east-1"
$env:AWS_EC2_METADATA_DISABLED = "true"
$env:AWS_PAGER = ""

# Create temporary Lambda environment configuration
$config = @{
    Variables = @{
        DATABASE_URL = $databaseUrl
        NODE_ENV = "development"
    }
}

$json = $config | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText(
    $tempConfig,
    $json,
    [System.Text.UTF8Encoding]::new($false)
)

try {
    Write-Host "Deploying Inventory Lambda to local Floci..."

    aws --endpoint-url $endpoint lambda create-function `
        --function-name team15-inventory-local `
        --runtime nodejs24.x `
        --role arn:aws:iam::000000000000:role/lambda-role `
        --handler handler.handler `
        --zip-file "fileb://$zip" `
        --timeout 30 `
        --memory-size 256 `
        --environment "file://$tempConfig" `
        --query "{FunctionName:FunctionName,Runtime:Runtime,Handler:Handler,State:State}"

    if ($LASTEXITCODE -ne 0) {
        throw "Floci Lambda deployment failed."
    }

    Write-Host "Deployment request succeeded!" -ForegroundColor Green
}
finally {
    if (Test-Path $tempConfig) {
        Remove-Item $tempConfig -Force
    }
}
