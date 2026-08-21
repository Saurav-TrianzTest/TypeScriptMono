@echo off
setlocal enabledelayedexpansion

REM Deploy to AWS ECS Fargate Script for Windows
REM This script deploys a Docker image to AWS ECS Fargate

echo ==========================================
echo AWS ECS Fargate Deployment Script
echo ==========================================
echo.

REM Project configuration
set PROJECT_NAME=storefront-backend
set TASK_FAMILY=storefront-backend-task
set SERVICE_NAME=storefront-backend-service

REM Prompt for AWS configuration
echo === AWS Configuration ===
set /p AWS_REGION="Enter AWS Region (e.g., us-east-1): "
set /p CLUSTER_NAME="Enter ECS Cluster Name: "
echo.

REM Get AWS Account ID
echo Retrieving AWS Account ID...
for /f "delims=" %%a in ('aws sts get-caller-identity --query Account --output text') do set ACCOUNT_ID=%%a
echo AWS Account ID: !ACCOUNT_ID!
echo.

REM Check if cluster exists, create if not
echo Checking if ECS cluster exists...
aws ecs describe-clusters --clusters "!CLUSTER_NAME!" --region "!AWS_REGION!" >nul 2>&1
if !ERRORLEVEL! neq 0 (
    echo Creating ECS cluster: !CLUSTER_NAME!
    aws ecs create-cluster --cluster-name "!CLUSTER_NAME!" --region "!AWS_REGION!"
)
echo.

REM Prompt for network configuration
echo === Network Configuration ===
set /p VPC_ID="Enter VPC ID: "
set /p SUBNETS="Enter Subnet IDs (comma-separated, at least 2): "
set /p SECURITY_GROUP="Enter Security Group ID: "
echo.

REM Parse subnets
for /f "tokens=1,2 delims=," %%a in ("!SUBNETS!") do (
    set SUBNET_1=%%a
    set SUBNET_2=%%b
)

REM Prompt for Docker image URI
echo === Docker Image Configuration ===
set /p IMAGE_URI="Enter Docker Image URI (e.g., 123456789.dkr.ecr.us-east-1.amazonaws.com/app:latest): "
echo.

REM Load balancer configuration
echo === Load Balancer Configuration ===
set /p NEED_LB="Do you need a load balancer for this service? (y/n): "

set TARGET_GROUP_ARN=
set ALB_DNS=

if /i "!NEED_LB!"=="y" (
    echo Creating Application Load Balancer and Target Group...
    
    REM Create target group with target-type ip
    set TARGET_GROUP_NAME=!PROJECT_NAME!-tg
    for /f "delims=" %%a in ('aws elbv2 create-target-group --name "!TARGET_GROUP_NAME!" --protocol HTTP --port 8080 --vpc-id "!VPC_ID!" --target-type ip --health-check-path "/actuator/health" --health-check-interval-seconds 30 --health-check-timeout-seconds 5 --healthy-threshold-count 2 --unhealthy-threshold-count 3 --region "!AWS_REGION!" --query "TargetGroups[0].TargetGroupArn" --output text 2^>nul') do set TG_ARN=%%a
    
    if "!TG_ARN!"=="" (
        echo Target group may already exist, retrieving ARN...
        for /f "delims=" %%a in ('aws elbv2 describe-target-groups --names "!TARGET_GROUP_NAME!" --region "!AWS_REGION!" --query "TargetGroups[0].TargetGroupArn" --output text') do set TG_ARN=%%a
    )
    
    echo Target Group ARN: !TG_ARN!
    
    REM Create Application Load Balancer
    set ALB_NAME=!PROJECT_NAME!-alb
    for /f "delims=" %%a in ('aws elbv2 create-load-balancer --name "!ALB_NAME!" --subnets !SUBNET_1! !SUBNET_2! --security-groups "!SECURITY_GROUP!" --scheme internet-facing --type application --ip-address-type ipv4 --region "!AWS_REGION!" --query "LoadBalancers[0].LoadBalancerArn" --output text 2^>nul') do set ALB_ARN=%%a
    
    if "!ALB_ARN!"=="" (
        echo Load balancer may already exist, retrieving ARN...
        for /f "delims=" %%a in ('aws elbv2 describe-load-balancers --names "!ALB_NAME!" --region "!AWS_REGION!" --query "LoadBalancers[0].LoadBalancerArn" --output text') do set ALB_ARN=%%a
    )
    
    echo Load Balancer ARN: !ALB_ARN!
    
    REM Create listener
    for /f "delims=" %%a in ('aws elbv2 create-listener --load-balancer-arn "!ALB_ARN!" --protocol HTTP --port 80 --default-actions Type=forward,TargetGroupArn="!TG_ARN!" --region "!AWS_REGION!" --query "Listeners[0].ListenerArn" --output text 2^>nul') do set LISTENER_ARN=%%a
    
    if "!LISTENER_ARN!"=="" (
        echo Listener may already exist
    ) else (
        echo Listener ARN: !LISTENER_ARN!
    )
    
    set TARGET_GROUP_ARN=!TG_ARN!
    
    REM Get ALB DNS name
    for /f "delims=" %%a in ('aws elbv2 describe-load-balancers --load-balancer-arns "!ALB_ARN!" --region "!AWS_REGION!" --query "LoadBalancers[0].DNSName" --output text') do set ALB_DNS=%%a
    
    echo Load Balancer DNS: !ALB_DNS!
)
echo.

