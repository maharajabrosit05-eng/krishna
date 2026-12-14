import {
  Component, Input, Output, EventEmitter, ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { KOTStationRouting } from '../../models/print-studio.model';
import { PrintStudioService } from '../../services/print-studio.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-kot-routing-matrix',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './kot-routing-matrix.component.html',
  styleUrls: ['./kot-routing-matrix.component.scss']
})
export class KotRoutingMatrixComponent {
  @Input() stations: KOTStationRouting[] = [];
  @Input() printerList: string[] = [];
  @Input() isSaving = false;

  @Output() saveAll = new EventEmitter<void>();
  @Output() testStation = new EventEmitter<KOTStationRouting>();

  interfaceOptions: Array<'Ethernet' | 'Printer Driver' | 'Bluetooth'> = ['Ethernet', 'Printer Driver', 'Bluetooth'];
  paperWidthOptions: Array<'80mm' | '58mm'> = ['80mm', '58mm'];

  endCommandOptions = [
    { label: 'None', value: 'None' },
    { label: 'FullCut-1-GS;V;0', value: 'FullCut-1-GS;V;0' },
    { label: 'PartialCut-1-GS;V;1', value: 'PartialCut-1-GS;V;1' }
  ];

  drawerCommandOptions = [
    { label: 'None', value: 'None' },
    { label: 'Standard', value: 'Standard' }
  ];

  toggleExpand(targetStation: KOTStationRouting): void {
    const isCurrentlyExpanded = !!targetStation.isExpanded;
    // Accordion: Close all stations first
    this.stations.forEach(s => s.isExpanded = false);
    // Open target station only if it wasn't already expanded
    targetStation.isExpanded = !isCurrentlyExpanded;
  }

  onAutoCutChange(s: KOTStationRouting): void {
    if (s.autoCut) {
      if (!s.endCommand || s.endCommand === 'None') {
        s.endCommand = 'FullCut-1-GS;V;0';
      }
    } else {
      s.endCommand = 'None';
    }
  }

  onEndCommandChange(s: KOTStationRouting): void {
    if (s.endCommand && s.endCommand !== 'None') {
      s.autoCut = true;
    } else {
      s.autoCut = false;
    }
  }

  toggleStatus(s: KOTStationRouting): void {
    s.status = (s.status === 'A' || s.status === 'Active') ? 'D' : 'A';
  }

  onSaveAll()         { this.saveAll.emit(); }
  onTestStation(s: KOTStationRouting) { this.testStation.emit(s); }
  trackByCode(_: number, s: KOTStationRouting) { return s.kitchenCode; }
}
