import { SafeHtml } from '@angular/platform-browser';

export interface SubcategoryCard {
  id: string;
  name: string;
  gradient: string;
  borderColor: string;
  icon: SafeHtml;
}

export interface RawSubcategoryCard {
  id: string;
  name: string;
  borderColor: string;
  gradient: string;
  svgPath: string;
}
