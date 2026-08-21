# Deployment Guide for storefront-backend

## Table of Contents
1. [Prerequisites](#prerequisites)
2. [Local Development Setup](#local-development-setup)
3. [Docker Deployment](#docker-deployment)
4. [AWS ECS Fargate Deployment](#aws-ecs-fargate-deployment)
5. [Configuration Management](#configuration-management)
6. [Monitoring and Logging](#monitoring-and-logging)
7. [Troubleshooting](#troubleshooting)
8. [Security Considerations](#security-considerations)

---

## Prerequisites

### Required Tools
- **Java 17** - Required for local development
- **Maven 3.9+** - Build tool for the application
- **Docker** - For containerization (version 20.10+)
- **AWS CLI** - For AWS ECS deployment (version 2.x)
- **Git** - Version control

### AWS Requirements (for ECS Fargate)
- AWS Account with appropriate permissions
- IAM roles configured:
  - `ecsTaskExecutionRole` - Allows ECS to pull images and write logs
  - `ecsTaskRole` - Allows tasks to access AWS services
- VPC with at least 2 subnets in different availability zones
- Security groups configured to allow:
  - Inbound traffic on port 8080 (application)
  - Outbound traffic for external dependencies

### Verify Prerequisites

```bash
# Check Java version
java -version  # Should show Java 17

# Check Maven version
mvn -version

# Check Docker
docker --version
docker ps

# Check AWS CLI
aws --version
aws sts get-caller-identity  # Verify AWS credentials
```

---

## Local Development Setup

### 1. Clone and Build

```bash
# Navigate to project directory
cd /path/to/storefront-backend

# Build the application
mvn clean package -DskipTests

# Run locally
java -jar target/storefront-backend-1.0.0.jar
```

### 2. Test the Application

```bash
# Health check endpoint
curl http://localhost:8080/actuator/health

# Application info
curl http://localhost:8080/actuator/info
```

### 3. Run with Docker Compose (Local Testing)

```bash
# Build and start the application
docker-compose up --build

# Run in detached mode
docker-compose up -d

# View logs
docker-compose logs -f

# Stop the application
docker-compose down
```

---

## Docker Deployment

### Build Docker Image

#### Using Linux/macOS:
```bash
chmod +x scripts/build-push.sh
./scripts/build-push.sh
```

#### Using Windows:
```cmd
scripts\build-push.bat
```

### Script Features:
- Interactive registry selection (AWS ECR or Docker Hub)
- Automatic image tagging and sanitization
- ECR repository auto-creation
- Authentication handling
- Build and push automation

### Manual Docker Build (Alternative)

```bash
# Build the image
docker build -t storefront-backend:latest .

# Run the container
docker run -d \
  -p 8080:8080 \
  -e JAVA_OPTS="-Xmx512m -Xms256m" \
  -e SPRING_PROFILES_ACTIVE=docker \
  --name storefront-backend \
  storefront-backend:latest

# View logs
docker logs -f storefront-backend

# Stop and remove
docker stop storefront-backend
docker rm storefront-backend
```

---

## AWS ECS Fargate Deployment

### Overview
AWS ECS Fargate is a serverless compute engine for containers that eliminates the need to manage EC2 instances. This deployment uses:
- **Launch Type**: FARGATE
- **Network Mode**: awsvpc (required for Fargate)
- **CPU**: 512 (.5 vCPU)
- **Memory**: 1024 MB (1 GB)

### Step 1: Prepare AWS Infrastructure

#### Create VPC and Subnets (if not exists)
```bash
# Create VPC
aws ec2 create-vpc --cidr-block 10.0.0.0/16 --region us-east-1

# Create subnets in different AZs
aws ec2 create-subnet --vpc-id vpc-xxxxx --cidr-block 10.0.1.0/24 --availability-zone us-east-1a
aws ec2 create-subnet --vpc-id vpc-xxxxx --cidr-block 10.0.2.0/24 --availability-zone us-east-1b
```

#### Create Security Group
```bash
# Create security group
aws ec2 create-security-group \
  --group-name storefront-backend-sg \
  --description "Security group for storefront-backend" \
  --vpc-id vpc-xxxxx

# Allow inbound traffic on port 8080
aws ec2 authorize-security-group-ingress \
  --group-id sg-xxxxx \
  --protocol tcp \
  --port 8080 \
  --cidr 0.0.0.0/0
```

#### Create IAM Roles

**ECS Task Execution Role** (allows ECS to pull images and write logs):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "ecs-tasks.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

Attach managed policy: `arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy`

**ECS Task Role** (optional, for task permissions):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "ecs-tasks.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

### Step 2: Build and Push Docker Image

```bash
# Run the build-push script
./scripts/build-push.sh

# Select AWS ECR when prompted
# Provide AWS region and account ID
# Image will be pushed to ECR
```

### Step 3: Deploy to ECS Fargate

#### Using Linux/macOS:
```bash
chmod +x scripts/deploy-image.sh
./scripts/deploy-image.sh
```

#### Using Windows:
```cmd
scripts\deploy-image.bat
```

### Deployment Script Features:
- Automatic cluster creation
- CloudWatch log group setup
- Task definition registration
- Service creation/update
- Optional Application Load Balancer creation
- Health check configuration
- Service stability verification

### Step 4: Verify Deployment

```bash
# Check service status
aws ecs describe-services \
  --cluster your-cluster-name \
  --services storefront-backend-service \
  --region us-east-1

# View running tasks
aws ecs list-tasks \
  --cluster your-cluster-name \
  --service-name storefront-backend-service \
  --region us-east-1

# Check task details
aws ecs describe-tasks \
  --cluster your-cluster-name \
  --tasks task-id \
  --region us-east-1
```

---

## ECS Task Definition Explained

### CPU and Memory Configuration

**Valid Fargate CPU/Memory Combinations:**
- CPU: "256" (.25 vCPU) → Memory: 512, 1024, 2048 MB
- CPU: "512" (.5 vCPU) → Memory: 1024, 2048, 3072, 4096 MB
- CPU: "1024" (1 vCPU) → Memory: 2048-8192 MB
- CPU: "2048" (2 vCPU) → Memory: 4096-16384 MB
- CPU: "4096" (4 vCPU) → Memory: 8192-30720 MB

**Default Configuration:**
```json
{
  "cpu": "512",
  "memory": "1024"
}
```

### Container Definition

```json
{
  "name": "storefront-backend",
  "image": "123456789.dkr.ecr.us-east-1.amazonaws.com/storefront-backend:latest",
  "essential": true,
  "portMappings": [
    {
      "containerPort": 8080,
      "protocol": "tcp"
    }
  ],
  "environment": [
    {
      "name": "JAVA_OPTS",
      "value": "-Xmx512m -Xms256m -XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0"
    },
    {
      "name": "SPRING_PROFILES_ACTIVE",
      "value": "docker"
    }
  ],
  "logConfiguration": {
    "logDriver": "awslogs",
    "options": {
      "awslogs-group": "/ecs/storefront-backend",
      "awslogs-region": "us-east-1",
      "awslogs-stream-prefix": "ecs"
    }
  }
}
```

---

## ECS Service Configuration

### Network Configuration (awsvpc mode)

```json
{
  "networkConfiguration": {
    "awsvpcConfiguration": {
      "subnets": ["subnet-xxxxx", "subnet-yyyyy"],
      "securityGroups": ["sg-xxxxx"],
      "assignPublicIp": "ENABLED"
    }
  }
}
```

### Deployment Configuration

```json
{
  "deploymentConfiguration": {
    "maximumPercent": 200,
    "minimumHealthyPercent": 50
  }
}
```

This allows rolling updates with zero downtime:
- `maximumPercent: 200` - Can run up to 2x desired count during deployment
- `minimumHealthyPercent: 50` - Must maintain at least 50% of desired count

### Load Balancer Integration

```json
{
  "loadBalancers": [
    {
      "targetGroupArn": "arn:aws:elasticloadbalancing:...",
      "containerName": "storefront-backend",
      "containerPort": 8080
    }
  ],
  "healthCheckGracePeriodSeconds": 300
}
```

**Important**: Target group must use `target-type: ip` for Fargate awsvpc mode.

---

## Configuration Management

### Environment Variables

The application uses the following environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `JAVA_OPTS` | `-Xmx512m -Xms256m` | JVM memory settings |
| `SPRING_PROFILES_ACTIVE` | `docker` | Spring Boot profile |
| `TZ` | `UTC` | Timezone |

### Spring Boot Profiles

**application.properties** (default):
```properties
spring.application.name=storefront-backend
server.port=8080
management.endpoints.web.exposure.include=health,info
```

**application-docker.properties** (Docker profile):
```properties
# Add Docker-specific configurations
logging.level.root=INFO
logging.pattern.console=%d{yyyy-MM-dd HH:mm:ss} - %msg%n
```

### Secrets Management

For sensitive data (database passwords, API keys), use AWS Secrets Manager:

```json
{
  "secrets": [
    {
      "name": "DB_PASSWORD",
      "valueFrom": "arn:aws:secretsmanager:region:account:secret:db-password"
    }
  ]
}
```

---

## Monitoring and Logging

### CloudWatch Logs

View logs in real-time:
```bash
# Tail logs
aws logs tail /ecs/storefront-backend --follow --region us-east-1

# Filter logs
aws logs filter-log-events \
  --log-group-name /ecs/storefront-backend \
  --filter-pattern "ERROR" \
  --region us-east-1
```

### CloudWatch Metrics

ECS automatically publishes metrics:
- CPUUtilization
- MemoryUtilization
- NetworkRxBytes
- NetworkTxBytes

### Application Health Checks

**Spring Boot Actuator Endpoints:**
- `/actuator/health` - Application health status
- `/actuator/info` - Application information
- `/actuator/metrics` - Application metrics

**ECS Health Checks:**
The service uses Application Load Balancer health checks:
- Path: `/actuator/health`
- Interval: 30 seconds
- Timeout: 5 seconds
- Healthy threshold: 2
- Unhealthy threshold: 3

---

## Troubleshooting

### Common Issues

#### 1. Task Fails to Start

**Symptom**: Tasks transition from PENDING to STOPPED

**Possible Causes**:
- Invalid CPU/memory combination
- Image pull errors (check ECR permissions)
- Container health check failures

**Solution**:
```bash
# Check task stopped reason
aws ecs describe-tasks \
  --cluster your-cluster \
  --tasks task-id \
  --query 'tasks[0].stoppedReason'

# Check CloudWatch logs
aws logs tail /ecs/storefront-backend --since 10m
```

#### 2. Network Connectivity Issues

**Symptom**: Cannot access application or health checks fail

**Possible Causes**:
- Security group not allowing inbound traffic
- Subnets not configured correctly
- No public IP assigned

**Solution**:
```bash
# Verify security group rules
aws ec2 describe-security-groups --group-ids sg-xxxxx

# Check task network configuration
aws ecs describe-tasks \
  --cluster your-cluster \
  --tasks task-id \
  --query 'tasks[0].attachments[0].details'
```

#### 3. Out of Memory Errors

**Symptom**: Tasks restart frequently, OOMKilled in logs

**Solution**:
- Increase task memory in task definition
- Adjust JVM heap size: `-Xmx` should be ~75% of container memory
- Use valid Fargate CPU/memory combination

```json
{
  "cpu": "1024",
  "memory": "2048",
  "environment": [
    {
      "name": "JAVA_OPTS",
      "value": "-Xmx1536m -Xms768m"
    }
  ]
}
```

#### 4. Slow Application Startup

**Symptom**: Health checks fail during startup

**Solution**:
- Increase `healthCheckGracePeriodSeconds` in service definition
- Optimize Spring Boot startup time
- Use Spring Boot lazy initialization

```properties
spring.main.lazy-initialization=true
```

#### 5. Service Update Failures

**Symptom**: Service update stuck or fails

**Solution**:
```bash
# Force new deployment
aws ecs update-service \
  --cluster your-cluster \
  --service storefront-backend-service \
  --force-new-deployment

# Check service events
aws ecs describe-services \
  --cluster your-cluster \
  --services storefront-backend-service \
  --query 'services[0].events[0:10]'
```

### Debug Commands

```bash
# Get task public IP
aws ecs describe-tasks \
  --cluster your-cluster \
  --tasks task-id \
  --query 'tasks[0].attachments[0].details[?name==`networkInterfaceId`].value' \
  --output text | xargs -I {} aws ec2 describe-network-interfaces \
  --network-interface-ids {} \
  --query 'NetworkInterfaces[0].Association.PublicIp' \
  --output text

# Execute command in running container
aws ecs execute-command \
  --cluster your-cluster \
  --task task-id \
  --container storefront-backend \
  --interactive \
  --command "/bin/sh"
```

---

## ECS Fargate Scaling and Management

### Service Auto Scaling

Configure auto scaling based on CPU or memory:

```bash
# Register scalable target
aws application-autoscaling register-scalable-target \
  --service-namespace ecs \
  --resource-id service/your-cluster/storefront-backend-service \
  --scalable-dimension ecs:service:DesiredCount \
  --min-capacity 2 \
  --max-capacity 10

# Create scaling policy
aws application-autoscaling put-scaling-policy \
  --service-namespace ecs \
  --resource-id service/your-cluster/storefront-backend-service \
  --scalable-dimension ecs:service:DesiredCount \
  --policy-name cpu-scaling-policy \
  --policy-type TargetTrackingScaling \
  --target-tracking-scaling-policy-configuration file://scaling-policy.json
```

**scaling-policy.json**:
```json
{
  "TargetValue": 70.0,
  "PredefinedMetricSpecification": {
    "PredefinedMetricType": "ECSServiceAverageCPUUtilization"
  },
  "ScaleInCooldown": 300,
  "ScaleOutCooldown": 60
}
```

### Blue/Green Deployments

Use AWS CodeDeploy for blue/green deployments:

1. Create CodeDeploy application and deployment group
2. Configure deployment settings
3. Deploy new task definition revision

```bash
aws deploy create-deployment \
  --application-name storefront-backend-app \
  --deployment-group-name storefront-backend-dg \
  --revision revisionType=AppSpecContent,appSpecContent={content='{...}'}
```

### Manual Scaling

```bash
# Scale service to 5 tasks
aws ecs update-service \
  --cluster your-cluster \
  --service storefront-backend-service \
  --desired-count 5
```

---

## Security Considerations

### 1. Container Security

- **Non-root user**: Dockerfile creates and uses `appuser`
- **Minimal base image**: Uses eclipse-temurin JRE (not JDK)
- **No unnecessary tools**: No curl, wget, or debugging tools in production image

### 2. Network Security

- **Security groups**: Restrict inbound traffic to necessary ports only
- **Private subnets**: Use private subnets with NAT gateway for production
- **VPC endpoints**: Use VPC endpoints for AWS services (ECR, CloudWatch, Secrets Manager)

### 3. IAM Security

- **Least privilege**: Grant only necessary permissions to task roles
- **Separate roles**: Use different roles for task execution and task permissions
- **Secrets management**: Use AWS Secrets Manager for sensitive data

### 4. Image Security

- **Image scanning**: Enable ECR image scanning
- **Signed images**: Use Docker Content Trust
- **Regular updates**: Keep base images and dependencies updated

```bash
# Enable ECR image scanning
aws ecr put-image-scanning-configuration \
  --repository-name storefront-backend \
  --image-scanning-configuration scanOnPush=true
```

### 5. Application Security

- **Spring Security**: Implement authentication and authorization
- **HTTPS**: Use ALB with SSL/TLS certificates
- **Rate limiting**: Implement rate limiting at ALB or application level
- **Input validation**: Validate all user inputs

---

## Technology-Specific Notes

### Spring Boot Optimizations

1. **Lazy Initialization**:
```properties
spring.main.lazy-initialization=true
```

2. **Actuator Security**:
```properties
management.endpoints.web.exposure.include=health,info
management.endpoint.health.show-details=when-authorized
```

3. **JVM Tuning for Containers**:
```bash
JAVA_OPTS="-Xmx512m -Xms256m -XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0"
```

4. **Graceful Shutdown**:
```properties
server.shutdown=graceful
spring.lifecycle.timeout-per-shutdown-phase=30s
```

### Maven Build Optimization

1. **Dependency Caching**: Dockerfile copies `pom.xml` first
2. **Skip Tests**: Use `-DskipTests` for Docker builds
3. **Offline Mode**: Use `dependency:go-offline` for faster builds

---

## Additional Resources

- [AWS ECS Fargate Documentation](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html)
- [Spring Boot Docker Documentation](https://spring.io/guides/gs/spring-boot-docker/)
- [AWS ECS Best Practices](https://docs.aws.amazon.com/AmazonECS/latest/bestpracticesguide/intro.html)
- [Docker Best Practices](https://docs.docker.com/develop/dev-best-practices/)

---

## Support and Maintenance

For issues or questions:
1. Check CloudWatch logs for application errors
2. Review ECS service events for deployment issues
3. Verify AWS infrastructure configuration
4. Consult Spring Boot and AWS documentation

**Deployment Checklist**:
- [ ] AWS infrastructure configured (VPC, subnets, security groups)
- [ ] IAM roles created and configured
- [ ] Docker image built and pushed to ECR
- [ ] Task definition registered
- [ ] Service created and running
- [ ] Health checks passing
- [ ] CloudWatch logs configured
- [ ] Monitoring and alerts set up
- [ ] Security best practices implemented
- [ ] Documentation updated
