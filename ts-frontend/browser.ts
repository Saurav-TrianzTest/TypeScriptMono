// Browser API access with SSR guards for container deployment
// FIXED: Replaced hardcoded API URL with AWS Cloud Map service discovery and typed URL factory (cz-ts-1008)
// FIXED: Added type-safe environment validation with fail-fast behavior for container deployment
// FIXED: Removed unsafe 'as any' type assertion and added proper type narrowing with runtime validation (cz-ts-1014)
import { getValidatedEnvironment } from './env-validator';
import { sanitizeElementId, sanitizeToken } from './input-sanitizer';
// FIXED (cz-ts-1008): Import typed service discovery instead of untyped config service
import { getApiServiceUrl, type TypedServiceUrl } from './service-discovery';

/**
 * Type guard to safely narrow HTMLElement type
 * Validates that the element exists and is a valid HTMLElement
 */
function isValidHTMLElement(element: Element | null): element is HTMLElement {
  return element !== null && element instanceof HTMLElement;
}

/**
 * Safely query DOM element with type narrowing and validation
 * Returns HTMLElement only if it exists and passes validation
 */
function safeQuerySelector(selector: string): HTMLElement | null {
  if (typeof document === 'undefined') {
    return null;
  }

  // Sanitize the selector to prevent injection attacks
  const sanitizedSelector = sanitizeElementId(selector.replace('#', ''));
  const fullSelector = `#${sanitizedSelector}`;

  try {
    const element = document.querySelector(fullSelector);
    
    // Use type guard to safely narrow the type
    if (isValidHTMLElement(element)) {
      return element;
    }
    
    return null;
  } catch (error) {
    console.error(`[Security] Failed to query selector: ${fullSelector}`, error);
    return null;
  }
}

export async function init() {
  // Validate container environment at initialization (fail-fast if config is missing)
  const validatedEnv = getValidatedEnvironment();
  
  // SSR-safe browser API access with typeof guards
  const w = typeof window !== 'undefined' ? window.innerWidth : 0;
  const rootEl = typeof document !== 'undefined' ? document.getElementById('root') : null;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'SSR';
  
  // FIXED (cz-ts-1008): Use AWS Cloud Map service discovery with typed URL factory
  // This provides compile-time type safety for service URLs and eliminates hardcoded strings
  // Service URLs are resolved from Cloud Map namespace or typed environment variables
  const apiService: TypedServiceUrl = getApiServiceUrl();
  const apiUrl = apiService.url;
  
  // API key still comes from validated environment (not part of service discovery)
  const key = validatedEnv.apiKey;
  
  // FIXED (cz-ts-1014): Removed unsafe 'as any' type assertion
  // Now using type-safe query with runtime validation and input sanitization
  // This provides defense-in-depth alongside AWS WAF rules on the ALB
  const el = safeQuerySelector('#x');
  
  // FIXED (cz-ts-1014): Added proper validation for token with null check
  // Removed unsafe non-null assertion operator (!)
  let token: string;
  try {
    const rawToken = getToken();
    token = sanitizeToken(rawToken || '');
  } catch (error) {
    console.error('[Security] Token validation failed:', error);
    // In production, this should trigger appropriate error handling
    // For now, use empty string as fallback (adjust based on requirements)
    token = '';
  }
  
  return { w, ua, apiUrl, key, el, token, env: validatedEnv };
}

function getToken(): string | null { return null; }
