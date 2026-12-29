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
  deleteDoc,
  getDoc,
  getDocs,
  runTransaction,
  onSnapshot,
  query,
  orderBy,
  where,
  limit,
  arrayUnion,
  writeBatch,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import {
  BroadcastTarget,
  ChickenCut,
  ChickenStock,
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

const TEAM_ROLE_BY_EMAIL: Record<string, 'dono' | 'balcao' | 'cozinha'> = {
  'donoadmin@gmail.com': 'dono',
  'balcao12@gmail.com': 'balcao',
  'cozinha12@gmail.com': 'cozinha',
};

const TEAM_NAME_BY_ROLE: Record<'dono' | 'balcao' | 'cozinha', string> = {
  dono: 'Dono',
  balcao: 'Balcão',
  cozinha: 'Cozinha',
};

export function getAuthorizedTeamRole(emailRaw: string): 'dono' | 'balcao' | 'cozinha' | null {
  return TEAM_ROLE_BY_EMAIL[emailRaw.trim().toLowerCase()] || null;
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const secondaryApp =
  getApps().find((a) => a.name === 'staffCreator') || initializeApp(firebaseConfig, 'staffCreator');

export const auth = getAuth(app);
export const secondaryAuth = getAuth(secondaryApp);
export const db = getFirestore(app);
export const storage = getStorage(app);

export function normalizeBrandName(name?: string): string {
  if (!name) return 'Peri Peri Chicken Tofo';
  return name.replace(/Piri([\s-]+)Piri/gi, (match, sep: string) => {
    if (match === match.toUpperCase()) return `PERI${sep}PERI`;
    if (match === match.toLowerCase()) return `peri${sep}peri`;
    return `Peri${sep}Peri`;
  });
}

export const DEFAULT_SETTINGS: RestaurantSettings = {
  restaurantName: 'Peri Peri Chicken Tofo',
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

export async function registerTeamAccount(
  emailRaw: string,
  password: string
): Promise<UserProfile> {
  const email = emailRaw.trim().toLowerCase();
  const role = getAuthorizedTeamRole(email);
  if (!role) {
    throw new Error('Email inválido');
  }

  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const profile: UserProfile = {
    uid: cred.user.uid,
    name: TEAM_NAME_BY_ROLE[role],
    phone: '',
    email,
    role,
    active: true,
    createdAt: Date.now(),
  };
  await setDoc(doc(db, 'users', cred.user.uid), profile);
  return profile;
}

export function getFriendlyErrorMessage(
  err: unknown,
  fallback = 'Não foi possível concluir. Verifica a internet e tenta novamente.'
): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'Sem conexão à internet';
  }

  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const rawMsg = String((err as { message?: string })?.message || '');
  const lower = rawMsg.toLowerCase();

  // Offline / Network failures
  if (
    code.includes('network-request-failed') ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('timeout') ||
    lower.includes('sem internet') ||
    lower.includes('sem conexão')
  ) {
    return 'Sem conexão à internet';
  }

  // Account / Credentials
  if (code === 'auth/email-already-in-use') return 'Conta já existe, faz login';
  if (code === 'auth/weak-password') return 'Senha mínimo 6 caracteres';
  if (code === 'auth/invalid-email') return 'Email inválido';
  if (code === 'auth/user-not-found') return 'Conta não encontrada, cria conta primeiro';
  if (code === 'auth/wrong-password') return 'Senha errada';
  if (code === 'auth/invalid-credential') return 'Email ou senha incorretos';
  if (code === 'auth/too-many-requests') return 'Muitas tentativas. Aguarda um momento.';
  if (code === 'auth/user-disabled') return 'Conta bloqueada pelo Dono';
  if (code === 'permission-denied' || lower.includes('permission')) {
    return 'Sem permissão para esta ação';
  }
  if (code === 'resource-exhausted' || lower.includes('quota')) {
    return 'Serviço ocupado. Tenta novamente em breve.';
  }

  // Strip any technical/vendor leaks completely
  if (
    !rawMsg ||
    /firebase|firestore|auth\/|storage\/|googleapis|grpc|sdk|quota|permission_denied|typeerror|referenceerror|syntaxerror|undefined|null|http\s*\d{3}/i.test(
      rawMsg
    )
  ) {
    return fallback;
  }

  return rawMsg;
}

export async function loginStaffOrOwner(emailRaw: string, password: string): Promise<UserProfile> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Sem conexão à internet');
  }
  const email = emailRaw.trim().toLowerCase();
  const mappedRole = getAuthorizedTeamRole(email);

  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, email, password);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/network-request-failed') {
      throw new Error('Sem conexão à internet');
    }
    if (code === 'auth/user-not-found') {
      throw new Error('Conta não encontrada, cria conta primeiro');
    }
    if (code === 'auth/wrong-password') {
      throw new Error('Senha errada');
    }
    if (code === 'auth/invalid-credential') {
      try {
        const q = query(collection(db, 'users'), where('email', '==', email), limit(1));
        const existing = await getDocs(q);
        if (existing.empty) {
          throw new Error('Conta não encontrada, cria conta primeiro');
        }
        throw new Error('Senha errada');
      } catch (innerErr: unknown) {
        const m = (innerErr as Error).message;
        if (
          m === 'Conta não encontrada, cria conta primeiro' ||
          m === 'Senha errada'
        ) {
          throw innerErr;
        }
        throw new Error(getFriendlyErrorMessage(innerErr, 'Conta não encontrada ou senha errada'));
      }
    }
    throw new Error(getFriendlyErrorMessage(err, 'Erro ao entrar. Verifica os teus dados.'));
  }

  const snap = await getDoc(doc(db, 'users', cred.user.uid));

  if (mappedRole) {
    if (!snap.exists()) {
      const profile: UserProfile = {
        uid: cred.user.uid,
        name: TEAM_NAME_BY_ROLE[mappedRole],
        phone: '',
        email,
        role: mappedRole,
        active: true,
        createdAt: Date.now(),
      };
      await setDoc(doc(db, 'users', cred.user.uid), profile);
      return profile;
    }
    const existing = snap.data() as UserProfile;
    if (!existing.active) {
      await signOut(auth);
      throw new Error('Conta bloqueada pelo Dono');
    }
    if (existing.role !== mappedRole) {
      const fixed = { ...existing, role: mappedRole };
      await setDoc(doc(db, 'users', cred.user.uid), fixed, { merge: true });
      return fixed;
    }
    return existing;
  }

  if (!snap.exists()) {
    await signOut(auth);
    throw new Error('Conta não encontrada, cria conta primeiro');
  }
  const profile = snap.data() as UserProfile;
  if (!profile.active) {
    await signOut(auth);
    throw new Error('Conta bloqueada pelo Dono');
  }
  return profile;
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

