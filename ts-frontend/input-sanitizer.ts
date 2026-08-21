// Input Sanitization Middleware for ECS Fargate Defense-in-Depth
// Complements AWS WAF rules with application-level input validation
// SECURITY FIX: cz-ts-1014 - TypeScript Type Bypassing Security Checks

/**
 * Input Sanitization Service
 * Provides runtime validation and sanitization for user inputs
 * Works alongside AWS WAF to create a two-layer defense
 */

/**
 * Sanitize string input to prevent XSS attacks
 * Removes or escapes potentially dangerous characters
 */
export function sanitizeString(input: string): string {
  if (typeof input !== 'string') {
    throw new Error('[Security] Input must be a string');
  }

  // Remove script tags and event handlers
  let sanitized = input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/on\w+\s*=\s*["'][^"']*["']/gi, '')
    .replace(/on\w+\s*=\s*[^\s>]*/gi, '');

  // Escape HTML special characters
  sanitized = sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');

  return sanitized;
}

/**
 * Sanitize HTML element ID
 * Only allows alphanumeric characters, hyphens, and underscores
 */
export function sanitizeElementId(id: string): string {
  if (typeof id !== 'string') {
    throw new Error('[Security] Element ID must be a string');
  }

  // Remove any characters that could be used for injection
  return id.replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Sanitize URL to prevent open redirect and XSS
 * Validates URL format and removes dangerous protocols
 */
export function sanitizeUrl(url: string): string {
  if (typeof url !== 'string') {
    throw new Error('[Security] URL must be a string');
  }

  // Remove dangerous protocols
  const dangerousProtocols = ['javascript:', 'data:', 'vbscript:', 'file:'];
  const lowerUrl = url.toLowerCase().trim();

  for (const protocol of dangerousProtocols) {
    if (lowerUrl.startsWith(protocol)) {
      throw new Error(`[Security] Dangerous protocol detected: ${protocol}`);
    }
  }

  // Only allow http, https, and relative URLs
  if (!lowerUrl.startsWith('http://') && 
      !lowerUrl.startsWith('https://') && 
      !lowerUrl.startsWith('/')) {
    throw new Error('[Security] Invalid URL protocol');
  }

  return url;
}

/**
 * Validate and sanitize API token
 * Ensures token meets security requirements
 */
export function sanitizeToken(token: string): string {
  if (typeof token !== 'string') {
    throw new Error('[Security] Token must be a string');
  }

  const trimmedToken = token.trim();

  if (trimmedToken.length === 0) {
    throw new Error('[Security] Token cannot be empty');
  }

  // Validate token format (alphanumeric and common token characters)
  const tokenPattern = /^[a-zA-Z0-9._-]+$/;
  if (!tokenPattern.test(trimmedToken)) {
    throw new Error('[Security] Token contains invalid characters');
  }

  // Check token length (adjust based on your token format)
  if (trimmedToken.length < 10 || trimmedToken.length > 500) {
    throw new Error('[Security] Token length is invalid');
  }

  return trimmedToken;
}

/**
 * Sanitize email address
 * Validates email format and prevents injection
 */
export function sanitizeEmail(email: string): string {
  if (typeof email !== 'string') {
    throw new Error('[Security] Email must be a string');
  }

  const trimmedEmail = email.trim().toLowerCase();

  // Basic email validation pattern
  const emailPattern = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailPattern.test(trimmedEmail)) {
    throw new Error('[Security] Invalid email format');
  }

  return trimmedEmail;
}

/**
 * Sanitize numeric input
 * Ensures input is a valid number within acceptable range
 */
export function sanitizeNumber(
  input: string | number,
  min?: number,
  max?: number
): number {
  const num = typeof input === 'string' ? parseFloat(input) : input;

  if (isNaN(num) || !isFinite(num)) {
    throw new Error('[Security] Invalid number format');
  }

  if (min !== undefined && num < min) {
    throw new Error(`[Security] Number must be at least ${min}`);
  }

  if (max !== undefined && num > max) {
    throw new Error(`[Security] Number must be at most ${max}`);
  }

  return num;
}

/**
 * Sanitize JSON input
 * Validates JSON structure and prevents prototype pollution
 */
