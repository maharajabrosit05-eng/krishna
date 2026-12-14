import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-inventory-layout',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './inventory-layout.component.html',
  styleUrls: ['./inventory-layout.component.scss']
})
export class InventoryLayoutComponent {}