export const DEFAULT_CHICKEN_STOCK: ChickenStock = {
  chickensToday: 0,
  initialPeitos: 0,
  initialCoxas: 0,
  peitosLeft: 0,
  coxasLeft: 0,
  soldPieces: 0,
  updatedAt: 0,
};

export function getCutRequirements(cut: ChickenCut, qty = 1): { peitos: number; coxas: number } {
  switch (cut) {
    case 'peito':
      return { peitos: 1 * qty, coxas: 0 };
    case 'coxa':
      return { peitos: 0, coxas: 1 * qty };
    case '2peito':
      return { peitos: 2 * qty, coxas: 0 };
    case '2coxa':
      return { peitos: 0, coxas: 2 * qty };
    case 'misto':
      return { peitos: 1 * qty, coxas: 1 * qty };
    case 'completo':
      return { peitos: 2 * qty, coxas: 2 * qty };
  }
}

export function calculateOrderResourceNeeds(items: OrderItem[]): {
  peitos: number;
  coxas: number;
  productDeductions: Record<string, number>;
} {
  let peitos = 0;
  let coxas = 0;
  const productDeductions: Record<string, number> = {};

  for (const item of items) {
    if (item.chickenCut) {
      const req = getCutRequirements(item.chickenCut, item.qty);
      peitos += req.peitos;
      coxas += req.coxas;
    } else if (item.comboItems && item.comboItems.length > 0) {
      for (const sub of item.comboItems) {
        if (sub.chickenCut) {
          const req = getCutRequirements(sub.chickenCut, sub.qty * item.qty);
          peitos += req.peitos;
          coxas += req.coxas;
        } else {
          productDeductions[sub.productId] =
            (productDeductions[sub.productId] || 0) + sub.qty * item.qty;
        }
      }
    } else {
      productDeductions[item.productId] = (productDeductions[item.productId] || 0) + item.qty;
    }
  }

  return { peitos, coxas, productDeductions };
}

