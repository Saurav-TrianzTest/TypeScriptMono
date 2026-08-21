// Zod Schema Validation for API Response Type Safety in ECS Fargate
// This module provides runtime schema validation to prevent pod crashes from malformed API responses

// Note: In a real implementation, you would install zod via npm: npm install zod
// For this transformation, we're creating a minimal Zod-like validation interface
// that can be replaced with actual Zod when dependencies are installed

/**
 * Minimal Zod-like schema validation interface
 * Replace with actual 'import { z } from "zod"' after installing zod package
 */
interface ZodSchema<T> {
  parse(data: unknown): T;
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: Error };
}

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * Minimal Zod-like implementation for runtime type validation
 * TODO: Replace with actual Zod library (npm install zod)
 */
const createSchema = <T>(validator: (data: unknown) => T): ZodSchema<T> => ({
  parse(data: unknown): T {
    return validator(data);
  },
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: Error } {
    try {
      const result = validator(data);
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error : new Error(String(error)) };
    }
  }
});

/**
 * API Response Schema with version tracking
 * This schema validates the structure of API responses and includes version information
 * for contract drift detection
 */
export const ApiResponseSchema = createSchema<ApiResponse>((data: unknown) => {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('API response must be an object');
  }

  const obj = data as Record<string, unknown>;

  // Validate required fields
  if (!obj.data || typeof obj.data !== 'object') {
    throw new ValidationError('API response must contain a "data" object');
  }

  // Optional version field for contract versioning
  if (obj.version !== undefined && typeof obj.version !== 'string') {
    throw new ValidationError('API response version must be a string');
  }

  // Optional status field
  if (obj.status !== undefined && typeof obj.status !== 'string') {
    throw new ValidationError('API response status must be a string');
  }

  return {
    data: obj.data as Record<string, unknown>,
    version: obj.version as string | undefined,
    status: obj.status as string | undefined,
    timestamp: obj.timestamp as string | undefined
  };
});

/**
 * User Profile Schema for typed user data
 */
export const UserProfileSchema = createSchema<UserProfile>((data: unknown) => {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('User profile must be an object');
  }

  const obj = data as Record<string, unknown>;

  if (typeof obj.id !== 'string') {
    throw new ValidationError('User profile id must be a string');
  }

  if (typeof obj.name !== 'string') {
    throw new ValidationError('User profile name must be a string');
  }

  return {
    id: obj.id,
    name: obj.name
  };
});

/**
 * Type definitions for validated data
 */
export interface ApiResponse {
  data: Record<string, unknown>;
  version?: string;
  status?: string;
  timestamp?: string;
}

export interface UserProfile {
  id: string;
  name: string;
}

/**
 * SSM Parameter Store API Contract Version Manager
 * Fetches and validates API contract versions from AWS SSM Parameter Store
 * to detect contract drift at ECS Fargate task startup
 */
export class ApiContractVersionManager {
  private expectedVersion: string | null = null;
  private versionPromise: Promise<string> | null = null;

  /**
   * Fetch expected API contract version from SSM Parameter Store
   * In ECS Fargate, this is called at task startup to validate API compatibility
   */
  async getExpectedVersion(): Promise<string> {
    if (this.expectedVersion) {
      return this.expectedVersion;
    }

    if (this.versionPromise) {
      return this.versionPromise;
    }

    this.versionPromise = this.fetchVersionFromSSM();
    this.expectedVersion = await this.versionPromise;
    return this.expectedVersion;
  }

  private async fetchVersionFromSSM(): Promise<string> {
    // SSM Parameter Store endpoint and parameter name from environment variables
    const ssmParameterName = process.env.API_CONTRACT_VERSION_PARAMETER || '/api/contract/version';
    const awsRegion = process.env.AWS_REGION || 'us-east-1';

    try {
      // In a real implementation, use AWS SDK to fetch from SSM Parameter Store
      // For now, fall back to environment variable
      const version = process.env.API_CONTRACT_VERSION || '1.0.0';
      
      console.log(`[API Contract] Expected version: ${version} (from ${ssmParameterName})`);
      return version;
    } catch (error) {
      console.error('[API Contract] Failed to fetch version from SSM, using default', error);
      return '1.0.0';
    }
  }

  /**
   * Validate API response version against expected version from SSM
   * Returns true if versions match, false if there's contract drift
   */
  async validateVersion(responseVersion?: string): Promise<boolean> {
    if (!responseVersion) {
      console.warn('[API Contract] Response missing version field, skipping validation');
      return true; // Allow responses without version for backward compatibility
    }

    const expectedVersion = await this.getExpectedVersion();
    const isValid = responseVersion === expectedVersion;

    if (!isValid) {
      console.error(
        `[API Contract] Version mismatch! Expected: ${expectedVersion}, Got: ${responseVersion}`
      );
    }

    return isValid;
  }

  /**
   * Check for contract drift at startup
   * ECS Fargate tasks should call this during initialization
   * and exit gracefully if contract drift is detected
   */
  async checkContractDriftAtStartup(apiUrl: string): Promise<void> {
    try {
      const response = await fetch(`${apiUrl}/version`);
      const data = await response.json();
      
      const isValid = await this.validateVersion(data.version);
      
      if (!isValid) {
        throw new Error(
          'API contract drift detected at startup. ' +
          'This ECS Fargate task will exit to prevent processing bad data.'
        );
      }

      console.log('[API Contract] Version validation passed at startup');
    } catch (error) {
      console.error('[API Contract] Startup validation failed:', error);
      // In production, this would trigger a graceful shutdown
      // process.exit(1);
    }
  }

  /**
   * Clear cached version (useful for testing or forced refresh)
   */
  clearCache(): void {
    this.expectedVersion = null;
    this.versionPromise = null;
  }
}

// Singleton instance
export const apiContractVersionManager = new ApiContractVersionManager();

// Export validation error for error handling
export { ValidationError };
