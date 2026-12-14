import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-masters-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet],
  templateUrl: './masters-layout.component.html',
  styleUrls: ['./masters-layout.component.scss']
})
export class MastersLayoutComponent {}
