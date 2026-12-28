export type UserRole = 'dono' | 'balcao' | 'cozinha' | 'cliente';
export type AppLang = 'pt' | 'en';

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

export type ProductSection = 'comida' | 'bebida' | 'combo';
export type FoodSlot = '1_peca' | 'meio' | 'completo';
export type ChickenCut = 'peito' | 'coxa' | '2peito' | '2coxa' | 'misto' | 'completo';

export interface ChickenStock {
  chickensToday: number;
  initialPeitos: number;
  initialCoxas: number;
  peitosLeft: number;
  coxasLeft: number;
  soldPieces: number;
  updatedAt: number;
}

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
  chickenCut?: ChickenCut;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  categoryId: string;
  section: ProductSection;
  foodSlot?: FoodSlot;
  photoUrl: string;
  description: string;
  stock: number;
  initialStock?: number;
  active: boolean;
  tempSoldOut?: boolean;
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
  chickenCut?: ChickenCut;
  section?: ProductSection;
  comboItems?: ComboItem[];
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
  kitchenNote?: string;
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

export interface NameChangeRequest {
  id: string;
  deviceId: string;
  userId: string;
  email: string;
  currentName: string;
  requestedName: string;
  reason?: string;
  status: 'pendente' | 'aprovado' | 'recusado';
  applied?: boolean;
  createdAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
}