REM Create CloudWatch log group
echo Creating CloudWatch log group...
aws logs create-log-group --log-group-name "/ecs/!PROJECT_NAME!" --region "!AWS_REGION!" >nul 2>&1
echo.

REM Replace placeholders in task definition
echo Preparing task definition...
set TASK_DEF_FILE=ecs\task-definition.json
copy "!TASK_DEF_FILE!" "!TASK_DEF_FILE!.tmp" >nul

powershell -Command "(Get-Content '!TASK_DEF_FILE!.tmp') -replace '{{IMAGE_URI}}', '!IMAGE_URI!' | Set-Content '!TASK_DEF_FILE!.tmp'"
powershell -Command "(Get-Content '!TASK_DEF_FILE!.tmp') -replace '{{AWS_REGION}}', '!AWS_REGION!' | Set-Content '!TASK_DEF_FILE!.tmp'"
powershell -Command "(Get-Content '!TASK_DEF_FILE!.tmp') -replace '{{ACCOUNT_ID}}', '!ACCOUNT_ID!' | Set-Content '!TASK_DEF_FILE!.tmp'"

REM Register task definition
echo Registering task definition...
for /f "delims=" %%a in ('aws ecs register-task-definition --cli-input-json file://!TASK_DEF_FILE!.tmp --region "!AWS_REGION!" --query "taskDefinition.taskDefinitionArn" --output text') do set TASK_DEF_ARN=%%a

echo Task Definition ARN: !TASK_DEF_ARN!
del "!TASK_DEF_FILE!.tmp"
echo.

REM Prepare service definition
echo Preparing service definition...
set SERVICE_DEF_FILE=ecs\service-definition.json
copy "!SERVICE_DEF_FILE!" "!SERVICE_DEF_FILE!.tmp" >nul

powershell -Command "(Get-Content '!SERVICE_DEF_FILE!.tmp') -replace '{{CLUSTER_NAME}}', '!CLUSTER_NAME!' | Set-Content '!SERVICE_DEF_FILE!.tmp'"
powershell -Command "(Get-Content '!SERVICE_DEF_FILE!.tmp') -replace '{{SUBNET_1}}', '!SUBNET_1!' | Set-Content '!SERVICE_DEF_FILE!.tmp'"
powershell -Command "(Get-Content '!SERVICE_DEF_FILE!.tmp') -replace '{{SUBNET_2}}', '!SUBNET_2!' | Set-Content '!SERVICE_DEF_FILE!.tmp'"
powershell -Command "(Get-Content '!SERVICE_DEF_FILE!.tmp') -replace '{{SECURITY_GROUP}}', '!SECURITY_GROUP!' | Set-Content '!SERVICE_DEF_FILE!.tmp'"

if "!TARGET_GROUP_ARN!"=="" (
    REM Remove loadBalancers section if no load balancer
    powershell -Command "$content = Get-Content '!SERVICE_DEF_FILE!.tmp' -Raw; $content = $content -replace '(?s),\s*\"loadBalancers\":\s*\[.*?\],', ''; $content = $content -replace ',\s*\"healthCheckGracePeriodSeconds\":\s*\d+', ''; $content | Set-Content '!SERVICE_DEF_FILE!.tmp'"
) else (
    powershell -Command "(Get-Content '!SERVICE_DEF_FILE!.tmp') -replace '{{TARGET_GROUP_ARN}}', '!TARGET_GROUP_ARN!' | Set-Content '!SERVICE_DEF_FILE!.tmp'"
)

REM Check if service exists
echo Checking if service exists...
for /f "delims=" %%a in ('aws ecs describe-services --cluster "!CLUSTER_NAME!" --services "!SERVICE_NAME!" --region "!AWS_REGION!" --query "services[?status==`ACTIVE`].serviceName" --output text 2^>nul') do set EXISTING_SERVICE=%%a

if "!EXISTING_SERVICE!"=="" (
    echo Creating new ECS service...
    aws ecs create-service --cli-input-json file://!SERVICE_DEF_FILE!.tmp --region "!AWS_REGION!"
) else (
    echo Updating existing ECS service...
    aws ecs update-service --cluster "!CLUSTER_NAME!" --service "!SERVICE_NAME!" --task-definition "!TASK_DEF_ARN!" --desired-count 2 --region "!AWS_REGION!"
)

del "!SERVICE_DEF_FILE!.tmp"
echo.

REM Wait for service to stabilize
echo Waiting for service to stabilize (this may take a few minutes)...
aws ecs wait services-stable --cluster "!CLUSTER_NAME!" --services "!SERVICE_NAME!" --region "!AWS_REGION!"

echo.
echo ==========================================
echo Deployment Completed Successfully!
echo ==========================================
echo.

REM Display service details
echo Service Details:
aws ecs describe-services --cluster "!CLUSTER_NAME!" --services "!SERVICE_NAME!" --region "!AWS_REGION!" --query "services[0].[serviceName,status,runningCount,desiredCount]" --output table

echo.
echo CloudWatch Logs: /ecs/!PROJECT_NAME!
echo Region: !AWS_REGION!

if not "!ALB_DNS!"=="" (
    echo.
    echo Application URL: http://!ALB_DNS!
    echo Health Check: http://!ALB_DNS!/actuator/health
)

echo.
echo To view logs:
echo aws logs tail /ecs/!PROJECT_NAME! --follow --region !AWS_REGION!

endlocal
