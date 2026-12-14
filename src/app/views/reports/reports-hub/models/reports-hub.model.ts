import { SafeHtml } from '@angular/platform-browser';

export interface ReportItem {
  id: string;
  name: string;
  description: string;
  category: string;
  active: boolean;
  iconName?: string;
  icon?: SafeHtml;
  searchKeywords?: string;
}

export interface ReportSection {
  number: number;
  title: string;
  subtitle: string;
  code: string;
  categoryTag: string;
  color?: string;
  gradient?: string;
  headerIcon?: SafeHtml;
  items: ReportItem[];
}

export interface ReportCategoryTab {
  tag: string;
  label: string;
}
