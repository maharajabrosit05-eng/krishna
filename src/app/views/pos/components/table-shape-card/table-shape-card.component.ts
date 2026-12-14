import { Component, Input, Output, EventEmitter, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TableOperationsService } from '../../services/table-operations.service';
import { TableLayoutResult, SeatItem, TableShapeType, SeatLifecycleStatus, TableViewDensity } from '../../models/table-operations.model';

export interface ClusterTheme {
  primary: string;
  background: string;
  border: string;
  text: string;
  glow: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
}

const CLUSTER_THEMES: ClusterTheme[] = [
  {
    primary: '#7c3aed',     // Purple / Violet
    background: '#faf5ff',
    border: '#d8b4fe',
    text: '#5b21b6',
    glow: 'rgba(124, 58, 237, 0.28)',
    badgeBg: '#f3e8ff',
    badgeText: '#6b21a8',
    badgeBorder: '#d8b4fe'
  },
  {
    primary: '#0d9488',     // Teal
    background: '#f0fdfa',
    border: '#99f6e4',
    text: '#115e59',
    glow: 'rgba(13, 148, 136, 0.28)',
    badgeBg: '#ccfbf1',
    badgeText: '#0f766e',
    badgeBorder: '#99f6e4'
  },
  {
    primary: '#d97706',     // Amber / Warm Gold
    background: '#fffbeb',
    border: '#fde68a',
    text: '#92400e',
    glow: 'rgba(217, 119, 6, 0.28)',
    badgeBg: '#fef3c7',
    badgeText: '#92400e',
    badgeBorder: '#fde68a'
  },
  {
    primary: '#e11d48',     // Rose / Crimson
    background: '#fff1f2',
    border: '#fecdd3',
    text: '#9f1239',
    glow: 'rgba(225, 29, 72, 0.28)',
    badgeBg: '#ffe4e6',
    badgeText: '#be123c',
    badgeBorder: '#fecdd3'
  },
  {
    primary: '#2563eb',     // Royal Blue
    background: '#eff6ff',
    border: '#bfdbfe',
    text: '#1e40af',
    glow: 'rgba(37, 99, 235, 0.28)',
    badgeBg: '#dbeafe',
    badgeText: '#1d4ed8',
    badgeBorder: '#bfdbfe'
  },
  {
    primary: '#059669',     // Emerald Green
    background: '#ecfdf5',
    border: '#a7f3d0',
    text: '#065f46',
    glow: 'rgba(5, 150, 105, 0.28)',
    badgeBg: '#d1fae5',
    badgeText: '#047857',
    badgeBorder: '#a7f3d0'
  },
  {
    primary: '#c026d3',     // Fuchsia / Magenta
    background: '#fdf4ff',
    border: '#f5d0fe',
    text: '#86198f',
    glow: 'rgba(192, 38, 211, 0.28)',
    badgeBg: '#fae8ff',
    badgeText: '#a21caf',
    badgeBorder: '#f5d0fe'
  },
  {
    primary: '#ea580c',     // Tangerine Orange
    background: '#fff7ed',
    border: '#fed7aa',
    text: '#9a3412',
    glow: 'rgba(234, 88, 12, 0.28)',
    badgeBg: '#ffedd5',
    badgeText: '#c2410c',
    badgeBorder: '#fed7aa'
  }
];

@Component({
  selector: 'app-table-shape-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './table-shape-card.component.html',
  styleUrls: ['./table-shape-card.component.scss']
})
export class TableShapeCardComponent implements OnChanges {
  @Input() table: any;
  @Input() activeKot: any = null;
  @Input() isSelected: boolean = false;
  @Input() isDisabled: boolean = false;
  @Input() seatStatusMap: { [seatNo: number]: any } = {};
  @Input() floorTables: any[] = [];
  @Input() density: TableViewDensity = 'STANDARD';

