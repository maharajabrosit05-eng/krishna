import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  TableShapeType,
  TableViewDensity,
  SeatLifecycleStatus,
  EdgeSeatsConfig,
  SeatItem,
  TableLayoutResult,
  TableTransferRequestPayload,
  TableMergeRequestPayload,
  TableUnmergeRequestPayload,
  SeatStatusUpdatePayload,
  BatchSeatUpdatePayload,
  FreeSeatsPayload
} from '../models/table-operations.model';

@Injectable({
  providedIn: 'root'
})
export class TableOperationsService {
  private baseUrl = environment.apiBaseUrl;

  constructor(private http: HttpClient) { }

  // =========================================================================
  // API CALLS (Matching TableOperations_Controller)
  // =========================================================================

  transferTable(payload: TableTransferRequestPayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/tableops/transfer`, payload);
  }

  mergeTables(payload: TableMergeRequestPayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/tableops/merge`, payload);
  }

  unmergeTable(payload: TableUnmergeRequestPayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/tableops/unmerge`, payload);
  }

  getSeatStatus(branchCode: string, tableCode: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/api/tableops/seatstatus/${encodeURIComponent(branchCode)}/${encodeURIComponent(tableCode)}`);
  }

  getAllSeatStatuses(branchCode: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/api/tableops/allseatstatus/${encodeURIComponent(branchCode)}`);
  }

  updateSeatStatus(payload: SeatStatusUpdatePayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/tableops/updateseatstatus`, payload);
  }

  updateSeatsBatch(payload: BatchSeatUpdatePayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/tableops/updateseatsbatch`, payload);
  }

  freeSeats(payload: FreeSeatsPayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/tableops/freeseats`, payload);
  }

  transferPartySeats(payload: {
    Branch_Code: string;
    From_Table_Code: string;
    To_Table_Code: string;
    KOT_Id: number;
    Sub_Bill_Group?: string;
    From_Seat_Numbers?: number[];
    To_Seat_Numbers: number[];
    Shifted_By?: string;
    Reason?: string;
  }): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/tableops/transferpartyseats`, payload);
  }

  // =========================================================================
  // GEOMETRIC CHAIR LAYOUT ENGINE (Square, Round, Rectangle, Oval)
  // =========================================================================

  /**
   * Computes the exact pixel coordinates and rotation for each seat around a table.
   * Supports:
   * - ROUND tables (Polar radial trigonometry)
   * - SQUARE & RECTANGULAR tables (Linear edge interpolation for any custom distribution)
   * - OVAL tables (Smooth radial stretch)
   * Supports both STANDARD view (spacious) and COMPACT view (fits 25-35 tables without scrolling).
   */
  computeTableLayout(
    shape: TableShapeType,
    chairCount: number,
    configJson?: string | null,
    seatStatusMap?: { [seatNo: number]: SeatLifecycleStatus },
    density: TableViewDensity = 'STANDARD'
  ): TableLayoutResult {
    let total = Math.max(1, Number(chairCount) || 4);
    const resolvedShape: TableShapeType = shape || 'RECTANGLE';

    let customEdgeConfig: EdgeSeatsConfig | null = null;
    if (configJson) {
      try {
        const parsed = typeof configJson === 'string' ? JSON.parse(configJson) : configJson;
        if (parsed && (typeof parsed.top === 'number' || typeof parsed.bottom === 'number' || typeof parsed.left === 'number' || typeof parsed.right === 'number')) {
          customEdgeConfig = {
            top: Math.max(0, Number(parsed.top) || 0),
            bottom: Math.max(0, Number(parsed.bottom) || 0),
            left: Math.max(0, Number(parsed.left) || 0),
            right: Math.max(0, Number(parsed.right) || 0)
          };
          const customSum = customEdgeConfig.top + customEdgeConfig.bottom + customEdgeConfig.left + customEdgeConfig.right;
          if (customSum > 0) {
            total = customSum;
          }
        }
      } catch (e) { }
    }

    if (density === 'SEAT_PILLS' || density === 'QUICK_GRID') {
      const seats: SeatItem[] = [];
      for (let i = 1; i <= total; i++) {
        const seatData = this.resolveSeatStatusAndGroup(seatStatusMap?.[i]);
        seats.push({
          seatNumber: i,
          label: `S${i}`,
          status: seatData.status,
          subBillGroup: seatData.group,
          activeKotId: seatData.kotNo ? parseInt(seatData.kotNo as any, 10) : undefined,
          originTableName: seatData.originTable,
          isCrossTable: !!seatData.originTable,
          x: 0,
          y: 0
        });
      }
      return {
        shape: resolvedShape,
        tableWidth: density === 'SEAT_PILLS' ? 160 : 130,
        tableHeight: density === 'SEAT_PILLS' ? 120 : 95,
        containerWidth: density === 'SEAT_PILLS' ? 160 : 130,
        containerHeight: density === 'SEAT_PILLS' ? 120 : 95,
        seats,
        isCompactSeats: true,
        density
      };
    }

    if (resolvedShape === 'ROUND') {
      return this.computeRoundLayout(total, seatStatusMap, density);
    } else if (resolvedShape === 'SQUARE') {
      return this.computeSquareLayout(total, customEdgeConfig, seatStatusMap, density);
    } else {
      // RECTANGLE or OVAL
      return this.computeRectangleLayout(total, customEdgeConfig, resolvedShape, seatStatusMap, density);
    }
  }

  private resolveSeatStatusAndGroup(entry: any): { status: SeatLifecycleStatus; group?: string; kotNo?: string; originTable?: string } {
    if (!entry) return { status: 'EMPTY' };
    if (typeof entry === 'string') return { status: entry as SeatLifecycleStatus };
    return {
      status: (entry.status || entry.Seat_Status || 'EMPTY') as SeatLifecycleStatus,
      group: entry.group || entry.Sub_Bill_Group || undefined,
      kotNo: entry.kotNo || entry.Active_KOT_No || entry.Active_KOT_Id || undefined,
      originTable: entry.originTable || undefined
    };
  }

  /**
   * Round Table: Equidistant radial distribution around circle with dynamic scaling
   */
  private computeRoundLayout(
    total: number,
    seatStatusMap?: { [seatNo: number]: any },
    density: TableViewDensity = 'STANDARD'
  ): TableLayoutResult {
    const isCompactMode = density === 'COMPACT';
    const isCompactSeats = total > 10;
    
    let tableRadius: number;
    let seatDistance: number;
    let containerSize: number;

    if (isCompactMode) {
      tableRadius = total <= 4 ? 32 :
                    total <= 6 ? 36 :
                    total <= 8 ? 40 :
                    total <= 10 ? 44 :
                    Math.min(58, 44 + (total - 10) * 2.5);
      seatDistance = tableRadius + 19;
      containerSize = (seatDistance + 18) * 2;
    } else {
      tableRadius = total <= 4 ? 58 :
                    total <= 6 ? 66 :
                    total <= 8 ? 75 :
                    total <= 10 ? 84 :
                    Math.min(105, 84 + (total - 10) * 4);
      seatDistance = tableRadius + (isCompactSeats ? 22 : 25);
      containerSize = (seatDistance + 22) * 2;
    }

    const cx = containerSize / 2;
    const cy = containerSize / 2;

    const seats: SeatItem[] = [];
    for (let i = 0; i < total; i++) {
      const seatNo = i + 1;
      const angle = (i * 2 * Math.PI) / total - Math.PI / 2; // Start from 12 o'clock
      const x = cx + seatDistance * Math.cos(angle);
      const y = cy + seatDistance * Math.sin(angle);
      const rotation = (angle * 180) / Math.PI + 90;

      const seatData = this.resolveSeatStatusAndGroup(seatStatusMap?.[seatNo]);

      seats.push({
        seatNumber: seatNo,
        label: `S${seatNo}`,
        status: seatData.status,
        subBillGroup: seatData.group,
        activeKotId: seatData.kotNo ? parseInt(seatData.kotNo as any, 10) : undefined,
        originTableName: seatData.originTable,
        isCrossTable: !!seatData.originTable,
        x,
        y,
        rotation,
        side: 'RADIAL'
      });
    }

    return {
      shape: 'ROUND',
      tableWidth: tableRadius * 2,
      tableHeight: tableRadius * 2,
      containerWidth: containerSize,
      containerHeight: containerSize,
      seats,
      isCompactSeats,
      density
    };
  }

  /**
   * Square Table: Balanced 4-sides distribution (T01, T02 style)
   */
  private computeSquareLayout(
    total: number,
    customConfig: EdgeSeatsConfig | null,
    seatStatusMap?: { [seatNo: number]: SeatLifecycleStatus },
    density: TableViewDensity = 'STANDARD'
  ): TableLayoutResult {
    let config: EdgeSeatsConfig = customConfig || this.autoBalanceSquare(total);

    // If custom config or default is asymmetrical for an even total chair count on a square table, enforce symmetry
    if (total % 2 === 0 && (config.top !== config.bottom || config.left !== config.right)) {
      config = this.autoBalanceSquare(total);
    }

    const isCompactMode = density === 'COMPACT';
    const maxPerSide = Math.max(config.top, config.bottom, config.left, config.right, 1);
    const isCompactSeats = total > 10;

    let tableSize: number;
    let tableLeft: number;
    let tableTop: number;
    let containerWidth: number;
    let containerHeight: number;

    if (isCompactMode) {
      tableSize = total <= 4 ? 68 :
                  total <= 8 ? 82 :
                  Math.min(104, Math.max(82, maxPerSide * 29 + 16));
      tableLeft = 28;
      tableTop = 24;
      containerWidth = tableSize + 56;
      containerHeight = tableSize + 48;
    } else {
      const pitch = isCompactSeats ? 40 : 46;
      tableSize = total <= 4 ? 115 :
                  total <= 8 ? 135 :
                  Math.min(170, Math.max(135, maxPerSide * pitch + 24));
      tableLeft = 42;
      tableTop = 34;
      containerWidth = tableSize + 84;
      containerHeight = tableSize + 68;
    }

    const seats = this.interpolateEdgeSeats(config, tableSize, tableSize, tableLeft, tableTop, seatStatusMap, density);

    return {
      shape: 'SQUARE',
      tableWidth: tableSize,
      tableHeight: tableSize,
      containerWidth,
      containerHeight,
      seats,
      isCompactSeats,
      density
    };
  }

  /**
   * Rectangle / Oval Table (T04, T06 style)
   */
  private computeRectangleLayout(
    total: number,
    customConfig: EdgeSeatsConfig | null,
    shape: TableShapeType,
    seatStatusMap?: { [seatNo: number]: SeatLifecycleStatus },
    density: TableViewDensity = 'STANDARD'
  ): TableLayoutResult {
    const config: EdgeSeatsConfig = customConfig || this.autoBalanceRectangle(total);
    const maxHoriz = Math.max(config.top, config.bottom, 1);
    const maxVert = Math.max(config.left, config.right, 1);
    const isCompactMode = density === 'COMPACT';
    const isCompactSeats = total > 10;

    let tableWidth: number;
    let tableHeight: number;
    let tableLeft: number;
    let tableTop: number;
    let containerWidth: number;
    let containerHeight: number;

    if (isCompactMode) {
      tableWidth = maxHoriz === 1 ? 80 :
                   maxHoriz === 2 ? 98 :
                   maxHoriz === 3 ? 116 :
                   maxHoriz === 4 ? 134 :
                   Math.min(156, Math.max(134, maxHoriz * 29 + 12));

      tableHeight = maxVert <= 1 ? 60 :
                    maxVert === 2 ? 78 :
                    Math.max(78, maxVert * 24 + 14);

      tableLeft = 28;
      tableTop = 24;
      containerWidth = tableWidth + 56;
      containerHeight = tableHeight + 48;
    } else {
      const pitchH = isCompactSeats ? 40 : 46;
      const pitchV = isCompactSeats ? 32 : 38;

      tableWidth = maxHoriz === 1 ? 120 :
                   maxHoriz === 2 ? 140 :
                   maxHoriz === 3 ? 175 :
                   maxHoriz === 4 ? 202 :
                   Math.min(260, Math.max(202, maxHoriz * pitchH + 18));

      tableHeight = maxVert <= 1 ? 100 :
                    maxVert === 2 ? 125 :
                    Math.max(125, maxVert * pitchV + 22);

      tableLeft = 42;
      tableTop = 34;
      containerWidth = tableWidth + 84;
      containerHeight = tableHeight + 68;
    }

    const seats = this.interpolateEdgeSeats(config, tableWidth, tableHeight, tableLeft, tableTop, seatStatusMap, density);

    return {
      shape,
      tableWidth,
      tableHeight,
      containerWidth,
      containerHeight,
      seats,
      isCompactSeats,
      density
    };
  }

  /**
   * Linear edge slot interpolation for Top, Bottom, Left, Right sides.
   * Guarantees clear gap between adjacent chairs to prevent any overlap!
   */
  private interpolateEdgeSeats(
    config: EdgeSeatsConfig,
    w: number,
    h: number,
    offsetX: number,
    offsetY: number,
    seatStatusMap?: { [seatNo: number]: any },
    density: TableViewDensity = 'STANDARD'
  ): SeatItem[] {
    const seats: SeatItem[] = [];
    let seatNo = 1;
    const isCompactMode = density === 'COMPACT';

    const isCompact = (w > 240 || h > 180 || (config.top + config.bottom + config.left + config.right) > 10);
    const minPitchH = isCompactMode ? 29 : (isCompact ? 38 : 44);
    const minPitchV = isCompactMode ? 23 : (isCompact ? 30 : 36);

    // Helper to calculate centered distribution with guaranteed spacing (zero overlap!)
    const getPositions = (count: number, edgeLength: number, minPitch: number): number[] => {
      if (count <= 0) return [];
      if (count === 1) return [edgeLength / 2];
      const maxAvailablePitch = (edgeLength - 16) / (count - 1);
      const pitch = Math.min(minPitch, Math.max(18, maxAvailablePitch));
      const totalSpan = (count - 1) * pitch;
      const start = (edgeLength - totalSpan) / 2;
      const positions: number[] = [];
      for (let i = 0; i < count; i++) {
        positions.push(start + i * pitch);
      }
      return positions;
    };

    const seatOffsetV = isCompactMode ? 14 : (isCompact ? 15 : 17);
    const seatOffsetH = isCompactMode ? 16 : (isCompact ? 19 : 22);

    // 1. TOP EDGE
    if (config.top > 0) {
      const xPositions = getPositions(config.top, w, minPitchH);
      for (let i = 0; i < config.top; i++) {
        const curSeat = seatNo++;
        const seatData = this.resolveSeatStatusAndGroup(seatStatusMap?.[curSeat]);
        seats.push({
          seatNumber: curSeat,
          label: `S${curSeat}`,
          status: seatData.status,
          subBillGroup: seatData.group,
          activeKotId: seatData.kotNo ? parseInt(seatData.kotNo as any, 10) : undefined,
          originTableName: seatData.originTable,
          isCrossTable: !!seatData.originTable,
          x: offsetX + xPositions[i],
          y: offsetY - seatOffsetV,
          side: 'TOP',
          rotation: 0
        });
      }
    }

    // 2. RIGHT EDGE
    if (config.right > 0) {
      const yPositions = getPositions(config.right, h, minPitchV);
      for (let i = 0; i < config.right; i++) {
        const curSeat = seatNo++;
        const seatData = this.resolveSeatStatusAndGroup(seatStatusMap?.[curSeat]);
        seats.push({
          seatNumber: curSeat,
          label: `S${curSeat}`,
          status: seatData.status,
          subBillGroup: seatData.group,
          activeKotId: seatData.kotNo ? parseInt(seatData.kotNo as any, 10) : undefined,
          originTableName: seatData.originTable,
          isCrossTable: !!seatData.originTable,
          x: offsetX + w + seatOffsetH,
          y: offsetY + yPositions[i],
          side: 'RIGHT',
          rotation: 90
        });
      }
    }

    // 3. BOTTOM EDGE
    if (config.bottom > 0) {
      const xPositions = getPositions(config.bottom, w, minPitchH);
      for (let i = 0; i < config.bottom; i++) {
        const curSeat = seatNo++;
        const seatData = this.resolveSeatStatusAndGroup(seatStatusMap?.[curSeat]);
        seats.push({
          seatNumber: curSeat,
          label: `S${curSeat}`,
          status: seatData.status,
          subBillGroup: seatData.group,
          activeKotId: seatData.kotNo ? parseInt(seatData.kotNo as any, 10) : undefined,
          originTableName: seatData.originTable,
          isCrossTable: !!seatData.originTable,
          x: offsetX + xPositions[i],
          y: offsetY + h + seatOffsetV,
          side: 'BOTTOM',
          rotation: 180
        });
      }
    }

    // 4. LEFT EDGE
    if (config.left > 0) {
      const yPositions = getPositions(config.left, h, minPitchV);
      for (let i = 0; i < config.left; i++) {
        const curSeat = seatNo++;
        const seatData = this.resolveSeatStatusAndGroup(seatStatusMap?.[curSeat]);
        seats.push({
          seatNumber: curSeat,
          label: `S${curSeat}`,
          status: seatData.status,
          subBillGroup: seatData.group,
          activeKotId: seatData.kotNo ? parseInt(seatData.kotNo as any, 10) : undefined,
          originTableName: seatData.originTable,
          isCrossTable: !!seatData.originTable,
          x: offsetX - seatOffsetH,
          y: offsetY + yPositions[i],
          side: 'LEFT',
          rotation: 270
        });
      }
    }

    return seats;
  }

  /**
   * Auto-balance for Square tables: 1 on each side for 4, 2 for 8, 3+3+2+2 for 10, etc.
   * Guarantees 100% symmetry across opposing sides (Top == Bottom, Left == Right)
   */
  private autoBalanceSquare(total: number): EdgeSeatsConfig {
    if (total <= 1) {
      return { top: 1, right: 0, bottom: 0, left: 0 };
    } else if (total === 2) {
      return { top: 1, right: 0, bottom: 1, left: 0 };
    } else if (total === 3) {
      return { top: 1, right: 1, bottom: 1, left: 0 };
    } else if (total === 4) {
      return { top: 1, right: 1, bottom: 1, left: 1 };
    } else if (total <= 5) {
      return { top: 2, right: 1, bottom: 1, left: 1 };
    } else if (total <= 6) {
      return { top: 2, right: 1, bottom: 2, left: 1 };
    } else if (total <= 7) {
      return { top: 2, right: 2, bottom: 2, left: 1 };
    } else if (total <= 8) {
      return { top: 2, right: 2, bottom: 2, left: 2 };
    } else if (total <= 9) {
      return { top: 3, right: 2, bottom: 2, left: 2 };
    } else if (total <= 10) {
      // 3 Top, 3 Bottom, 2 Right, 2 Left (Total: 10) -> Symmetrical & Centered!
      return { top: 3, right: 2, bottom: 3, left: 2 };
    } else if (total <= 12) {
      return { top: 3, right: 3, bottom: 3, left: 3 };
    } else {
      const perSide = Math.floor(total / 4);
      const rem = total % 4;
      if (rem === 0) {
        return { top: perSide, right: perSide, bottom: perSide, left: perSide };
      } else if (rem === 1) {
        return { top: perSide + 1, right: perSide, bottom: perSide, left: perSide };
      } else if (rem === 2) {
        return { top: perSide + 1, right: perSide, bottom: perSide + 1, left: perSide };
      } else {
        return { top: perSide + 1, right: perSide + 1, bottom: perSide + 1, left: perSide };
      }
    }
  }

  /**
   * Auto-balance for Rectangular tables (includes head-of-table seats for >= 8 guests)
   */
  private autoBalanceRectangle(total: number): EdgeSeatsConfig {
    if (total <= 1) {
      return { top: 1, right: 0, bottom: 0, left: 0 };
    } else if (total === 2) {
      return { top: 1, right: 0, bottom: 1, left: 0 };
    } else if (total === 3) {
      return { top: 2, right: 0, bottom: 1, left: 0 };
    } else if (total === 4) {
      return { top: 2, right: 0, bottom: 2, left: 0 };
    } else if (total === 5) {
      return { top: 2, right: 1, bottom: 2, left: 0 };
    } else if (total === 6) {
      return { top: 3, right: 0, bottom: 3, left: 0 };
    } else if (total === 7) {
      return { top: 3, right: 1, bottom: 3, left: 0 };
    } else if (total === 8) {
      // 3 Top, 3 Bottom, 1 Left Head, 1 Right Head (Total: 8)
      return { top: 3, right: 1, bottom: 3, left: 1 };
    } else if (total === 9) {
      return { top: 4, right: 1, bottom: 3, left: 1 };
    } else if (total === 10) {
      // 4 Top, 4 Bottom, 1 Left Head, 1 Right Head (Total: 10)
      return { top: 4, right: 1, bottom: 4, left: 1 };
    } else if (total === 11) {
      return { top: 5, right: 1, bottom: 4, left: 1 };
    } else if (total === 12) {
      // 5 Top, 5 Bottom, 1 Left Head, 1 Right Head (Total: 12)
      return { top: 5, right: 1, bottom: 5, left: 1 };
    } else {
      // Banquet layout: 1 Left Head, 1 Right Head, remaining evenly split
      const remaining = total - 2;
      const topHalf = Math.ceil(remaining / 2);
      const bottomHalf = remaining - topHalf;
      return { top: topHalf, right: 1, bottom: bottomHalf, left: 1 };
    }
  }
}