export function sanitizeJson<T>(input: string): T {
  if (typeof input !== 'string') {
    throw new Error('[Security] JSON input must be a string');
  }

  try {
    const parsed = JSON.parse(input);

    // Check for prototype pollution attempts
    if (parsed && typeof parsed === 'object') {
      if ('__proto__' in parsed || 'constructor' in parsed || 'prototype' in parsed) {
        throw new Error('[Security] Potential prototype pollution detected');
      }
    }

    return parsed as T;
  } catch (error) {
    throw new Error(`[Security] Invalid JSON: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Sanitize file path
 * Prevents path traversal attacks
 */
export function sanitizeFilePath(path: string): string {
  if (typeof path !== 'string') {
    throw new Error('[Security] File path must be a string');
  }

  // Remove path traversal attempts
  const sanitized = path
    .replace(/\.\./g, '')
    .replace(/[\/\\]{2,}/g, '/')
    .replace(/^[\/\\]/, '');

  // Only allow alphanumeric, hyphens, underscores, dots, and forward slashes
  if (!/^[a-zA-Z0-9._/-]+$/.test(sanitized)) {
    throw new Error('[Security] File path contains invalid characters');
  }

  return sanitized;
}

/**
 * Rate limiting helper
 * Tracks request counts per identifier (IP, user ID, etc.)
 */
class RateLimiter {
  private requests: Map<string, { count: number; resetTime: number }> = new Map();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests: number = 100, windowMs: number = 60000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  /**
   * Check if request is allowed for the given identifier
   * Returns true if allowed, false if rate limit exceeded
   */
  isAllowed(identifier: string): boolean {
    const now = Date.now();
    const record = this.requests.get(identifier);

    if (!record || now > record.resetTime) {
      // New window or expired window
      this.requests.set(identifier, {
        count: 1,
        resetTime: now + this.windowMs
      });
      return true;
    }

    if (record.count >= this.maxRequests) {
      return false;
    }

    record.count++;
    return true;
  }

  /**
   * Get remaining requests for identifier
   */
  getRemaining(identifier: string): number {
    const record = this.requests.get(identifier);
    if (!record || Date.now() > record.resetTime) {
      return this.maxRequests;
    }
    return Math.max(0, this.maxRequests - record.count);
  }

  /**
   * Clear rate limit data (useful for testing)
   */
  clear(): void {
    this.requests.clear();
  }

  /**
   * Clean up expired entries (call periodically)
   */
  cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.requests.entries()) {
      if (now > record.resetTime) {
        this.requests.delete(key);
      }
    }
  }
}

/**
 * Content Security Policy (CSP) header generator
 * Generates CSP headers for defense-in-depth
 */
export function generateCSPHeader(): string {
  const directives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'", // Adjust based on your needs
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    "connect-src 'self' https://api.example.com", // Replace with your API domain
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ];

  return directives.join('; ');
}

/**
 * Security headers configuration
 * Returns recommended security headers for HTTP responses
 */
export function getSecurityHeaders(): Record<string, string> {
  return {
    'Content-Security-Policy': generateCSPHeader(),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-XSS-Protection': '1; mode=block',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=()'
  };
}

/**
 * Input validation middleware for Express/Node.js
 * Example usage in Express application
 */
export function createInputValidationMiddleware() {
  return (req: any, res: any, next: any) => {
    try {
      // Sanitize query parameters
      if (req.query) {
        for (const [key, value] of Object.entries(req.query)) {
          if (typeof value === 'string') {
            req.query[key] = sanitizeString(value);
          }
        }
      }

      // Sanitize body parameters
      if (req.body && typeof req.body === 'object') {
        for (const [key, value] of Object.entries(req.body)) {
          if (typeof value === 'string') {
            req.body[key] = sanitizeString(value);
          }
        }
      }

      // Add security headers
      const headers = getSecurityHeaders();
      for (const [key, value] of Object.entries(headers)) {
        res.setHeader(key, value);
      }

      next();
    } catch (error) {
      console.error('[Security] Input validation failed:', error);
      res.status(400).json({
        error: 'Invalid input',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  };
}

// Export rate limiter instance
export const rateLimiter = new RateLimiter();

// Export all sanitization functions
export const InputSanitizer = {
  sanitizeString,
  sanitizeElementId,
  sanitizeUrl,
  sanitizeToken,
  sanitizeEmail,
  sanitizeNumber,
  sanitizeJson,
  sanitizeFilePath,
  generateCSPHeader,
  getSecurityHeaders,
  createInputValidationMiddleware,
  rateLimiter
};

export default InputSanitizer;
