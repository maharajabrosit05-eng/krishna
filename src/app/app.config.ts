import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { financialYearInterceptor } from './shared/interceptors/financial-year.interceptor';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  provideRouter,
  withEnabledBlockingInitialNavigation,
  withHashLocation,
  withInMemoryScrolling,
  withRouterConfig,
  withViewTransitions
} from '@angular/router';
import { IconSetService } from '@coreui/icons-angular';
import { routes } from './app.routes';
import { tenantInterceptor } from './shared/interceptors/tenant.interceptor';
import { httpErrorInterceptor } from './shared/interceptors/http-error.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes,
      withRouterConfig({
        onSameUrlNavigation: 'reload'
      }),
      withInMemoryScrolling({
        scrollPositionRestoration: 'top',
        anchorScrolling: 'enabled'
      }),
      withEnabledBlockingInitialNavigation(),
      withViewTransitions(),
      withHashLocation()
    ),
    // Interceptor order: tenantInterceptor adds OID/EID headers first,
    // financialYearInterceptor clamps fromDate/toDate to the selected FY (Apr 1 - Mar 31),
    // then httpErrorInterceptor catches any unhandled HTTP errors globally.
    provideHttpClient(withInterceptors([tenantInterceptor, financialYearInterceptor, httpErrorInterceptor])),
    IconSetService,
    provideAnimationsAsync()
  ]
};


