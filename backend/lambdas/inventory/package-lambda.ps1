
$ErrorActionPreference = "Stop"

# Work from this script's directory
Set-Location $PSScriptRoot

$stage = Join-Path $env:TEMP "team15-inventory-lambda-package"
$zip = Join-Path $PSScriptRoot "team15-inventory-lambda.zip"

# Remove old temporary packaging files
if (Test-Path $stage) {
    Remove-Item $stage -Recurse -Force
}

New-Item -ItemType Directory -Path $stage | Out-Null

# Copy application entry points and package files
Copy-Item @(
    "handler.js",
    "lambda-entry.js",
    "app.js",
    "package.json",
    "package-lock.json"
) -Destination $stage

# Copy application modules
foreach ($folder in @(
    "config",
    "controllers",
    "handler",
    "models",
    "repositories",
    "routes",
    "services"
)) {
    if (Test-Path $folder) {
        Copy-Item $folder -Destination $stage -Recurse
    }
}

# Install production dependencies
Push-Location $stage
try {
    npm ci --omit=dev

    if ($LASTEXITCODE -ne 0) {
        throw "npm ci failed."
    }
}
finally {
    Pop-Location
}

# Create the Lambda ZIP
if (Test-Path $zip) {
    Remove-Item $zip -Force
}


# Create a Linux-compatible Lambda ZIP
# ZIP entries must use forward slashes.

Push-Location $stage

try {
    tar -a -cf $zip .
    
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to create Lambda ZIP."
    }
}
finally {
    Pop-Location
}


# Verify the ZIP exists
if (-not (Test-Path $zip)) {
    throw "Lambda ZIP was not created."
}

Write-Host "Lambda ZIP created successfully!" -ForegroundColor Green
Get-Item $zip | Select-Object Name, Length
