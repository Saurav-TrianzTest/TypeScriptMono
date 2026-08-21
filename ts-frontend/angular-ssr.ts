import { Component, Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser, isPlatformServer } from '@angular/common';

// Angular Universal component with SSM Parameter Store SSR feature flags for ECS Fargate
@Component({ selector: 'app-root', template: '' })
export class AppComponent {
  private ssrEnabled: boolean = false;
  private platformType: string = 'unknown';

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {
    // Initialize SSR feature flags from environment (injected from AWS SSM Parameter Store in ECS Fargate)
    this.initializeSsrFeatureFlags();
  }

  private initializeSsrFeatureFlags(): void {
    // Type-safe platform detection with SSR feature flags
    if (isPlatformBrowser(this.platformId)) {
      this.platformType = 'browser';
      // Read SSR feature flag from environment variable (injected from SSM Parameter Store)
      this.ssrEnabled = (typeof window !== 'undefined' && 
                        (window as any).__SSR_ENABLED__ === 'true') || 
                        process.env['SSR_ENABLED'] === 'true';
    } else if (isPlatformServer(this.platformId)) {
      this.platformType = 'server';
      // Server-side SSR flag from environment (AWS SSM Parameter Store via ECS task definition)
      this.ssrEnabled = process.env['SSR_ENABLED'] === 'true' || 
                       process.env['AWS_SSM_SSR_ENABLED'] === 'true';
    }
  }

  ngOnInit(): void {
    // SSR-safe browser API access with type-safe platform guard and feature flag
    if (isPlatformBrowser(this.platformId) && this.ssrEnabled) {
      // Safe to access browser APIs only when platform is browser and SSR is enabled
      const width = window.innerWidth;
      console.log(`Browser width: ${width}, Platform: ${this.platformType}, SSR: ${this.ssrEnabled}`);
    } else if (isPlatformServer(this.platformId)) {
      // Server-side rendering logic with SSR feature flag
      console.log(`Server-side rendering, Platform: ${this.platformType}, SSR: ${this.ssrEnabled}`);
    }
  }
}
