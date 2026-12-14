import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import * as QRCode from 'qrcode';
import { Subscription, interval, firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class PaymentQrService {
  // ── UPI Merchant config — now sourced from environment (not hardcoded) ──────
  private readonly MERCHANT_UPI_ID = environment.merchantUpiId;
  private readonly MERCHANT_NAME = environment.merchantName;

  // ── Backend payment proxy URL — now sourced from environment ────────────────
  // DEV: Set environment.paymentBackendUrl in environment.ts (ngrok or local server)
  // PROD: Set environment.paymentBackendUrl in environment.prod.ts (real domain)
  private readonly backendBaseUrl = environment.paymentBackendUrl;
  private pollingSub: Subscription | null = null;

  // Shared header to bypass ngrok browser-warning interstitial on all backend HTTP calls
  private readonly ngrokHeaders = new HttpHeaders({ 'ngrok-skip-browser-warning': 'true' });

  constructor(private http: HttpClient) {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  }

  /**
   * Registers a pending payment on the backend.
   */
  registerPendingPayment(orderId: string | number, amount: number): Promise<any> {
    return firstValueFrom(
      this.http.post(`${this.backendBaseUrl}/api/payment/register-pending/${orderId}?amount=${amount}`, {}, { headers: this.ngrokHeaders })
    );
  }

  /**
   * Starts status polling for a specific orderId every 2 seconds.
   * Invokes the successCallback when status becomes "SUCCESS".
   */
  startStatusPolling(orderId: number | string, successCallback: () => void): void {
    this.stopStatusPolling();

    const statusUrl = `${this.backendBaseUrl}/api/payment/status/${orderId}`;
    this.pollingSub = interval(2000).subscribe(() => {
      this.http.get<{ orderId: any; status: string }>(statusUrl, { headers: this.ngrokHeaders }).subscribe({
        next: (response) => {
          console.log(`Polling payment status for order ${orderId}:`, response);
          if (response && response.status === 'SUCCESS') {
            this.stopStatusPolling();
            successCallback();
          }
        },
        error: (err) => {
          console.error(`Error polling payment status for order ${orderId}:`, err);
        }
      });
    });
  }

  /**
   * Stops/clears the active polling subscription.
   */
  stopStatusPolling(): void {
    if (this.pollingSub) {
      this.pollingSub.unsubscribe();
      this.pollingSub = null;
      console.log('Payment status polling stopped.');
    }
  }

  /**
   * Generates a base64 QR code image Data URL from the link.
   */
  async generateQrCode(link: string): Promise<string> {
    try {
      const dataUrl = await QRCode.toDataURL(link, {
        width: 256,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#ffffff'
        }
      });
      return dataUrl;
    } catch (err) {
      console.error('Error generating QR code:', err);
      throw err;
    }
  }

  /**
   * Generates the real UPI payment link and returns its QR code data URL.
   * Can accept dynamic upiId and merchantName from caller settings.
   */
  async generateRealUpiQr(
    amount: number,
    orderId: string | number,
    table: string,
    customUpiId?: string,
    customMerchantName?: string
  ): Promise<string> {
    const upi = customUpiId || this.MERCHANT_UPI_ID;
    const name = customMerchantName || this.MERCHANT_NAME;
    const link = `upi://pay?pa=${upi}&pn=${encodeURIComponent(name)}&am=${amount}&cu=INR&tn=${encodeURIComponent('Order ' + orderId + ' Table ' + table)}`;
    return this.generateQrCode(link);
  }

  /**
   * Speaks the amount out loud in Indian English accent using native Web Speech API.
   */
  /*speakAmount(amount: number): void {
    try {
      if ('speechSynthesis' in window) {
        // Cancel any ongoing speech first
        window.speechSynthesis.cancel();

        const msgText = ` ${amount} Received`;
        const utterance = new SpeechSynthesisUtterance(msgText);
        utterance.lang = 'en-IN';
        utterance.rate = 0.9;
        utterance.pitch = 1.0;

        window.speechSynthesis.speak(utterance);
        console.log('Spoken amount announcement:', msgText);
      } else {
        console.warn('Speech synthesis is not supported in this browser.');
      }
    } catch (err) {
      console.error('Error during speech synthesis play:', err);
    }
  }*/

  // Speaks the amount out loud in Indian tamil accent using native Web Speech API.
  speakAmount(amount: number): void {
    try {
      if ('speechSynthesis' in window) {
        // Cancel any ongoing speech first
        window.speechSynthesis.cancel();

        const msgText = ` ${amount} ரூபாய் பெறப்பட்டது`;
        const utterance = new SpeechSynthesisUtterance(msgText);
        utterance.lang = 'ta-IN';
        utterance.rate = 0.9;
        utterance.pitch = 1.0;

        window.speechSynthesis.speak(utterance);
        console.log('Spoken amount announcement:', msgText);
      } else {
        console.warn('Speech synthesis is not supported in this browser.');
      }
    } catch (err) {
      console.error('Error during speech synthesis play:', err);
    }
  }


  /**
   * Calls POST /api/receipt/create and generates a base64 QR code from the returned view link.
   */
  async generateReceiptQr(payload: {
    CompanyName: string;
    Address: string;
    BranchCode: string;
    CustomerName: string;
    TableName: string;
    Items: Array<{ Name: string; Qty: number; Price: number }>;
    SubTotal: number;
    GstAmount: number;
    GrandTotal: number;
  }): Promise<{ token: string; qrDataUrl: string }> {
    try {
      const res = await firstValueFrom(
        this.http.post<{ token: string }>(`${this.backendBaseUrl}/api/receipt/create`, payload, { headers: this.ngrokHeaders })
      );

      if (!res || !res.token) {
        throw new Error('Failed to retrieve token from receipt creation API');
      }

      const token = res.token;
      const viewLink = `${this.backendBaseUrl}/receipt/view/${token}`;
      const qrDataUrl = await this.generateQrCode(viewLink);
      return { token, qrDataUrl };
    } catch (err) {
      console.warn('Backend receipt creation API unavailable/failed, generating local fallback QR code:', err);
      // Fallback: Generate local QR code data URL so receipt modal ALWAYS renders QR code offline
      const fallbackData = `RECEIPT: ${payload.CompanyName} | Cust: ${payload.CustomerName} | Total: ₹${payload.GrandTotal.toFixed(2)}`;
      const qrDataUrl = await this.generateQrCode(fallbackData);
      return { token: 'OFFLINE_LOCAL', qrDataUrl };
    }
  }
}
