// AWS AppConfig Integration for Dynamic Configuration in ECS Fargate
// This service fetches runtime configuration from AWS AppConfig, enabling
// configuration changes without image rebuilds or task restarts
// FIXED: Added type-safe environment validation with fail-fast behavior

import { getValidatedEnvironment, type ValidatedEnvironment } from './env-validator';

interface AppConfig {
  apiUrl: string;
  apiKey?: string;
  featureFlags?: Record<string, boolean>;
}

class ConfigService {
  private config: AppConfig | null = null;
  private configPromise: Promise<AppConfig> | null = null;
  private validatedEnv: ValidatedEnvironment;

  constructor() {
    // Validate environment at service initialization (fail-fast on missing config)
    this.validatedEnv = getValidatedEnvironment();
  }

  /**
   * Fetches configuration from AWS AppConfig via environment variables
   * In ECS Fargate, these are injected by the task definition
   */
  async getConfig(): Promise<AppConfig> {
    if (this.config) {
      return this.config;
    }

    if (this.configPromise) {
      return this.configPromise;
    }

    this.configPromise = this.fetchConfig();
    this.config = await this.configPromise;
    return this.config;
  }

  private async fetchConfig(): Promise<AppConfig> {
    // Use validated environment variables (already checked at startup)
    const { useAppConfig, appConfigEndpoint, appConfigApplication, appConfigEnvironment, appConfigProfile, apiUrl, apiKey } = this.validatedEnv;

    // If AppConfig is configured, fetch from AWS AppConfig
    if (useAppConfig && appConfigEndpoint && appConfigApplication && appConfigEnvironment && appConfigProfile) {
      try {
        const configUrl = `${appConfigEndpoint}/applications/${appConfigApplication}/environments/${appConfigEnvironment}/configurations/${appConfigProfile}`;
        const response = await fetch(configUrl, {
          headers: {
            'Content-Type': 'application/json'
          }
        });

        if (response.ok) {
          const config = await response.json();
          return config as AppConfig;
        }
      } catch (error) {
        console.warn('Failed to fetch from AWS AppConfig, falling back to environment variables', error);
      }
    }

    // Fallback to validated environment variables
    return {
      apiUrl: apiUrl || 'http://localhost:8080/api',
      apiKey: apiKey,
      featureFlags: {}
    };
  }

  /**
   * Get API URL from runtime configuration
   */
  async getApiUrl(): Promise<string> {
    const config = await this.getConfig();
    return config.apiUrl;
  }

  /**
   * Get API Key from runtime configuration
   */
  async getApiKey(): Promise<string | undefined> {
    const config = await this.getConfig();
    return config.apiKey;
  }

  /**
   * Check feature flag status from runtime configuration
   */
  async isFeatureEnabled(featureName: string): Promise<boolean> {
    const config = await this.getConfig();
    return config.featureFlags?.[featureName] ?? false;
  }

  /**
   * Clear cached configuration (useful for testing or forced refresh)
   */
  clearCache(): void {
    this.config = null;
    this.configPromise = null;
  }
}

// Singleton instance
export const configService = new ConfigService();

// Export for testing
export { ConfigService, AppConfig };