export async function setMorningChickens(
  chickensCount: number,
  actor: UserProfile
): Promise<void> {
  const safeCount = Math.max(0, Math.round(chickensCount));
  const peitos = safeCount * 2;
  const coxas = safeCount * 2;
  await setDoc(doc(db, 'settings', 'chickenStock'), {
    chickensToday: safeCount,
    initialPeitos: peitos,
    initialCoxas: coxas,
    peitosLeft: peitos,
    coxasLeft: coxas,
    soldPieces: 0,
    updatedAt: Date.now(),
  } as ChickenStock);
  await logAudit(
    'Lançar Frangos',
    actor,
    `${safeCount} frangos (${peitos} Peitos + ${coxas} Coxas)`
  );
}

export async function adjustChickenParts(
  peitos: number,
  coxas: number,
  actor: UserProfile
): Promise<void> {
  const safePeitos = Math.max(0, Math.round(peitos));
  const safeCoxas = Math.max(0, Math.round(coxas));
  await setDoc(
    doc(db, 'settings', 'chickenStock'),
    {
      peitosLeft: safePeitos,
      coxasLeft: safeCoxas,
      initialPeitos: safePeitos,
      initialCoxas: safeCoxas,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
  await logAudit('Ajustar Peças', actor, `Peito: ${safePeitos} · Coxa: ${safeCoxas}`);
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
  kitchenNote?: string;
  createdBy: string;
  createdByRole: UserRole;
  isPhoneOrder?: boolean;
  recordedByKitchenName?: string;
  receivedBy?: string;
  receivedById?: string;
  deductStockImmediately: boolean;
}): Promise<Order> {
  const counterRef = doc(db, 'settings', 'orderCounter');
  const chickenRef = doc(db, 'settings', 'chickenStock');
  const newOrderRef = doc(collection(db, 'orders'));

  const createdOrder = await runTransaction(db, async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const chickenSnap = await tx.get(chickenRef);
    const currentNum = counterSnap.exists() ? Number(counterSnap.data().lastNumber || 0) : 0;
    const nextNum = currentNum + 1;
    const orderNumber = `#${String(nextNum).padStart(3, '0')}`;

    const needs = calculateOrderResourceNeeds(params.items);
    const deductionIds = Object.keys(needs.productDeductions);
    const productRefs = deductionIds.map((id) => doc(db, 'products', id));
    const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)));

    if (params.deductStockImmediately) {
      if (needs.peitos > 0 || needs.coxas > 0) {
        const cData = chickenSnap.exists()
          ? (chickenSnap.data() as ChickenStock)
          : DEFAULT_CHICKEN_STOCK;
        if (cData.peitosLeft < needs.peitos) {
          throw new Error(
            cData.peitosLeft === 1 ? 'Só resta 1 Peito' : `Peito insuficiente (${cData.peitosLeft})`
          );
        }
        if (cData.coxasLeft < needs.coxas) {
          throw new Error(
            cData.coxasLeft === 1 ? 'Só resta 1 Coxa' : `Coxa insuficiente (${cData.coxasLeft})`
          );
        }
        tx.set(
          chickenRef,
          {
            peitosLeft: cData.peitosLeft - needs.peitos,
            coxasLeft: cData.coxasLeft - needs.coxas,
            soldPieces: (cData.soldPieces || 0) + needs.peitos + needs.coxas,
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      }

      for (let i = 0; i < deductionIds.length; i++) {
        const pSnap = productSnaps[i];
        const qtyNeeded = needs.productDeductions[deductionIds[i]];
        if (pSnap.exists()) {
          const pData = pSnap.data();
          const currentStock = Number(pData.stock || 0);
          if (currentStock < qtyNeeded) {
            throw new Error(`Esgotado: ${pData.name}`);
          }
          tx.update(productRefs[i], { stock: currentStock - qtyNeeded });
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
      ...(params.kitchenNote?.trim() ? { kitchenNote: params.kitchenNote.trim() } : {}),
      createdAt: now,
      createdBy: params.createdBy,
      createdByRole: params.createdByRole,
      ...(params.isPhoneOrder ? { isPhoneOrder: true } : {}),
      ...(params.recordedByKitchenName
        ? { recordedByKitchenName: params.recordedByKitchenName }
        : {}),
      ...(params.receivedBy
        ? {
            receivedBy: params.receivedBy,
            receivedById: params.receivedById || '',
            receivedAt: now,
          }
        : {}),
    };

    tx.set(newOrderRef, orderData);
    tx.set(doc(db, 'chats', newOrderRef.id), {
      orderId: newOrderRef.id,
      customerId: params.customerId,
      messages: [],
      teamMessages: [],
      updatedAt: now,
    });

    return { id: newOrderRef.id, ...orderData } as Order;
  });

  return createdOrder;
}

export async function claimOrderTransaction(
  orderId: string,
  actor: UserProfile,
  actorKey?: string
): Promise<void> {
  const orderRef = doc(db, 'orders', orderId);
  const claimerId = actorKey || actor.uid;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) throw new Error('Pedido não encontrado');
    const order = snap.data() as Omit<Order, 'id'>;
    if (order.receivedBy && order.receivedById !== claimerId && actor.role !== 'dono') {
      throw new Error(`Já recebido por ${order.receivedBy}`);
    }
    tx.update(orderRef, {
      receivedBy: actor.name,
      receivedById: claimerId,
      receivedAt: Date.now(),
    });
  });

  await logAudit('Receber Pedido', actor, `${actor.name} pegou o pedido`, orderId);
}

