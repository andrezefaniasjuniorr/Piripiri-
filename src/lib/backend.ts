import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  getDoc,
  runTransaction,
  onSnapshot,
  query,
  orderBy,
  where,
  limit,
  arrayUnion,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import {
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  RestaurantSettings,
  UserProfile,
  UserRole,
  ChatMessage,
} from '../types';

export const firebaseConfig = {
  apiKey: 'AIzaSyDU8KWY9RFx18yRSFh1Waxwjw-TA95V9-c',
  authDomain: 'piripiri-91f66.firebaseapp.com',
  projectId: 'piripiri-91f66',
  storageBucket: 'piripiri-91f66.firebasestorage.app',
  messagingSenderId: '172212257192',
  appId: '1:172212257192:web:8bda1746eb1cf910a79d9d',
  measurementId: 'G-LV1WMRHQX9',
};

export const DONO_EMAIL = 'donoadmin@gmail.com';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const secondaryApp =
  getApps().find((a) => a.name === 'staffCreator') || initializeApp(firebaseConfig, 'staffCreator');

export const auth = getAuth(app);
export const secondaryAuth = getAuth(secondaryApp);
export const db = getFirestore(app);
export const storage = getStorage(app);

export const DEFAULT_SETTINGS: RestaurantSettings = {
  restaurantName: 'Piri Piri Chicken Tofo',
  logoUrl: '',
  coverUrl: '',
  location: 'Praia do Tofo, Inhambane',
  mpesaNumber: '',
  mpesaName: '',
  emolaNumber: '',
  emolaName: '',
  mkeshNumber: '',
  mkeshName: '',
  whatsapp: '',
  deliveryFees: [],
  openingHours: '',
};

export function cleanPhone(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function phoneToEmail(phone: string): string {
  const digits = cleanPhone(phone);
  return `cli_${digits}@piripiritofo.mz`;
}

export function formatMT(value: number): string {
  return `${Math.round(value).toLocaleString('pt-PT')} MT`;
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function logAudit(
  action: string,
  actor: { uid: string; name: string; role: UserRole },
  details: string,
  targetId?: string
): Promise<void> {
  try {
    await addDoc(collection(db, 'auditLogs'), {
      action,
      actorId: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      targetId: targetId || '',
      details,
      createdAt: Date.now(),
    });
  } catch {
    // Non-blocking audit log
  }
}

export async function registerCustomer(
  name: string,
  phone: string,
  password: string
): Promise<UserProfile> {
  const digits = cleanPhone(phone);
  if (digits.length < 7) {
    throw new Error('Telefone inválido');
  }
  const email = phoneToEmail(digits);
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const profile: UserProfile = {
    uid: cred.user.uid,
    name: name.trim(),
    phone: digits,
    email,
    role: 'cliente',
    active: true,
    createdAt: Date.now(),
  };
  await setDoc(doc(db, 'users', cred.user.uid), profile);
  return profile;
}

export async function loginCustomer(phone: string, password: string): Promise<UserProfile> {
  const digits = cleanPhone(phone);
  const email = phoneToEmail(digits);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const snap = await getDoc(doc(db, 'users', cred.user.uid));
  if (!snap.exists()) {
    throw new Error('Conta não encontrada');
  }
  const profile = snap.data() as UserProfile;
  if (!profile.active) {
    await signOut(auth);
    throw new Error('Conta bloqueada');
  }
  return profile;
}

export async function loginStaffOrOwner(emailRaw: string, password: string): Promise<UserProfile> {
  const email = emailRaw.trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const snap = await getDoc(doc(db, 'users', cred.user.uid));

  if (email === DONO_EMAIL) {
    if (!snap.exists()) {
      const ownerProfile: UserProfile = {
        uid: cred.user.uid,
        name: 'Dono',
        phone: '',
        email: DONO_EMAIL,
        role: 'dono',
        active: true,
        createdAt: Date.now(),
      };
      await setDoc(doc(db, 'users', cred.user.uid), ownerProfile);
      return ownerProfile;
    }
    return snap.data() as UserProfile;
  }

  if (!snap.exists()) {
    await signOut(auth);
    throw new Error('Conta sem acesso');
  }
  const profile = snap.data() as UserProfile;
  if (!profile.active) {
    await signOut(auth);
    throw new Error('Conta bloqueada pelo Dono');
  }
  return profile;
}

export async function activateOwnerAccount(password: string): Promise<UserProfile> {
  const cred = await createUserWithEmailAndPassword(auth, DONO_EMAIL, password);
  const ownerProfile: UserProfile = {
    uid: cred.user.uid,
    name: 'Dono',
    phone: '',
    email: DONO_EMAIL,
    role: 'dono',
    active: true,
    createdAt: Date.now(),
  };
  await setDoc(doc(db, 'users', cred.user.uid), ownerProfile);
  return ownerProfile;
}

export async function createStaffAccount(
  name: string,
  emailRaw: string,
  password: string,
  role: 'balcao' | 'cozinha',
  actor: UserProfile
): Promise<UserProfile> {
  const email = emailRaw.trim().toLowerCase();
  if (email === DONO_EMAIL) {
    throw new Error('Email reservado');
  }
  const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
  const uid = cred.user.uid;
  await signOut(secondaryAuth);

  const profile: UserProfile = {
    uid,
    name: name.trim(),
    phone: '',
    email,
    role,
    active: true,
    createdAt: Date.now(),
  };
  await setDoc(doc(db, 'users', uid), profile);
  await logAudit('Criar Conta Equipa', actor, `${name.trim()} (${role})`, uid);
  return profile;
}

export async function createOrderTransaction(params: {
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: Order['status'];
  type: OrderType;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deliveryZone?: string;
  address?: string;
  createdBy: string;
  createdByRole: UserRole;
  deductStockImmediately: boolean;
}): Promise<Order> {
  const counterRef = doc(db, 'settings', 'orderCounter');
  const newOrderRef = doc(collection(db, 'orders'));

  const createdOrder = await runTransaction(db, async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const currentNum = counterSnap.exists() ? Number(counterSnap.data().lastNumber || 0) : 0;
    const nextNum = currentNum + 1;
    const orderNumber = `#${String(nextNum).padStart(3, '0')}`;

    const productRefs = params.items.map((item) => doc(db, 'products', item.productId));
    const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)));

    if (params.deductStockImmediately) {
      for (let i = 0; i < params.items.length; i++) {
        const pSnap = productSnaps[i];
        const item = params.items[i];
        if (pSnap.exists()) {
          const pData = pSnap.data();
          const currentStock = Number(pData.stock || 0);
          if (currentStock < item.qty) {
            throw new Error(`Stock insuficiente: ${item.name}`);
          }
          tx.update(productRefs[i], { stock: currentStock - item.qty });
        }
      }
    }

    tx.set(counterRef, { lastNumber: nextNum }, { merge: true });

    const now = Date.now();
    const orderData: Omit<Order, 'id'> = {
      orderNumber,
      orderNumInt: nextNum,
      items: params.items,
      subtotal: params.subtotal,
      deliveryFee: params.deliveryFee,
      total: params.total,
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentStatus,
      ...(params.paymentStatus === 'pendente' ? { paymentDeadline: now + 5 * 60 * 1000 } : {}),
      status: params.status,
      type: params.type,
      customerId: params.customerId,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      deliveryZone: params.deliveryZone || '',
      address: params.address || '',
      createdAt: now,
      createdBy: params.createdBy,
      createdByRole: params.createdByRole,
    };

    tx.set(newOrderRef, orderData);
    tx.set(doc(db, 'chats', newOrderRef.id), {
      orderId: newOrderRef.id,
      customerId: params.customerId,
      messages: [],
      updatedAt: now,
    });

    return { id: newOrderRef.id, ...orderData } as Order;
  });

  return createdOrder;
}

