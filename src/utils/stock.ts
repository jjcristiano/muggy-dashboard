import type { Product, Sale, StockHistoryItem } from '../types';
import { getSaleItems, isDefectiveSale } from './analytics';

export type StockLevel = 'critical' | 'low' | 'ok' | 'untracked';

export const STOCK_CRITICAL_MAX = 2; // 2 o menos -> Rojo
export const STOCK_LOW_EXCLUSIVE_MAX = 6; // Menos de 6 (3, 4, 5) -> Amarillo

export function isStockTracked(stock?: number | null): stock is number {
  return typeof stock === 'number' && !Number.isNaN(stock);
}

/**
 * Semáforo de stock:
 * - <= 2 unidades -> 'critical' (Rojo)
 * - < 6 unidades (3, 4, 5) -> 'low' (Amarillo)
 * - >= 6 unidades -> 'ok' (Verde)
 * - undefined/null -> 'untracked'
 */
export function getStockLevel(stock?: number | null): StockLevel {
  if (!isStockTracked(stock)) return 'untracked';
  if (stock <= STOCK_CRITICAL_MAX) return 'critical';
  if (stock < STOCK_LOW_EXCLUSIVE_MAX) return 'low';
  return 'ok';
}

export function getStockStatusMeta(stock?: number | null) {
  const level = getStockLevel(stock);
  if (level === 'critical') {
    return {
      level,
      label: Number(stock) === 0 ? 'Sin stock' : 'Crítico',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
      cardClass: 'bg-rose-50/75 border-rose-300',
      numberClass: 'text-rose-700',
    };
  }
  if (level === 'low') {
    return {
      level,
      label: 'Stock bajo',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
      cardClass: 'bg-amber-50/75 border-amber-300',
      numberClass: 'text-amber-800',
    };
  }
  if (level === 'ok') {
    return {
      level,
      label: 'Stock OK',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      cardClass: 'bg-white border-emerald-200/80',
      numberClass: 'text-emerald-700',
    };
  }
  return {
    level,
    label: 'Sin cargar',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    cardClass: 'bg-white border-slate-200/80',
    numberClass: 'text-slate-500',
  };
}

export interface StockAdjustment {
  productId: string;
  delta: number;
  type: StockHistoryItem['type'];
  note?: string;
}

/**
 * Calcula qué cantidades por producto consume una venta o taza fallada.
 * Los pedidos Cancelados o DEMO no descuentan stock real.
 */
export function getConsumedStockMap(sale: Sale): Map<string, number> {
  const map = new Map<string, number>();
  if (sale.isDemo || sale.orderStatus === 'Cancelado') {
    return map;
  }
  for (const it of getSaleItems(sale)) {
    if (!it.productId) continue;
    const qty = Math.max(0, Number(it.quantity) || 0);
    if (qty > 0) {
      map.set(it.productId, (map.get(it.productId) || 0) + qty);
    }
  }
  return map;
}

/**
 * Calcula los ajustes de stock resultantes al comparar una venta anterior y una nueva.
 */
export function computeSaleStockDeltaAdjustments(
  previousSale: Sale | null,
  nextSale: Sale | null,
  actionLabel?: string
): StockAdjustment[] {
  const prevMap = previousSale
    ? getConsumedStockMap(previousSale)
    : new Map<string, number>();
  const nextMap = nextSale
    ? getConsumedStockMap(nextSale)
    : new Map<string, number>();

  const allProductIds = new Set<string>([
    ...prevMap.keys(),
    ...nextMap.keys(),
  ]);

  const adjustments: StockAdjustment[] = [];
  for (const productId of allProductIds) {
    const prevQty = prevMap.get(productId) || 0;
    const nextQty = nextMap.get(productId) || 0;
    const delta = prevQty - nextQty; // negativo = descuenta stock; positivo = repone stock
    if (delta === 0) continue;

    let type: StockHistoryItem['type'] = 'ajuste';
    let note = actionLabel;

    if (delta < 0) {
      if (nextSale && isDefectiveSale(nextSale)) {
        type = 'fallada';
        note =
          note ||
          (nextSale.notes
            ? `Taza fallada (${nextSale.notes})`
            : 'Taza fallada registrada');
      } else {
        type = 'venta';
        note =
          note ||
          (nextSale?.clientName
            ? `Venta a ${nextSale.clientName}`
            : 'Venta registrada');
      }
    } else {
      type = 'reversion';
      note =
        note ||
        (nextSale === null
          ? 'Reversión por eliminación de registro'
          : nextSale.orderStatus === 'Cancelado'
          ? 'Reversión por pedido cancelado'
          : 'Ajuste por edición de venta');
    }

    adjustments.push({ productId, delta, type, note });
  }

  return adjustments;
}

/**
 * Aplica ajustes de stock de manera pura sobre la lista de productos.
 * Si forceInitializeZero es false (ventas/falladas automáticas), solo descuenta a productos cuyo stock ya se controla.
 * Si forceInitializeZero es true (ingreso manual de stock), inicializa desde 0 si aún no tenía stock.
 */
export function applyStockAdjustmentsToProducts(
  products: Product[],
  adjustments: StockAdjustment[],
  dateStr: string,
  options: { forceInitializeZero?: boolean; allowNoopChange?: boolean } = {}
): { nextProducts: Product[]; changedProducts: Product[] } {
  if (adjustments.length === 0) {
    return { nextProducts: products, changedProducts: [] };
  }

  const byProduct = new Map<string, StockAdjustment[]>();
  for (const adj of adjustments) {
    const list = byProduct.get(adj.productId) || [];
    list.push(adj);
    byProduct.set(adj.productId, list);
  }

  const changedProducts: Product[] = [];
  const nowIso = new Date().toISOString();

  const nextProducts = products.map((prod) => {
    const prodAdjustments = byProduct.get(prod.id);
    if (!prodAdjustments || prodAdjustments.length === 0) return prod;

    const tracked = isStockTracked(prod.stock);
    if (!tracked && !options.forceInitializeZero) {
      return prod;
    }

    let runningStock = tracked ? Number(prod.stock) : 0;
    const addedHistory: StockHistoryItem[] = [];

    for (let i = 0; i < prodAdjustments.length; i++) {
      const adj = prodAdjustments[i];
      const nextStock = Math.max(0, runningStock + adj.delta);
      const actualDelta = nextStock - runningStock;
      runningStock = nextStock;

      if (actualDelta !== 0 || options.allowNoopChange || !tracked) {
        addedHistory.unshift({
          id: `stk-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          date: dateStr,
          createdAt: nowIso,
          type: adj.type,
          delta: actualDelta,
          resultingStock: nextStock,
          note: adj.note,
        });
      }
    }

    const updatedProd: Product = {
      ...prod,
      stock: runningStock,
      stockHistory: [...addedHistory, ...(prod.stockHistory || [])].slice(0, 60),
    };
    changedProducts.push(updatedProd);
    return updatedProd;
  });

  return { nextProducts, changedProducts };
}