export async function confirmClientPaymentTransaction(
  orderId: string,
  estimatedTime: number,
  actor: UserProfile,
  actorKey?: string
): Promise<void> {
  const orderRef = doc(db, 'orders', orderId);
  const chickenRef = doc(db, 'settings', 'chickenStock');
  const claimerId = actorKey || actor.uid;

  await runTransaction(db, async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) throw new Error('Pedido não encontrado');
    const order = orderSnap.data() as Omit<Order, 'id'>;
    if (order.paymentStatus === 'pago') {
      if (order.receivedBy && order.receivedById !== claimerId) {
        throw new Error(`Já recebido por ${order.receivedBy}`);
      }
      return;
    }
    if (order.status === 'cancelado') throw new Error('Pedido já cancelado');

    const chickenSnap = await tx.get(chickenRef);
    const needs = calculateOrderResourceNeeds(order.items);
    const deductionIds = Object.keys(needs.productDeductions);
    const productRefs = deductionIds.map((id) => doc(db, 'products', id));
    const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)));

    if (needs.peitos > 0 || needs.coxas > 0) {
      const cData = chickenSnap.exists()
        ? (chickenSnap.data() as ChickenStock)
        : DEFAULT_CHICKEN_STOCK;
      tx.set(
        chickenRef,
        {
          peitosLeft: Math.max(0, cData.peitosLeft - needs.peitos),
          coxasLeft: Math.max(0, cData.coxasLeft - needs.coxas),
          soldPieces: (cData.soldPieces || 0) + needs.peitos + needs.coxas,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    }

    for (let i = 0; i < deductionIds.length; i++) {
      const pSnap = productSnaps[i];
      const qtyNeeded = needs.productDeductions[deductionIds[i]];
      if (pSnap.exists()) {
        const currentStock = Number(pSnap.data().stock || 0);
        tx.update(productRefs[i], { stock: Math.max(0, currentStock - qtyNeeded) });
      }
    }

    tx.update(orderRef, {
      paymentStatus: 'pago',
      status: 'recebido',
      estimatedTime,
      receivedBy: actor.name,
      receivedById: claimerId,
      receivedAt: order.receivedAt || Date.now(),
    });
  });

  await logAudit(
    'Confirmar Pagamento',
    actor,
    `Pedido confirmado por ${actor.name} · ${estimatedTime} min`,
    orderId
  );
}

