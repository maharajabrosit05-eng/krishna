import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { KdsDisplayService } from './kds-display.service';
import { KitchenService } from '../../masters/kitchen/kitchen.service';
import { KdsOrder } from './models/kds-item.model';
import { BranchSettingsService } from '../branch-settings.service';
import * as signalR from '@microsoft/signalr';

@Component({
  selector: 'app-kds-display',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './kds-display.component.html',
  styleUrls: ['./kds-display.component.scss']
})
export class KdsDisplayComponent implements OnInit, OnDestroy {
  public orders: any[] = [];
  public kitchenCode: string = 'K01';
  public kitchenList: any[] = [];
  public loading = false;
  public connectionState = 'Disconnected';
  public targetPrepMinutes = 3; // Adjust this value to set target cooking time (in minutes)
  public kdsSoundAlert = true;
  public warningMinutes = 0.5; // Yellow warning when remaining time < 2.5 mins (30s elapsed)
  public dangerMinutes = 1.0;  // Red overtime when remaining time < 2.0 mins (60s elapsed)

  private hubConnection?: signalR.HubConnection;
  private timerInterval?: any;
  private subscriptions = new Subscription();
  private reportedDelays = new Set<string>();

  constructor(
    private kdsService: KdsDisplayService,
    private kitchenService: KitchenService,
    private settingsService: BranchSettingsService,
    private route: ActivatedRoute,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    // 0. Fetch Display & UI settings for KDS preferences (Sound Alert, Warnings thresholds)
    const sessionData = JSON.parse(localStorage.getItem('Login_Details') || '{}');
    const branchCode = sessionData?.Branch_Code || '';
    if (branchCode) {
      this.subscriptions.add(
        this.settingsService.getSettings(branchCode, 'DISPLAY').subscribe({
          next: (res) => {
            if (res) {
              // Override with hardcoded thresholds for the 3-minute prep / 2-minute overtime remaining flow
              this.warningMinutes = 0.5;
              this.dangerMinutes = 1.0;
            }
          },
          error: (err) => {
            console.error('KDS: Error fetching DISPLAY settings', err);
          }
        })
      );
      this.kdsSoundAlert = true;
    }

    // 1. Resolve kitchen code from route query parameters if available
    const routeParam = this.route.snapshot.queryParams['kitchenCode'] || this.route.snapshot.queryParams['kitchen'];
    if (routeParam) {
      this.kitchenCode = routeParam.trim();
    }

    // 2. Fetch all kitchens to populate the Monitor Section selection dropdown
    this.loadKitchens();

    // 3. Load initial pending orders list
    this.loadActiveOrders();

    // 4. Initialize real-time SignalR connection
    this.initSignalR();

    // 5. Setup timer interval to refresh KOT countdown timers every second
    this.timerInterval = setInterval(() => {
      this.checkForDelayedOrders();
      this.cdr.detectChanges();
    }, 1000); // refresh every 1 second
  }

