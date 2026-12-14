import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { ContainerComponent, ShadowOnScrollDirective } from '@coreui/angular';

import { DefaultHeaderComponent } from './';
import { ToastContainerComponent } from '../../shared/components/toast-container/toast-container.component';
import { AppSidebarComponent } from '../../shared/components/app-sidebar/app-sidebar.component';

@Component({
  selector: 'app-dashboard',
  templateUrl: './default-layout.component.html',
  styleUrls: ['./default-layout.component.scss'],
  imports: [
    // New DreamsPOS-style sidebar
    AppSidebarComponent,
    // Content area components (unchanged)
    ContainerComponent,
    DefaultHeaderComponent,
    RouterOutlet,
    ShadowOnScrollDirective,
    ToastContainerComponent
  ]
})
export class DefaultLayoutComponent {}