export async function acceptKitchenOrderTransaction(
  orderId: string,
  actor: UserProfile,
  actorKey?: string
): Promise<void> {
  const orderRef = doc(db, 'orders', orderId);
  const cookId = actorKey || actor.uid;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) throw new Error('Pedido não encontrado');
    const order = snap.data() as Omit<Order, 'id'>;
    if (order.status !== 'recebido') {
      if (order.kitchenAcceptedBy && order.kitchenAcceptedById !== cookId) {
        throw new Error(`Já aceite por ${order.kitchenAcceptedBy}`);
      }
      return;
    }
    tx.update(orderRef, {
      status: 'a_preparar',
      kitchenAcceptedBy: actor.name,
      kitchenAcceptedById: cookId,
      kitchenAcceptedAt: Date.now(),
    });
  });

  await logAudit('Cozinha Aceitou', actor, `Cozinheiro: ${actor.name}`, orderId);
}

export async function markKitchenOrderReady(
  order: Order,
  actor: UserProfile
): Promise<void> {
  await updateDoc(doc(db, 'orders', order.id), {
    status: 'pronto',
    kitchenReadyBy: actor.name,
    kitchenReadyAt: Date.now(),
    ...(!order.kitchenAcceptedBy ? { kitchenAcceptedBy: actor.name, kitchenAcceptedAt: Date.now() } : {}),
  });
  await logAudit('Cozinha Pronto', actor, `${order.orderNumber} · ${actor.name}`, order.id);
}

export async function approveOrderCancellation(
  order: Order,
  reason: string,
  actor: UserProfile
): Promise<void> {
  const orderRef = doc(db, 'orders', order.id);
  const chickenRef = doc(db, 'settings', 'chickenStock');

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) return;
    const data = snap.data() as Omit<Order, 'id'>;
    if (data.status === 'cancelado') return;

    if (data.paymentStatus === 'pago') {
      const chickenSnap = await tx.get(chickenRef);
      const needs = calculateOrderResourceNeeds(data.items);
      const deductionIds = Object.keys(needs.productDeductions);
      const productRefs = deductionIds.map((id) => doc(db, 'products', id));
      const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)));

      if (needs.peitos > 0 || needs.coxas > 0) {
        const cData = chickenSnap.exists()
          ? (chickenSnap.data() as ChickenStock)
          : DEFAULT_CHICKEN_STOCK;
        tx.set(
          chickenRef,
          {
            peitosLeft: cData.peitosLeft + needs.peitos,
            coxasLeft: cData.coxasLeft + needs.coxas,
            soldPieces: Math.max(0, (cData.soldPieces || 0) - (needs.peitos + needs.coxas)),
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      }

      for (let i = 0; i < deductionIds.length; i++) {
        const pSnap = productSnaps[i];
        const qtyNeeded = needs.productDeductions[deductionIds[i]];
        if (pSnap.exists()) {
          const cur = Number(pSnap.data().stock || 0);
          tx.update(productRefs[i], { stock: cur + qtyNeeded });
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
  message: Omit<ChatMessage, 'id' | 'time'>,
  channel: 'cliente' | 'equipa' = 'cliente'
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
      ...(channel === 'equipa'
        ? { teamMessages: arrayUnion(fullMsg) }
        : { messages: arrayUnion(fullMsg) }),
    },
    { merge: true }
  );
}

export async function sendBroadcastMessage(
  target: BroadcastTarget,
  text: string,
  actor: UserProfile
): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) return;
  const ref = await addDoc(collection(db, 'broadcasts'), {
    target,
    text: trimmed,
    senderName: actor.name,
    senderRole: actor.role,
    createdAt: Date.now(),
    acknowledgedBy: [],
  });
  await logAudit('Mensagem Geral', actor, `[${target}] ${trimmed}`, ref.id);
}