export async function confirmClientPaymentTransaction(
  orderId: string,
  estimatedTime: number,
  actor: UserProfile
): Promise<void> {
  const orderRef = doc(db, 'orders', orderId);
  await runTransaction(db, async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) throw new Error('Pedido não encontrado');
    const order = orderSnap.data() as Omit<Order, 'id'>;
    if (order.paymentStatus === 'pago') return;
    if (order.status === 'cancelado') throw new Error('Pedido já cancelado');

    const productRefs = order.items.map((item) => doc(db, 'products', item.productId));
    const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)));

    for (let i = 0; i < order.items.length; i++) {
      const pSnap = productSnaps[i];
      if (pSnap.exists()) {
        const currentStock = Number(pSnap.data().stock || 0);
        const nextStock = Math.max(0, currentStock - order.items[i].qty);
        tx.update(productRefs[i], { stock: nextStock });
      }
    }

    tx.update(orderRef, {
      paymentStatus: 'pago',
      status: 'recebido',
      estimatedTime,
    });
  });

  await logAudit(
    'Confirmar Pagamento',
    actor,
    `Pedido confirmado · ${estimatedTime} min`,
    orderId
  );
}

export async function approveOrderCancellation(
  order: Order,
  reason: string,
  actor: UserProfile
): Promise<void> {
  const orderRef = doc(db, 'orders', order.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) return;
    const data = snap.data() as Omit<Order, 'id'>;
    if (data.status === 'cancelado') return;

    // Restore stock if payment was already deducted
    if (data.paymentStatus === 'pago') {
      const productRefs = data.items.map((item) => doc(db, 'products', item.productId));
      const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)));
      for (let i = 0; i < data.items.length; i++) {
        const pSnap = productSnaps[i];
        if (pSnap.exists()) {
          const cur = Number(pSnap.data().stock || 0);
          tx.update(productRefs[i], { stock: cur + data.items[i].qty });
        }
      }
    }

    tx.update(orderRef, {
      status: 'cancelado',
      cancelRequested: false,
      cancelReason: reason,
      cancelledBy: actor.name,
      cancelledAt: Date.now(),
    });
  });

  await logAudit(
    'Cancelar Pedido',
    actor,
    `${order.orderNumber} · Motivo: ${reason}`,
    order.id
  );
}

export async function sendChatMessage(
  orderId: string,
  customerId: string,
  message: Omit<ChatMessage, 'id' | 'time'>
): Promise<void> {
  const chatRef = doc(db, 'chats', orderId);
  const fullMsg: ChatMessage = {
    ...message,
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    time: Date.now(),
  };
  await setDoc(
    chatRef,
    {
      orderId,
      customerId,
      updatedAt: Date.now(),
      messages: arrayUnion(fullMsg),
    },
    { merge: true }
  );
}

export {
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  where,
  limit,
  signOut,
  onAuthStateChanged,
};
export type { User };
