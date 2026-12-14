import { CartItem } from './cart-item.model';

export interface HeldOrder {
  id: string;
  timestamp: string;
  customerCode?: string;
  customerName?: string;
  orderType: 'Dine In' | 'Take Away' | 'Delivery';
  tableCode?: string;
  tableName?: string;
  waiterCode?: string;
  waiterName?: string;
  status: string;
  items: CartItem[];
  totalProducts: number;
  totalAmount: number;
  isExpanded?: boolean;
}
