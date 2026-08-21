// FIXED: Unvalidated User Input Types in Frontend (cz-ts-1015)
// io-ts codec-based runtime type validation for Multi-Container ECS Fargate Task with Validation Sidecar
// This module provides io-ts codecs for runtime validation of user input types
// ensuring type safety in containerized applications running in Kubernetes pods

import * as t from 'io-ts';
import { isRight } from 'fp-ts/Either';
import { PathReporter } from 'io-ts/PathReporter';

/**
 * io-ts codec for UserProfile
 * Provides runtime type validation with detailed error reporting
 */
export const UserProfileCodec = t.type({
  id: t.string,
  name: t.string,
  email: t.union([t.string, t.undefined]),
  age: t.union([t.number, t.undefined]),
  roles: t.union([t.array(t.string), t.undefined])
});

/**
 * io-ts codec for API Response
 * Validates API response structure with version tracking
 */
export const ApiResponseCodec = t.type({
  data: t.record(t.string, t.unknown),
  version: t.union([t.string, t.undefined]),
  status: t.union([t.string, t.undefined]),
  timestamp: t.union([t.string, t.undefined])
});

/**
 * io-ts codec for User Input (generic)
 * Can be used for various user input scenarios
 */
export const UserInputCodec = t.type({
  type: t.string,
  payload: t.unknown,
  timestamp: t.union([t.string, t.undefined])
});

/**
 * Type inference from io-ts codecs
 */
export type UserProfile = t.TypeOf<typeof UserProfileCodec>;
export type ApiResponse = t.TypeOf<typeof ApiResponseCodec>;
export type UserInput = t.TypeOf<typeof UserInputCodec>;

/**
 * Validation error class for io-ts validation failures
 */
export class IoTsValidationError extends Error {
  constructor(
    message: string,
    public readonly errors: string[]
  ) {
    super(message);
    this.name = 'IoTsValidationError';
  }
}

/**
 * Validate data against an io-ts codec
 * Returns validated data or throws IoTsValidationError
 * 
 * @param codec io-ts codec to validate against
 * @param data Data to validate
 * @param context Context for error messages
 * @returns Validated data
 * @throws IoTsValidationError if validation fails
 */
export function validateWithCodec<A, O, I>(
  codec: t.Type<A, O, I>,
  data: unknown,
  context: string = 'data'
): A {
  const result = codec.decode(data);
  
  if (isRight(result)) {
    return result.right;
  }
  
  // Generate detailed error messages using PathReporter
  const errors = PathReporter.report(result);
  const errorMessage = `Validation failed for ${context}: ${errors.join(', ')}`;
  
  console.error(`[io-ts Validation] ${errorMessage}`);
  throw new IoTsValidationError(errorMessage, errors);
}

/**
 * Safe validation that returns Either instead of throwing
 * Useful for scenarios where you want to handle errors without exceptions
 * 
 * @param codec io-ts codec to validate against
 * @param data Data to validate
 * @returns Either with validation result
 */
export function safeValidateWithCodec<A, O, I>(
  codec: t.Type<A, O, I>,
  data: unknown
): { success: true; data: A } | { success: false; errors: string[] } {
  const result = codec.decode(data);
  
  if (isRight(result)) {
    return { success: true, data: result.right };
  }
  
  const errors = PathReporter.report(result);
  return { success: false, errors };
}

/**
 * Validation middleware for ECS Fargate sidecar container
 * This function can be used in a validation sidecar to intercept and validate
 * all inbound traffic before passing it to the primary application container
 * 
 * @param data Raw data from inbound request
 * @param codec io-ts codec to validate against
 * @returns Validated data or throws error
 */
export function sidecarValidationMiddleware<A, O, I>(
  data: unknown,
  codec: t.Type<A, O, I>
): A {
  console.log('[Sidecar Validation] Validating inbound data...');
  
  try {
    const validated = validateWithCodec(codec, data, 'inbound request');
    console.log('[Sidecar Validation] ✓ Validation passed');
    return validated;
  } catch (error) {
    console.error('[Sidecar Validation] ✗ Validation failed:', error);
    
    // In a real sidecar, this would return a 400 Bad Request to the client
    // and prevent the request from reaching the primary application container
    throw error;
  }
}

/**
 * Create a validated parser function for a specific codec
 * Returns a reusable parser function
 * 
 * @param codec io-ts codec
 * @param context Context for error messages
 * @returns Parser function
 */
export function createParser<A, O, I>(
  codec: t.Type<A, O, I>,
  context: string
): (data: unknown) => A {
  return (data: unknown) => validateWithCodec(codec, data, context);
}

// Pre-configured parsers for common use cases
export const parseUserProfile = createParser(UserProfileCodec, 'UserProfile');
export const parseApiResponse = createParser(ApiResponseCodec, 'ApiResponse');
export const parseUserInput = createParser(UserInputCodec, 'UserInput');

/**
 * Sanitize and validate user input with io-ts
 * This is the primary function for handling untrusted user input
 * in containerized applications
 * 
 * @param rawInput Raw user input (string or object)
 * @param codec io-ts codec to validate against
 * @returns Validated and sanitized data
 * @throws IoTsValidationError if validation fails
 */
export function sanitizeAndValidateUserInput<A, O, I>(
  rawInput: string | unknown,
  codec: t.Type<A, O, I>
): A {
  try {
    // If input is a string, parse it as JSON first
    const parsed = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
    
    // Validate with io-ts codec
    return validateWithCodec(codec, parsed, 'user input');
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new IoTsValidationError(
        'Invalid JSON format in user input',
        ['JSON parse error: ' + error.message]
      );
    }
    throw error;
  }
}

// Export all codecs and utilities
export {
  UserProfileCodec,
  ApiResponseCodec,
  UserInputCodec
};
