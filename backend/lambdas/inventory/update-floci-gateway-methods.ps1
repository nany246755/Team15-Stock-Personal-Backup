
$ErrorActionPreference = "Stop"

$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_DEFAULT_REGION = "us-east-1"
$env:AWS_EC2_METADATA_DISABLED = "true"
$env:AWS_PAGER = ""

$endpoint = "http://localhost:4566"
$apiId = "dfbb8af754"
$functionName = "team15-inventory-local"
$region = "us-east-1"
$account = "000000000000"

# Find the existing proxy resource.
$resources = aws --endpoint-url $endpoint apigateway get-resources --rest-api-id $apiId --output json | ConvertFrom-Json

if ($LASTEXITCODE -ne 0) {
    throw "Could not read API Gateway resources."
}

$proxy = $resources.items |
    Where-Object { $_.pathPart -eq "{proxy+}" } |
    Select-Object -First 1

if (-not $proxy) {
    throw "Proxy resource not found."
}

$resourceId = $proxy.id

$lambdaArn = "arn:aws:lambda:${region}:${account}:function:${functionName}"
$integrationUri = "arn:aws:apigateway:${region}:lambda:path/2015-03-31/functions/${lambdaArn}/invocations"

foreach ($method in @("POST", "PATCH")) {
    Write-Host "Configuring $method..." -ForegroundColor Cyan

    aws --endpoint-url $endpoint apigateway put-method --rest-api-id $apiId --resource-id $resourceId --http-method $method --authorization-type NONE --no-cli-pager | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw "Failed to configure $method."
    }

    aws --endpoint-url $endpoint apigateway put-integration --rest-api-id $apiId --resource-id $resourceId --http-method $method --type AWS_PROXY --integration-http-method POST --uri $integrationUri --no-cli-pager | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw "Failed to integrate $method."
    }
}

# Grant permission for POST/PATCH requests.
aws --endpoint-url $endpoint lambda add-permission --function-name $functionName --statement-id "team15-inventory-write-methods" --action lambda:InvokeFunction --principal apigateway.amazonaws.com --source-arn "arn:aws:execute-api:${region}:${account}:${apiId}/*/*/*" --no-cli-pager | Out-Null

if ($LASTEXITCODE -ne 0) {
    Write-Host "Permission may already exist." -ForegroundColor Yellow
}

# Deploy changes to the existing dev stage.
aws --endpoint-url $endpoint apigateway create-deployment --rest-api-id $apiId --stage-name dev --no-cli-pager | Out-Null

if ($LASTEXITCODE -ne 0) {
    throw "API Gateway deployment failed."
}

Write-Host ""
Write-Host "POST and PATCH methods configured successfully!" -ForegroundColor Green
