import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseCrudService } from '../../../shared/services/base-crud.service';
import { environment } from '../../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class BranchService extends BaseCrudService {
  constructor(http: HttpClient) {
    super(http, 'branch');
  }

  getBranches(): Observable<any> {
    return this.getEndpoint('BranchList');
  }

  getBranchByCode(branchCode: string): Observable<any> {
    return this.getEndpoint(`GetBranch/${branchCode}`);
  }

  createBranch(data: any): Observable<any> {
    return this.postEndpoint('AddBranch', data);
  }

  updateBranch(branchCode: string, data: any): Observable<any> {
    return this.postEndpoint(`UpdateBranch/${branchCode}`, data);
  }

  deactivateBranch(branch: any): Observable<any> {
    return this.postEndpoint(`UpdateBranch/${branch.Branch_Code}`, branch);
  }

  deleteBranch(branchCode: string): Observable<any> {
    return this.getEndpoint(`DeleteBranch/${branchCode}`);
  }

  getPincodeDetails(pincode: string): Observable<any> {
    return this.http.get(`https://api.postalpincode.in/pincode/${pincode}`);
  }

  getStateCode(stateName: string): Observable<any> {
    return this.http.get(`${environment.apiBaseUrl}/api/state/code/${encodeURIComponent(stateName)}`);
  }
}
