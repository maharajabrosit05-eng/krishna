import { Routes } from '@angular/router';
import { ControlPanelComponent } from './control-panel.component';

export const routes: Routes = [
  {
    path: '',
    component: ControlPanelComponent,
    data: {
      title: 'Control Panel'
    }
  }
];
