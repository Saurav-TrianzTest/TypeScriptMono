// AWS Cloud Map Service Discovery Integration for ECS Fargate
// Provides type-safe service URL resolution using AWS Cloud Map namespace
// Eliminates hardcoded service URLs by dynamically constructing URLs from service discovery

/**
 * Enum of available services in the Cloud Map namespace
 * This provides compile-time type safety for service names
 */
export enum ServiceName {
  API = 'api',
  AUTH = 'auth',
  USERS = 'users',
  ORDERS = 'orders',
  PAYMENTS = 'payments'
}

/**
 * Service endpoint configuration with literal types
 * Ensures type-safe endpoint references at compile time
 */
export type ServiceEndpoint = {
  readonly serviceName: ServiceName;
  readonly port: number;
  readonly protocol: 'http' | 'https';
  readonly path?: string;
};

/**
 * Type-safe service URL configuration
 * All URLs are constructed from typed configuration, not string literals
 */
export interface TypedServiceUrl {
  readonly url: string;
  readonly serviceName: ServiceName;
  readonly isDiscovered: boolean;
}

/**
 * AWS Cloud Map configuration from environment variables
 */
interface CloudMapConfig {
  readonly namespace: string;
  readonly region: string;
  readonly enabled: boolean;
}

/**
 * Service Discovery Factory for ECS Fargate
 * Constructs type-safe service URLs from AWS Cloud Map or environment variables
 */
class ServiceDiscoveryFactory {
  private cloudMapConfig: CloudMapConfig;
  private serviceCache: Map<ServiceName, TypedServiceUrl> = new Map();

  constructor() {
    this.cloudMapConfig = this.loadCloudMapConfig();
  }

  /**
   * Load Cloud Map configuration from environment variables
   */
  private loadCloudMapConfig(): CloudMapConfig {
    const namespace = process.env.AWS_CLOUD_MAP_NAMESPACE || '';
    const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
    const enabled = process.env.USE_CLOUD_MAP === 'true' && namespace !== '';

    if (enabled) {
      console.log('[ServiceDiscovery] AWS Cloud Map enabled', { namespace, region });
    } else {
      console.log('[ServiceDiscovery] Using environment variable fallback (Cloud Map disabled)');
    }

    return { namespace, region, enabled };
  }

  /**
   * Construct service URL from Cloud Map namespace
   * Format: <service-name>.<namespace>:<port>
   */
  private constructCloudMapUrl(endpoint: ServiceEndpoint): string {
    const { serviceName, port, protocol, path } = endpoint;
    const { namespace } = this.cloudMapConfig;
    
    // Cloud Map DNS format: <service-name>.<namespace>
    const host = `${serviceName}.${namespace}`;
    const basePath = path || '';
    
    return `${protocol}://${host}:${port}${basePath}`;
  }

  /**
   * Get service URL from environment variable fallback
   * Uses typed service name to construct environment variable key
   */
  private getEnvFallbackUrl(serviceName: ServiceName): string | undefined {
    // Convert service name to environment variable format
    // e.g., ServiceName.API -> API_SERVICE_URL
    const envKey = `${serviceName.toUpperCase()}_SERVICE_URL`;
    return process.env[envKey];
  }

  /**
   * Resolve service URL with type safety
   * Returns typed service URL object with discovery metadata
   * 
   * @param endpoint Service endpoint configuration with literal types
   * @returns TypedServiceUrl with resolved URL and metadata
   */
  public resolveServiceUrl(endpoint: ServiceEndpoint): TypedServiceUrl {
    const { serviceName } = endpoint;

    // Check cache first
    const cached = this.serviceCache.get(serviceName);
    if (cached) {
      return cached;
    }

    let url: string;
    let isDiscovered: boolean;

    if (this.cloudMapConfig.enabled) {
      // Use Cloud Map service discovery
      url = this.constructCloudMapUrl(endpoint);
      isDiscovered = true;
    } else {
      // Fallback to environment variables
      const envUrl = this.getEnvFallbackUrl(serviceName);
      if (envUrl) {
        url = envUrl;
        isDiscovered = false;
      } else {
        // Final fallback to localhost for development
        const { port, protocol, path } = endpoint;
        url = `${protocol}://localhost:${port}${path || ''}`;
        isDiscovered = false;
        console.warn(`[ServiceDiscovery] No URL found for ${serviceName}, using localhost fallback`);
      }
    }

    const typedUrl: TypedServiceUrl = {
      url,
      serviceName,
      isDiscovered
    };

    // Cache the resolved URL
    this.serviceCache.set(serviceName, typedUrl);

    return typedUrl;
  }

  /**
   * Clear service URL cache
   * Useful for testing or when service endpoints change
   */
  public clearCache(): void {
    this.serviceCache.clear();
  }

  /**
   * Get all cached service URLs
   */
  public getCachedServices(): ReadonlyMap<ServiceName, TypedServiceUrl> {
    return this.serviceCache;
  }
}

/**
 * Singleton service discovery factory instance
 */
export const serviceDiscovery = new ServiceDiscoveryFactory();

/**
 * Type-safe service URL resolver
 * Use this function to get service URLs with compile-time type checking
 * 
 * @example
 * const apiUrl = getServiceUrl({
 *   serviceName: ServiceName.API,
 *   port: 8080,
 *   protocol: 'https',
 *   path: '/api/v1'
 * });
 */
export function getServiceUrl(endpoint: ServiceEndpoint): TypedServiceUrl {
  return serviceDiscovery.resolveServiceUrl(endpoint);
}

/**
 * Convenience function to get API service URL
 * Provides default configuration for the main API service
 */
export function getApiServiceUrl(): TypedServiceUrl {
  return getServiceUrl({
    serviceName: ServiceName.API,
    port: 8080,
    protocol: 'https',
    path: '/api'
  });
}

/**
 * Convenience function to get Auth service URL
 */
export function getAuthServiceUrl(): TypedServiceUrl {
  return getServiceUrl({
    serviceName: ServiceName.AUTH,
    port: 8081,
    protocol: 'https',
    path: '/auth'
  });
}

// Export types for use in other modules
export type { TypedServiceUrl, ServiceEndpoint, CloudMapConfig };
export { ServiceDiscoveryFactory };