  @Output() tableClick = new EventEmitter<any>();
  @Output() seatClick = new EventEmitter<{ table: any; seat: SeatItem }>();
  @Output() transferClick = new EventEmitter<any>();
  @Output() mergeClick = new EventEmitter<any>();
  @Output() unmergeClick = new EventEmitter<any>();
  @Output() detailsClick = new EventEmitter<any>();
  @Output() reorderClick = new EventEmitter<any>();
  @Output() checkoutClick = new EventEmitter<any>();

  layout: TableLayoutResult | null = null;

  constructor(private tableOpsService: TableOperationsService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['table'] || changes['activeKot'] || changes['seatStatusMap'] || changes['density']) {
      this.calculateLayout();
    }
  }

  private calculateLayout(): void {
    if (!this.table) return;

    const shape: TableShapeType = (this.table.Shape_Type || 'RECTANGLE').toUpperCase() as TableShapeType;
    const chairCount = parseInt(this.table.Chair, 10) || 4;

    const effectiveStatusMap: { [seatNo: number]: any } = { ...this.seatStatusMap };

    // Disjoint-Set Party Grouping:
    // Only default all seats to occupied IF an active KOT exists AND no specific individual seats have been assigned!
    const hasExplicitSeats = Object.keys(effectiveStatusMap).some(k => {
      const entry = effectiveStatusMap[Number(k)];
      return entry && entry.status !== 'EMPTY' && entry !== 'EMPTY';
    });
    if (this.activeKot && !hasExplicitSeats) {
      const kotStatus = (this.activeKot.Status || '').toUpperCase();
      const defaultStatus: SeatLifecycleStatus =
        kotStatus === 'CHECKOUT' ? 'BILL_REQUESTED' :
        kotStatus === 'KOT' ? 'SERVED' : 'OCCUPIED';

      for (let i = 1; i <= chairCount; i++) {
        effectiveStatusMap[i] = { status: defaultStatus, group: 'A' };
      }
    }

    this.layout = this.tableOpsService.computeTableLayout(
      shape,
      chairCount,
      this.table.Seats_Config_JSON,
      effectiveStatusMap,
      this.density
    );
  }

  onCardClick(): void {
    if (this.isDisabled) return;
    this.tableClick.emit(this.table);
  }

  onSeatItemClick(event: MouseEvent, seat: SeatItem): void {
    event.stopPropagation();
    this.seatClick.emit({ table: this.table, seat });
  }

  onActionClick(event: MouseEvent, type: 'DETAILS' | 'REORDER' | 'CHECKOUT' | 'TRANSFER' | 'MERGE' | 'UNMERGE'): void {
    event.stopPropagation();
    if (type === 'DETAILS') this.detailsClick.emit(this.table);
    if (type === 'REORDER') this.reorderClick.emit(this.table);
    if (type === 'CHECKOUT') this.checkoutClick.emit(this.table);
    if (type === 'TRANSFER') this.transferClick.emit(this.table);
    if (type === 'MERGE') this.mergeClick.emit(this.table);
    if (type === 'UNMERGE') this.unmergeClick.emit(this.table);
  }

  get isTableVirtuallyMerged(): boolean {
    const v = this.table?.Is_Virtual_Merged;
    if (v === null || v === undefined) return false;
    const str = String(v).trim().toLowerCase();
    return str === 'true' || str === '1';
  }

  get isChildTable(): boolean {
    return this.isTableVirtuallyMerged && !!this.table?.Merged_Parent_Code;
  }

  get isLeadTable(): boolean {
    if (this.table?.Merged_Parent_Code) return false;
    return (this.floorTables || []).some((t: any) => {
      const v = t?.Is_Virtual_Merged;
      const childMerged = v && (String(v).trim().toLowerCase() === 'true' || String(v).trim() === '1');
      return childMerged && t.Merged_Parent_Code === this.table?.Table_Code;
    });
  }

  get isMergedTable(): boolean {
    return this.isChildTable || this.isLeadTable;
  }

  get clusterLeadCode(): string | null {
    if (this.isChildTable) {
      return this.table?.Merged_Parent_Code || null;
    }
    if (this.isLeadTable) {
      return this.table?.Table_Code || null;
    }
    return null;
  }

  get clusterGroupNumber(): number {
    const leadCode = this.clusterLeadCode;
    if (!leadCode) return 0;

    // Collect all distinct lead codes across the floor, sorted for stability
    const distinctLeads = Array.from(new Set(
      (this.floorTables || [])
        .map((t: any) => {
          const v = t?.Is_Virtual_Merged;
          const isMerged = v && (String(v).trim().toLowerCase() === 'true' || String(v).trim() === '1');
          if (!isMerged) return null;
          return t.Merged_Parent_Code || t.Table_Code;
        })
        .filter((c: any) => !!c)
    )).sort();

    const idx = distinctLeads.indexOf(leadCode);
    return idx >= 0 ? idx + 1 : 1;
  }

  get clusterTheme(): ClusterTheme {
    const groupNum = this.clusterGroupNumber;
    if (groupNum <= 0) return CLUSTER_THEMES[0];

    // For groups 1 to 8: use handcrafted premium color themes
    if (groupNum <= CLUSTER_THEMES.length) {
      return CLUSTER_THEMES[groupNum - 1];
    }

    // For 9, 10, 50, 100+ merged groups:
    // Generate mathematically distinct, high-contrast, beautiful themes using the Golden Angle (137.5°)
    const hue = Math.round((groupNum * 137.508) % 360);
    return {
      primary: `hsl(${hue}, 72%, 46%)`,
      background: `hsl(${hue}, 65%, 98%)`,
      border: `hsl(${hue}, 55%, 82%)`,
      text: `hsl(${hue}, 80%, 26%)`,
      glow: `hsla(${hue}, 72%, 48%, 0.28)`,
      badgeBg: `hsl(${hue}, 70%, 93%)`,
      badgeText: `hsl(${hue}, 85%, 24%)`,
      badgeBorder: `hsl(${hue}, 55%, 80%)`
    };
  }

  get clusterMemberNames(): string {
    const leadCode = this.clusterLeadCode;
    if (!leadCode || !this.floorTables) return '';

    const members = this.floorTables.filter((t: any) => {
      const v = t?.Is_Virtual_Merged;
      const isMerged = v && (String(v).trim().toLowerCase() === 'true' || String(v).trim() === '1');
      return isMerged && (t.Table_Code === leadCode || t.Merged_Parent_Code === leadCode);
    });

    return members.map((m: any) => m.Table_Name || m.Table_Code).join(' + ');
  }

  get tableStatusClass(): string {
    const occCount = this.occupiedSeatCount;
    const total = parseInt(this.table?.Chair, 10) || 4;

    if (!this.activeKot && occCount === 0) {
      if (this.isChildTable) {
        return 'status--merged';
      }
      return 'status--available';
    }

    if (occCount > 0 && occCount < total) {
      return 'status--partially-occupied';
    }

    const st = (this.activeKot?.Status || '').toUpperCase();
    if (st === 'CHECKOUT') return 'status--checkout';
    if (st === 'KOT') return 'status--occupied';
    return 'status--occupied';
  }

  get occupiedSeatCount(): number {
    if (!this.layout?.seats) return 0;
    return this.layout.seats.filter(s => s.status !== 'EMPTY').length;
  }

  get parentTableName(): string {
    if (!this.table?.Merged_Parent_Code) return '';
    if (this.floorTables && this.floorTables.length > 0) {
      const p = this.floorTables.find((t: any) => t.Table_Code === this.table.Merged_Parent_Code);
      if (p) return p.Table_Name;
    }
    return this.table.Merged_Parent_Code;
  }

  getShortKotNo(orderNo: string | undefined): string {
    if (!orderNo) return '';
    const parts = orderNo.split('_');
    if (parts.length > 1) {
      const last = parts[parts.length - 1];
      const num = parseInt(last, 10);
      return !isNaN(num) ? `#${num}` : last;
    }
    return orderNo;
  }
}
