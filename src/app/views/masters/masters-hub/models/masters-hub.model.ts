export interface MasterItem {
  id: string;
  name: string;
  description: string;
  url: string;
  active: boolean;
  permKey?: string;
  searchKeywords?: string;
}

export interface MasterSection {
  number: number;
  title: string;
  subtitle: string;
  code: string;
  categoryTag: string;
  items: MasterItem[];
}
