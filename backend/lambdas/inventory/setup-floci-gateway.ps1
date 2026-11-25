
$ErrorActionPreference = "Stop"
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_DEFAULT_REGION = "us-east-1"
$env:AWS_EC2_METADATA_DISABLED = "true"
$env:AWS_PAGER = ""

$endpoint = "http://localhost:4566"
$apiName = "team15-inventory-api"
$functionName = "team15-inventory-local"
$region = "us-east-1"
$account = "000000000000"

function Run-Aws {
    $result = & aws --endpoint-url $endpoint @args
    if ($LASTEXITCODE -ne 0) {
        throw "AWS CLI command failed."
    }
    return $result
}

# Check whether the API already exists
$existing = Run-Aws apigateway get-rest-apis `
    --query "items[?name=='$apiName'].id | [0]" `
    --output text

if ($existing -and $existing -ne "None") {
    throw "API already exists with ID $existing. Avoiding duplicate setup."
}

Write-Host "Creating Inventory API Gateway..."

$apiId = Run-Aws apigateway create-rest-api `
    --name $apiName `
    --query id `
    --output text

Write-Host "API ID: $apiId"

# Find the root resource
$rootId = Run-Aws apigateway get-resources `
    --rest-api-id $apiId `
    --query "items[?path=='/'].id | [0]" `
    --output text

# Create a proxy resource for existing Express routes
$resourceId = Run-Aws apigateway create-resource `
    --rest-api-id $apiId `
    --parent-id $rootId `
    --path-part '{proxy+}' `
    --query id `
    --output text

# Configure GET requests
Run-Aws apigateway put-method `
    --rest-api-id $apiId `
    --resource-id $resourceId `
    --http-method GET `
    --authorization-type NONE `
    --no-cli-pager | Out-Null

# Connect API Gateway to the existing Lambda
$lambdaArn = "arn:aws:lambda:${region}:${account}:function:${functionName}"
$integrationUri = "arn:aws:apigateway:${region}:lambda:path/2015-03-31/functions/${lambdaArn}/invocations"

Run-Aws apigateway put-integration `
    --rest-api-id $apiId `
    --resource-id $resourceId `
    --http-method GET `
    --type AWS_PROXY `
    --integration-http-method POST `
    --uri $integrationUri `
    --no-cli-pager | Out-Null

# Grant API Gateway permission to invoke the Lambda
Run-Aws lambda add-permission `
    --function-name $functionName `
    --statement-id "team15-gateway-$apiId" `
    --action lambda:InvokeFunction `
    --principal apigateway.amazonaws.com `
    --source-arn "arn:aws:execute-api:${region}:${account}:${apiId}/*/GET/*" `
    --no-cli-pager | Out-Null

# Deploy to the development stage
Run-Aws apigateway create-deployment `
    --rest-api-id $apiId `
    --stage-name dev `
    --no-cli-pager | Out-Null

Write-Host ""
Write-Host "API Gateway deployment completed!" -ForegroundColor Green
Write-Host "API ID: $apiId"
Write-Host "Base URL: $endpoint/restapis/$apiId/dev/_user_request_"