  ngOnDestroy() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
    }
    this.subscriptions.unsubscribe();
    this.disconnectHub();
  }

  public onKitchenChange() {
    this.loading = true;
    this.orders = [];
    this.cdr.detectChanges();

    // Reload active list
    this.loadActiveOrders();

    // Re-join SignalR hub group for the newly selected kitchenCode
    if (this.hubConnection && this.connectionState === 'Connected') {
      this.hubConnection.invoke('JoinKitchenGroup', this.kitchenCode)
        .then(() => {
          console.log(`Successfully joined SignalR group for kitchen code: ${this.kitchenCode}`);
        })
        .catch(err => {
          console.error(`Error joining SignalR group: ${err}`);
        });
    }
  }

  public getVal(obj: any, key: string, defaultValue: any = ''): any {
    if (!obj) return defaultValue;
    const lowerKey = key.toLowerCase();
    const foundKey = Object.keys(obj).find(k => k.toLowerCase() === lowerKey);
    return foundKey ? obj[foundKey] : defaultValue;
  }

  public getCleanToken(token: string): string {
    if (!token) return '';
    // Removes date segment (like _20260808_) to render clean IDs like KOT_B00001_0027
    return token.replace(/_\d{8}_/, '_');
  }

  public trackByOrderNo(index: number, order: any): string {
    return order ? (order.kotNo || order.KOTNo || order.kot_no || index.toString()) : index.toString();
  }

  public getRemainingSeconds(createdOn: any): number {
    const targetSeconds = this.targetPrepMinutes * 60;
    if (!createdOn) return targetSeconds;
    const created = new Date(createdOn);
    const elapsedSeconds = Math.floor((new Date().getTime() - created.getTime()) / 1000);
    return targetSeconds - elapsedSeconds;
  }

  public getCountdownString(createdOn: any): string {
    const remaining = this.getRemainingSeconds(createdOn);
    const isOverdue = remaining < 0;
    const absRemaining = Math.abs(remaining);
    const mins = Math.floor(absRemaining / 60);
    const secs = absRemaining % 60;
    const formattedMins = mins.toString().padStart(2, '0');
    const formattedSecs = secs.toString().padStart(2, '0');
    return `${isOverdue ? '-' : ''}${formattedMins}:${formattedSecs}`;
  }

  public getTimerColorClass(createdOn: any): string {
    if (!createdOn) return 'bg-success';
    const elapsedMins = (new Date().getTime() - new Date(createdOn).getTime()) / 60000;
    if (elapsedMins >= this.dangerMinutes) {
      return 'bg-danger';
    } else if (elapsedMins >= this.warningMinutes) {
      return 'bg-warning';
    } else {
      return 'bg-success';
    }
  }

  public getCardBorderClass(createdOn: any): string {
    if (!createdOn) return 'kds-card--normal';
    const elapsedMins = (new Date().getTime() - new Date(createdOn).getTime()) / 60000;
    if (elapsedMins >= this.dangerMinutes) {
      return 'kds-card--danger';
    } else if (elapsedMins >= this.warningMinutes) {
      return 'kds-card--warning';
    } else {
      return 'kds-card--normal';
    }
  }

  public markCompleted(kotNo: string) {
    this.kdsService.completeKDSOrder(kotNo, this.kitchenCode).subscribe({
      next: (res: any) => {
        if (res?.status) {
          // Remove the completed KOT order card from the view list
          this.orders = this.orders.filter(o => this.getVal(o, 'kotNo') !== kotNo);
          const key = `${kotNo}_${this.kitchenCode}`;
          this.reportedDelays.delete(key);
          this.playBeepSound(600, 100); // Play crisp success sound
          this.cdr.detectChanges();
        }
      },
      error: (err) => {
        console.error('Error completing KDS order:', err);
      }
    });
  }

  private loadKitchens() {
    this.kitchenService.getKitchens().subscribe({
      next: (res: any) => {
        this.kitchenList = res?.data || [];
        // Default to first kitchen in list if list is not empty and no query param was resolved
        if (this.kitchenList.length > 0 && !this.route.snapshot.queryParams['kitchenCode'] && !this.route.snapshot.queryParams['kitchen']) {
          this.kitchenCode = this.kitchenList[0].Kitchen_Code;
          this.loadActiveOrders(); // reload with actual resolved default
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error fetching kitchens list:', err);
      }
    });
  }

  private loadActiveOrders() {
    this.loading = true;
    this.kdsService.getPendingOrders(this.kitchenCode)
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (res: any) => {
          this.orders = res?.data || [];
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Error loading active orders:', err);
        }
      });
  }

  private initSignalR() {
    try {
      this.hubConnection = this.kdsService.createHubConnection();
      this.connectionState = 'Connecting';

      // Setup connection status listeners
      this.hubConnection.onclose(() => {
        this.connectionState = 'Disconnected';
        this.cdr.detectChanges();
      });

      this.hubConnection.onreconnecting(() => {
        this.connectionState = 'Reconnecting';
        this.cdr.detectChanges();
      });

      this.hubConnection.onreconnected(() => {
        this.connectionState = 'Connected';
        this.cdr.detectChanges();
        // Re-join groups
        this.hubConnection?.invoke('JoinKitchenGroup', this.kitchenCode);
      });

      // Handle real-time KOT Order broadcasts
      this.hubConnection.on('NewOrderReceived', (order: any) => {
        const items = this.getVal(order, 'items', []);
        if (order && items.length > 0) {
          const match = items.some((i: any) => {
            const kCode = this.getVal(i, 'kitchenCode');
            return kCode.toLowerCase().trim() === this.kitchenCode.toLowerCase().trim();
          });
          if (match) {
            // Push new order card to top
            this.orders.unshift(order);
            this.playBeepSound(800, 150); // Play new order alarm alert
            this.cdr.detectChanges();
          }
        }
      });

      // Connect
      this.hubConnection.start()
        .then(() => {
          this.connectionState = 'Connected';
          this.cdr.detectChanges();
          this.hubConnection?.invoke('JoinKitchenGroup', this.kitchenCode);
        })
        .catch(err => {
          this.connectionState = 'Disconnected';
          console.error('SignalR Hub Connection error:', err);
          this.cdr.detectChanges();
        });

    } catch (e) {
      console.error('Failed to initialize SignalR Hub connection:', e);
      this.connectionState = 'Disconnected';
    }
  }

  private disconnectHub() {
    if (this.hubConnection) {
      this.hubConnection.stop()
        .then(() => console.log('SignalR connection stopped.'))
        .catch(err => console.error('Error stopping SignalR connection:', err));
    }
  }

  private checkForDelayedOrders() {
    if (!this.orders || this.orders.length === 0) return;

    this.orders.forEach(order => {
      const kotNo = this.getVal(order, 'kotNo');
      if (!kotNo) return;

      const elapsedMins = (new Date().getTime() - new Date(this.getVal(order, 'createdOn')).getTime()) / 60000;

      let targetLevel = 0;
      if (elapsedMins >= this.dangerMinutes) {
        targetLevel = 2; // Red Overtime
      } else if (elapsedMins >= this.warningMinutes) {
        targetLevel = 1; // Yellow Warning
      }

      const currentLevel = parseInt(this.getVal(order, 'overTime', '0'), 10) || 0;
      if (targetLevel > currentLevel) {
        // Play sound immediately on delay transition
        if (targetLevel === 2) {
          this.playBeepSound(800, 200); // Danger / Red Overtime alert
        } else if (targetLevel === 1) {
          this.playBeepSound(800, 100); // Warning / Yellow alert
        }

        // Prevent duplicate updates immediately on local object property
        order.overTime = targetLevel;
        order.OverTime = targetLevel;

        this.kdsService.updateKDSOverTime(kotNo, this.kitchenCode, targetLevel).subscribe({
          next: (res) => {
            if (res?.status) {
              console.log(`KDS: Successfully saved delay status level ${targetLevel} in DB for KOT ${kotNo}.`);
            }
          },
          error: (err) => {
            console.error(`KDS: Error saving delay status in DB for KOT ${kotNo}:`, err);
            // Revert on error to allow retry
            order.overTime = currentLevel;
            order.OverTime = currentLevel;
          }
        });
      }

      // SignalR delay warning trigger for POS Header notifications (fires at Red level 2)
      if (targetLevel === 2) {
        const key = `${kotNo}_${this.kitchenCode}`;
        if (!this.reportedDelays.has(key)) {
          this.reportedDelays.add(key);
          const items = this.getVal(order, 'items', []);
          const itemNames = items.map((i: any) => this.getVal(i, 'productName')).join(', ');
          const kitchenName = items[0] ? this.getVal(items[0], 'kitchenName') : 'Kitchen';

          if (this.connectionState === 'Connected' && this.hubConnection) {
            this.hubConnection.invoke('BroadcastKOTDelayAlert', kotNo, this.kitchenCode, kitchenName, itemNames)
              .then(() => console.log(`KDS: Broadcasted delayed KOT ${kotNo} alert to POS.`))
              .catch(err => {
                console.error(`KDS: Error broadcasting delay alert for ${kotNo}:`, err);
                this.reportedDelays.delete(key);
              });
          }
        }
      }
    });
  }

  // Synthesize sound via Web Audio API (oscillator) - 100% self-contained and failsafe
  private playBeepSound(frequency: number, durationMs: number) {
    if (!this.kdsSoundAlert) return;

    if (frequency === 600) {
      const audio = new Audio('assets/sounds/success.mp3');
      audio.play().catch(err => {
        console.log('No success.mp3 custom alert in assets, playing synthesized beep...');
        this.playSynthesizedBeep(frequency, durationMs);
      });
      return;
    }

    if (frequency === 800) {
      const audio = new Audio('assets/sounds/kds_overtime.mp3');
      audio.play().catch(err => {
        console.log('No kds_overtime.mp3 custom alert in assets, playing synthesized beep...');
        this.playSynthesizedBeep(frequency, durationMs);
      });
      return;
    }

    this.playSynthesizedBeep(frequency, durationMs);
  }

  private playSynthesizedBeep(frequency: number, durationMs: number) {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, audioCtx.currentTime);
      gainNode.gain.setValueAtTime(0.08, audioCtx.currentTime); // keep volume subtle

      oscillator.start();
      setTimeout(() => {
        oscillator.stop();
        audioCtx.close();
      }, durationMs);
    } catch (e) {
      console.warn('AudioContext failed to execute oscillator sound:', e);
    }
  }
}
