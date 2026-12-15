export type UserRole = 'dono' | 'balcao' | 'cozinha' | 'cliente';

export type OrderStatus =
  | 'aguardando_pagamento'
  | 'recebido'
  | 'a_preparar'
  | 'pronto'
  | 'a_caminho'
  | 'entregue'
  | 'cancelado';

export type PaymentMethod = 'Dinheiro' | 'M-Pesa' | 'e-Mola' | 'mKesh';

export type PaymentStatus = 'pendente' | 'confirmar' | 'pago' | 'expirado';

export type OrderType = 'mesa' | 'levar' | 'entrega';

export interface Category {
  id: string;
  name: string;
  photoUrl: string;
  order: number;
  active: boolean;
  createdAt: number;
}

export interface ComboItem {
  productId: string;
  name: string;
  qty: number;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  categoryId: string;
  photoUrl: string;
  description: string;
  stock: number;
  active: boolean;
  isCombo?: boolean;
  comboItems?: ComboItem[];
  createdAt: number;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  qty: number;
  photoUrl?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  orderNumInt: number;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentDeadline?: number;
  status: OrderStatus;
  type: OrderType;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deliveryZone?: string;
  address?: string;
  estimatedTime?: number;
  createdAt: number;
  createdBy: string;
  createdByRole: UserRole;
  cancelRequested?: boolean;
  cancelRequestBy?: string;
  cancelRequestReason?: string;
  cancelRequestedAt?: number;
  cancelReason?: string;
  cancelledBy?: string;
  cancelledAt?: number;
}

export interface ChatMessage {
  id: string;
  from: 'cliente' | 'balcao' | 'dono';
  senderName: string;
  text: string;
  time: number;
  actionType?: 'time_offer' | 'time_accepted';
  offeredMinutes?: number;
}

export interface ChatDoc {
  orderId: string;
  customerId: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface UserProfile {
  uid: string;
  name: string;
  phone: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: number;
}

export interface DeliveryZone {
  id: string;
  zone: string;
  price: number;
}

export interface RestaurantSettings {
  restaurantName: string;
  logoUrl: string;
  coverUrl: string;
  location: string;
  mpesaNumber: string;
  mpesaName: string;
  emolaNumber: string;
  emolaName: string;
  mkeshNumber: string;
  mkeshName: string;
  whatsapp: string;
  deliveryFees: DeliveryZone[];
  openingHours: string;
}

export interface AuditLog {
  id: string;
  action: string;
  actorName: string;
  actorRole: UserRole;
  actorId: string;
  targetId?: string;
  details: string;
  createdAt: number;
}

export interface DailyClose {
  id: string;
  dateLabel: string;
  totalOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  byMethod: Record<PaymentMethod, number>;
  stockSnapshot: Array<{ id: string; name: string; stock: number }>;
  closedBy: string;
  createdAt: number;
}
