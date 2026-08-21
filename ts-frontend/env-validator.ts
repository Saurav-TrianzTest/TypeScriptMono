// AWS SSM Parameter Store Environment Validation for ECS Fargate
// This module validates environment variables at startup and fails fast if required config is missing
// Implements type-safe environment access with runtime validation for containerized deployments

/**
 * Environment variable schema for container deployment
 * All variables are injected from AWS SSM Parameter Store via ECS task definition
 */
interface ContainerEnvironment {
  // AWS AppConfig settings (injected from SSM Parameter Store)
  AWS_APPCONFIG_ENDPOINT?: string;
  AWS_APPCONFIG_APPLICATION?: string;
  AWS_APPCONFIG_ENVIRONMENT?: string;
  AWS_APPCONFIG_PROFILE?: string;
  
  // Fallback configuration (for local development)
  API_URL?: string;
  REACT_APP_API_URL?: string;
  API_KEY?: string;
  REACT_APP_KEY?: string;
  
  // Node environment
  NODE_ENV?: string;
}

/**
 * Validated environment configuration
 * This ensures all required values are present and typed correctly
 */
interface ValidatedEnvironment {
  apiUrl: string;
  apiKey: string | undefined;
  nodeEnv: string;
  useAppConfig: boolean;
  appConfigEndpoint?: string;
  appConfigApplication?: string;
  appConfigEnvironment?: string;
  appConfigProfile?: string;
}

/**
 * Type guard to validate environment variable exists and is non-empty
 */
function validateEnvVar(value: string | undefined, varName: string, required: boolean = false): string | undefined {
  if (required && (!value || value.trim() === '')) {
    throw new Error(`CONTAINER_CONFIG_ERROR: Required environment variable ${varName} is missing or empty. Container cannot start without proper configuration from AWS SSM Parameter Store.`);
  }
  return value && value.trim() !== '' ? value.trim() : undefined;
}

/**
 * Validates and loads environment configuration at Fargate task startup
 * Fails the task immediately if required configuration is missing
 * 
 * @throws Error if required environment variables are missing
 * @returns ValidatedEnvironment with type-safe configuration
 */
export function validateContainerEnvironment(): ValidatedEnvironment {
  // Access process.env with type safety
  const env = process.env as ContainerEnvironment;
  
  // Validate AWS AppConfig settings (optional, but if one is set, all must be set)
  const appConfigEndpoint = validateEnvVar(env.AWS_APPCONFIG_ENDPOINT, 'AWS_APPCONFIG_ENDPOINT');
  const appConfigApplication = validateEnvVar(env.AWS_APPCONFIG_APPLICATION, 'AWS_APPCONFIG_APPLICATION');
  const appConfigEnvironment = validateEnvVar(env.AWS_APPCONFIG_ENVIRONMENT, 'AWS_APPCONFIG_ENVIRONMENT');
  const appConfigProfile = validateEnvVar(env.AWS_APPCONFIG_PROFILE, 'AWS_APPCONFIG_PROFILE');
  
  const useAppConfig = !!(appConfigEndpoint && appConfigApplication && appConfigEnvironment && appConfigProfile);
  
  // If AppConfig is partially configured, fail fast
  if ((appConfigEndpoint || appConfigApplication || appConfigEnvironment || appConfigProfile) && !useAppConfig) {
    throw new Error(
      'CONTAINER_CONFIG_ERROR: AWS AppConfig is partially configured. ' +
      'All of AWS_APPCONFIG_ENDPOINT, AWS_APPCONFIG_APPLICATION, AWS_APPCONFIG_ENVIRONMENT, ' +
      'and AWS_APPCONFIG_PROFILE must be set together. Check ECS task definition environment variables.'
    );
  }
  
  // Validate API URL (required if not using AppConfig)
  let apiUrl: string | undefined;
  if (!useAppConfig) {
    apiUrl = validateEnvVar(env.API_URL || env.REACT_APP_API_URL, 'API_URL or REACT_APP_API_URL', true);
  }
  
  // API Key is optional
  const apiKey = validateEnvVar(env.API_KEY || env.REACT_APP_KEY, 'API_KEY or REACT_APP_KEY');
  
  // Node environment (defaults to 'production' in containers)
  const nodeEnv = validateEnvVar(env.NODE_ENV, 'NODE_ENV') || 'production';
  
  // Log successful validation (for container logs)
  console.log('[ENV-VALIDATOR] Container environment validated successfully', {
    useAppConfig,
    nodeEnv,
    hasApiKey: !!apiKey,
    timestamp: new Date().toISOString()
  });
  
  return {
    apiUrl: apiUrl || '', // Will be fetched from AppConfig if useAppConfig is true
    apiKey,
    nodeEnv,
    useAppConfig,
    appConfigEndpoint,
    appConfigApplication,
    appConfigEnvironment,
    appConfigProfile
  };
}

/**
 * Singleton validated environment
 * Initialized once at module load time, fails fast if invalid
 */
let validatedEnv: ValidatedEnvironment | null = null;

/**
 * Get validated environment configuration
 * Safe to call multiple times, validates only once at startup
 */
export function getValidatedEnvironment(): ValidatedEnvironment {
  if (!validatedEnv) {
    validatedEnv = validateContainerEnvironment();
  }
  return validatedEnv;
}

/**
 * Type-safe environment variable accessor
 * Use this instead of direct process.env access
 */
export function getEnvVar(key: keyof ContainerEnvironment): string | undefined {
  const env = getValidatedEnvironment();
  return process.env[key];
}

// Export types for use in other modules
export type { ContainerEnvironment, ValidatedEnvironment };
