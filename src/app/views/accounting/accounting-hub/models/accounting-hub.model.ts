export interface AccountingCardItem {
  id: string;
  name: string;
  description: string;
  url: string;
  badge?: string;
  badgeType?: 'active' | 'upcoming';
  active: boolean;
  searchKeywords?: string;
}

export interface AccountingSection {
  number: number;
  title: string;
  subtitle: string;
  code: string;
  categoryTag: string;
  items: AccountingCardItem[];
}

export interface AccountingCategoryTab {
  tag: string;
  label: string;
}
