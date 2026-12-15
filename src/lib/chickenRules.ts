import { ChickenCut, ChickenStock, FoodSlot, OrderItem, Product } from '../types';
import { getCutRequirements } from './backend';

export function getProductSection(p: Product): 'comida' | 'bebida' | 'combo' {
  if (p.section) return p.section;
  if (p.isCombo) return 'combo';
  if (p.foodSlot) return 'comida';
  return 'bebida';
}

export function getFoodSlotOrder(slot?: FoodSlot): number {
  if (slot === '1_peca') return 1;
  if (slot === 'meio') return 2;
  if (slot === 'completo') return 3;
  return 99;
}

export function getReservedChickenInCart(items: OrderItem[]): { peitos: number; coxas: number } {
  let peitos = 0;
  let coxas = 0;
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
        }
      }
    }
  }
  return { peitos, coxas };
}

export function isCutAvailable(
  cut: ChickenCut,
  stock: ChickenStock,
  reserved: { peitos: number; coxas: number } = { peitos: 0, coxas: 0 }
): { ok: boolean; reason?: 'only_1_breast' | 'only_1_thigh' | 'sold_out'; suggestMixed?: boolean } {
  const availP = Math.max(0, stock.peitosLeft - reserved.peitos);
  const availC = Math.max(0, stock.coxasLeft - reserved.coxas);
  const req = getCutRequirements(cut, 1);

  if (availP >= req.peitos && availC >= req.coxas) {
    return { ok: true };
  }

  if (cut === '2peito' && availP === 1) {
    return { ok: false, reason: 'only_1_breast', suggestMixed: availC >= 1 };
  }
  if (cut === '2coxa' && availC === 1) {
    return { ok: false, reason: 'only_1_thigh', suggestMixed: availP >= 1 };
  }

  return { ok: false, reason: 'sold_out', suggestMixed: false };
}

export function isFoodSlotAvailable(
  slot: FoodSlot | undefined,
  stock: ChickenStock,
  product: Product
): boolean {
  if (!product.active || product.tempSoldOut) return false;
  if (slot === '1_peca') {
    return stock.peitosLeft >= 1 || stock.coxasLeft >= 1;
  }
  if (slot === 'meio') {
    return (
      stock.peitosLeft >= 2 ||
      stock.coxasLeft >= 2 ||
      (stock.peitosLeft >= 1 && stock.coxasLeft >= 1)
    );
  }
  if (slot === 'completo') {
    return stock.peitosLeft >= 2 && stock.coxasLeft >= 2;
  }
  return product.stock > 0;
}

export function isComboAvailable(
  product: Product,
  allProducts: Product[],
  stock: ChickenStock
): boolean {
  if (!product.active || product.tempSoldOut) return false;
  if (!product.comboItems || product.comboItems.length === 0) {
    return product.stock > 0;
  }
  for (const sub of product.comboItems) {
    if (sub.chickenCut) {
      const req = getCutRequirements(sub.chickenCut, sub.qty);
      if (stock.peitosLeft < req.peitos || stock.coxasLeft < req.coxas) return false;
    } else {
      const target = allProducts.find((x) => x.id === sub.productId);
      if (!target || !target.active || target.tempSoldOut || target.stock < sub.qty) return false;
    }
  }
  return true;
}
