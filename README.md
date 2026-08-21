# storefront-ts

Java (Spring Boot) application with embedded TypeScript source, used to test
TypeScript violation detection when TS code is bundled inside a Java repo.
Not a comprehensive cz-ts rule fixture — partial rule coverage is expected
and acceptable.

## Structure

This is a single, standard Maven project (one `pom.xml` at the repo root — no nested
or multi-module POMs, and no `package.json`/npm tooling to be misread as a second
module) with a Java backend and embedded TypeScript source for scanner-detection
purposes:

- Backend (Java, Spring Boot) — `src/main/java/com/trianz/storefront/`, layered
  architecture (controller → service), exposing `GET /api/health`.
  Build with `mvn package` from the repo root; run with
  `java -jar target/storefront-backend-1.0.0.jar`. Tests: `src/test/java`
  (Spring `MockMvc` coverage of the health endpoint), run with `mvn test`.
- TypeScript fixture — `ts-frontend/` (kept out of the `src/` Maven tree on
  purpose). Plain `.ts`/`.tsx` source files only, no `package.json` or
  `tsconfig.json`, so tooling can't mistake this for a separate Node module.
  The Java app is the primary artifact here; the TS files exist purely so a
  scanner bundled against this Java repo can be checked for TypeScript
  violation detection. Not every cz-ts rule needs to fire — partial coverage
  (~60%) is acceptable for this fixture's purpose.

## Maven Wrapper

`.mvn/wrapper/maven-wrapper.properties` is included, but the `mvnw` /
`mvnw.cmd` launcher scripts are not checked in here — generate them locally
with `mvn -N io.takari:maven:wrapper` or (Maven 3.9+) `mvn wrapper:wrapper`.

## Containerization - AWS AppConfig Integration

### Overview
The TypeScript frontend has been updated to use **AWS AppConfig** for runtime configuration management in ECS Fargate deployments. This eliminates build-time constants and enables configuration changes without image rebuilds or task restarts.

### What Was Fixed
**Rule ID**: cz-ts-0018 - Build-Time Constants

**Files Modified**:
1. `ts-frontend/api.ts` - Replaced hardcoded API URL `https://api.acme.com/data` with runtime configuration
2. `ts-frontend/browser.ts` - Replaced hardcoded API URL `https://api.prod.acme.com` with runtime configuration
3. `ts-frontend/config.ts` - **NEW** - AWS AppConfig integration service
4. `ts-frontend/schemas.ts` - **NEW** - Zod-like schema validation with SSM Parameter Store API contract versioning

### Configuration Service
The new `config.ts` module provides a `ConfigService` class that:
- Fetches configuration from AWS AppConfig at runtime
- Falls back to environment variables for local development
- Caches configuration to minimize API calls
- Supports feature flags and dynamic configuration

### API Response Validation (cz-ts-1007)
**Rule ID**: cz-ts-1007 - Untyped API Response Handling in Containers

The TypeScript frontend now includes **runtime schema validation** to prevent containerized applications from crashing due to malformed API responses. This is critical for Kubernetes/ECS deployments where pod crashes can cascade.

**Files Modified**:
1. `ts-frontend/api.ts` - Added Zod-like schema validation for all API responses
2. `ts-frontend/schemas.ts` - **NEW** - Schema definitions and validation logic

**Key Features**:
- ✅ **Runtime Type Validation** - All API responses validated against schemas before use
- ✅ **SSM Parameter Store Integration** - API contract versions stored in AWS SSM
- ✅ **Contract Drift Detection** - ECS Fargate tasks validate API version at startup
- ✅ **Graceful Error Handling** - Validation failures logged and handled safely
- ✅ **Type Safety** - TypeScript types enforced at runtime, not just compile-time

**Environment Variables**:
- `API_CONTRACT_VERSION_PARAMETER` - SSM parameter name (default: `/api/contract/version`)
- `API_CONTRACT_VERSION` - Fallback version if SSM unavailable (default: `1.0.0`)

### ECS Fargate Deployment

#### Environment Variables
Configure these environment variables in your ECS task definition:

```json
{
  "environment": [
    {
      "name": "AWS_APPCONFIG_ENDPOINT",
      "value": "https://appconfig.us-east-1.amazonaws.com"
    },
    {
      "name": "AWS_APPCONFIG_APPLICATION",
      "value": "storefront-app"
    },
    {
      "name": "AWS_APPCONFIG_ENVIRONMENT",
      "value": "production"
    },
    {
      "name": "AWS_APPCONFIG_PROFILE",
      "value": "frontend-config"
    }
  ]
}
```

#### Fallback Configuration (Local Development)
If AWS AppConfig is not configured, the service falls back to these environment variables:
- `API_URL` or `REACT_APP_API_URL` - API endpoint URL
- `API_KEY` or `REACT_APP_KEY` - API key

#### AWS AppConfig Setup
1. Create an AppConfig application: `storefront-app`
2. Create an environment: `production`, `staging`, `development`
3. Create a configuration profile: `frontend-config`
4. Deploy configuration with this JSON structure:
```json
{
  "apiUrl": "https://api.prod.acme.com",
  "apiKey": "your-api-key",
  "featureFlags": {
    "newFeature": true,
    "betaAccess": false
  }
}
```

#### IAM Permissions
Ensure your ECS task role has these permissions:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "appconfig:GetConfiguration",
        "appconfig:GetLatestConfiguration",
        "appconfig:StartConfigurationSession"
      ],
      "Resource": "*"
    }
  ]
}
```

### Health Check Endpoint
The application includes Spring Boot Actuator for container health checks:
- **Endpoint**: `GET /actuator/health`
- **Response**: `{"status": "UP"}`
- **Configuration**: See `src/main/resources/application.properties`

Configure your ECS task definition health check:
```json
{
  "healthCheck": {
    "command": ["CMD-SHELL", "curl -f http://localhost:8080/actuator/health || exit 1"],
    "interval": 30,
    "timeout": 5,
    "retries": 3,
    "startPeriod": 60
  }
}
```

### Benefits
✅ **No Image Rebuilds** - Change configuration without rebuilding Docker images  
✅ **No Task Restarts** - Update feature flags without restarting ECS tasks  
✅ **Environment Portability** - Same image works across dev/staging/prod  
✅ **Centralized Configuration** - Manage all config in AWS AppConfig  
✅ **Feature Flags** - Enable/disable features dynamically  

### Migration Notes
- All hardcoded URLs have been replaced with runtime configuration
- The `init()` function in `browser.ts` is now async
- The `load()` function in `api.ts` fetches config before making API calls
- Configuration is cached after first fetch for performance