export async function acknowledgeBroadcast(
  broadcastId: string,
  actorName: string
): Promise<void> {
  await updateDoc(doc(db, 'broadcasts', broadcastId), {
    acknowledgedBy: arrayUnion(actorName),
  });
}

export async function createNameChangeRequest(params: {
  deviceId: string;
  userId: string;
  email: string;
  role?: 'balcao' | 'cozinha';
  currentName: string;
  requestedName: string;
  reason?: string;
}): Promise<void> {
  await addDoc(collection(db, 'nameChangeRequests'), {
    deviceId: params.deviceId,
    userId: params.userId,
    email: params.email,
    role: params.role || 'balcao',
    currentName: params.currentName.trim(),
    requestedName: params.requestedName.trim(),
    reason: params.reason?.trim() || '',
    status: 'pendente',
    applied: false,
    createdAt: Date.now(),
  });
}

export async function approveNameChangeRequest(
  requestId: string,
  requestedName: string,
  currentName: string,
  actor: UserProfile
): Promise<void> {
  await updateDoc(doc(db, 'nameChangeRequests', requestId), {
    status: 'aprovado',
    applied: false,
    reviewedAt: Date.now(),
    reviewedBy: actor.name,
  });
  await logAudit('Aprovar Troca Nome', actor, `${currentName} → ${requestedName}`, requestId);
}

export async function rejectNameChangeRequest(
  requestId: string,
  requestedName: string,
  currentName: string,
  actor: UserProfile
): Promise<void> {
  await updateDoc(doc(db, 'nameChangeRequests', requestId), {
    status: 'recusado',
    reviewedAt: Date.now(),
    reviewedBy: actor.name,
  });
  await logAudit('Recusar Troca Nome', actor, `${currentName} → ${requestedName}`, requestId);
}

export async function markNameChangeApplied(requestId: string): Promise<void> {
  await updateDoc(doc(db, 'nameChangeRequests', requestId), {
    applied: true,
  });
}

async function deleteCollectionInBatches(colName: string): Promise<number> {
  const snap = await getDocs(collection(db, colName));
  if (snap.empty) return 0;

  let deleted = 0;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < snap.docs.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = snap.docs.slice(i, i + CHUNK_SIZE);
    slice.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    deleted += slice.length;
  }
  return deleted;
}

export interface ResetDataOptions {
  resetOrders: boolean;
  resetDailyCloses: boolean;
  resetChickenSold: boolean;
  zeroChickenStock: boolean;
  resetAuditLogs: boolean;
}

export async function resetSalesAndCounters(
  options: ResetDataOptions,
  actor: UserProfile
): Promise<{ ordersDeleted: number; closesDeleted: number; logsDeleted: number }> {
  let ordersDeleted = 0;
  let closesDeleted = 0;
  let logsDeleted = 0;

  if (options.resetOrders) {
    ordersDeleted = await deleteCollectionInBatches('orders');
    await deleteCollectionInBatches('chats');
    await setDoc(doc(db, 'settings', 'orderCounter'), { lastNumber: 0 }, { merge: true });
  }

  if (options.resetDailyCloses) {
    closesDeleted = await deleteCollectionInBatches('dailyCloses');
  }

  if (options.resetChickenSold || options.zeroChickenStock) {
    if (options.zeroChickenStock) {
      await setDoc(doc(db, 'settings', 'chickenStock'), {
        chickensToday: 0,
        initialPeitos: 0,
        initialCoxas: 0,
        peitosLeft: 0,
        coxasLeft: 0,
        soldPieces: 0,
        updatedAt: Date.now(),
      } as ChickenStock);
    } else {
      await setDoc(
        doc(db, 'settings', 'chickenStock'),
        {
          soldPieces: 0,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    }
  }

  if (options.resetAuditLogs) {
    logsDeleted = await deleteCollectionInBatches('auditLogs');
  }

  await logAudit(
    'Resetar Dados',
    actor,
    `Pedidos: ${ordersDeleted} · Fechos: ${closesDeleted} · Logs: ${logsDeleted}`
  );

  return { ordersDeleted, closesDeleted, logsDeleted };
}

export {
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  where,
  limit,
  signOut,
  onAuthStateChanged,
  writeBatch,
};
export type { User };
