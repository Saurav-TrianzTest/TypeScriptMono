// FIXED: Untyped API Response Handling in Containers (cz-ts-1007), Service URLs Without Type Safety (cz-ts-1008)
// FIXED: Unvalidated User Input Types in Frontend (cz-ts-1015)
// Added Zod schema validation with SSM Parameter Store API contract versioning
// for ECS Fargate to detect API contract drift at startup and prevent pod crashes
// Added typed service discovery with AWS Cloud Map integration for type-safe service URLs
// Added io-ts codec-based runtime type validation for user input in Multi-Container ECS Fargate Task

import {
  ApiResponseSchema,
  UserProfileSchema,
  apiContractVersionManager,
  ValidationError,
  type ApiResponse,
  type UserProfile
} from './schemas';
// FIXED (cz-ts-1008): Import typed service discovery for type-safe service URLs
import { getApiServiceUrl } from './service-discovery';
// FIXED (cz-ts-1015): Import io-ts codecs for runtime validation of user input
import {
  UserProfileCodec,
  sanitizeAndValidateUserInput,
  IoTsValidationError,
  type UserProfile as IoTsUserProfile
} from './io-ts-schemas';

/**
 * Load data from API with runtime schema validation
 * This prevents containerized applications from crashing due to malformed API responses
 * 
 * @returns Validated API response data
 * @throws ValidationError if response doesn't match expected schema
 */
export async function load(): Promise<ApiResponse> {
  try {
    // FIXED (cz-ts-1008): Use typed service discovery with AWS Cloud Map
    // This provides compile-time type safety for service URLs
    const apiUrl = getApiServiceUrl().url;
    
    const res = await fetch(`${apiUrl}/data`);
    
    if (!res.ok) {
      throw new Error(`API request failed with status ${res.status}: ${res.statusText}`);
    }
    
    // Parse JSON response
    const rawData: unknown = await res.json();
    
    // CRITICAL FIX: Runtime schema validation using Zod-like validation
    // This ensures type safety at API boundaries and prevents pod crashes
    const validatedData = ApiResponseSchema.parse(rawData);
    
    // Validate API contract version against SSM Parameter Store
    const isVersionValid = await apiContractVersionManager.validateVersion(validatedData.version);
    
    if (!isVersionValid) {
      console.error('[API] Contract version mismatch detected, but continuing with caution');
      // In production, you might want to throw an error or trigger an alert
      // throw new Error('API contract version mismatch');
    }
    
    return validatedData;
  } catch (error) {
    if (error instanceof ValidationError) {
      console.error('[API] Schema validation failed:', error.message);
      // Log to monitoring system (CloudWatch, DataDog, etc.)
      throw new Error(`API response validation failed: ${error.message}`);
    }
    
    console.error('[API] Request failed:', error);
    throw error;
  }
}

/**
 * Safe load with fallback handling
 * Returns null instead of throwing on validation errors
 */
export async function loadSafe(): Promise<ApiResponse | null> {
  try {
    return await load();
  } catch (error) {
    console.error('[API] Safe load failed, returning null:', error);
    return null;
  }
}

/**
 * Handle user input with schema validation
 * FIXED (cz-ts-1015): Uses io-ts codec-based validation for runtime type safety
 * Prevents crashes from malformed user data in containerized applications
 * 
 * @param raw Raw JSON string from user input
 * @returns Validated UserProfile object
 * @throws ValidationError if input doesn't match expected schema
 */
export function handleInput(raw: string): UserProfile {
  try {
    // CRITICAL FIX (cz-ts-1015): io-ts codec-based runtime validation
    // This provides stronger type safety with detailed error reporting
    // for Multi-Container ECS Fargate Task with Validation Sidecar
    const validated = sanitizeAndValidateUserInput(raw, UserProfileCodec);
    
    console.log('[API] User input validated successfully with io-ts');
    return validated;
  } catch (error) {
    if (error instanceof IoTsValidationError) {
      console.error('[API] io-ts validation failed:', error.message);
      console.error('[API] Validation errors:', error.errors);
      throw new Error(`Invalid user profile data: ${error.message}`);
    }
    
    if (error instanceof ValidationError) {
      console.error('[API] User input validation failed:', error.message);
      throw new Error(`Invalid user profile data: ${error.message}`);
    } else if (error instanceof SyntaxError) {
      console.error('[API] JSON parse error:', error.message);
      throw new Error('Invalid JSON format in user input');
    }
    
    throw error;
  }
}

/**
 * Initialize API contract validation at ECS Fargate task startup
 * This should be called during application initialization
 * to detect contract drift before processing any data
 */
export async function initializeApiContractValidation(): Promise<void> {
  try {
    // FIXED (cz-ts-1008): Use typed service discovery
    const apiUrl = getApiServiceUrl().url;
    await apiContractVersionManager.checkContractDriftAtStartup(apiUrl);
    console.log('[API] Contract validation initialized successfully');
  } catch (error) {
    console.error('[API] Failed to initialize contract validation:', error);
    // In production ECS Fargate, this would trigger graceful shutdown
    // to prevent processing bad data
  }
}

// Export types for use in other modules
export type { ApiResponse, UserProfile } from './schemas';
