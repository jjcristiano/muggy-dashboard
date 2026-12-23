import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  History,
  Minus,
  Package,
  PackagePlus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useMuggy } from '../context/MuggyContext';
import { Product, StockHistoryItem } from '../types';
import { formatShortDate } from '../utils/formatters';
import {
  getStockLevel,
  getStockStatusMeta,
  isStockTracked,
  STOCK_CRITICAL_MAX,
  STOCK_LOW_EXCLUSIVE_MAX,
  StockLevel,
} from '../utils/stock';
import { AddStockModal } from './AddStockModal';

type StockFilter = 'all' | StockLevel;

const HISTORY_BADGE_MAP: Record<
  StockHistoryItem['type'],
  { label: string; className: string }
> = {
  ingreso: {
    label: 'Ingreso',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  venta: {
    label: 'Venta',
    className:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  fallada: {
    label: 'Taza Fallada',
    className:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  ajuste: {
    label: 'Ajuste',
    className:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  reversion: {
    label: 'Reversión',
    className:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

export const StockView: React.FC = () => {
  const { products, adjustProductStock } = useMuggy();

  const [filter, setFilter] = useState<StockFilter>('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Todas');
  const [showInactive, setShowInactive] = useState(false);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<
    string | undefined
  >(undefined);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['Todas', ...Array.from(set)];
  }, [products]);

  const baseProducts = useMemo(
    () => (showInactive ? products : products.filter((p) => p.active)),
    [products, showInactive]
  );

  const summary = useMemo(() => {
    let critical = 0;
    let low = 0;
    let ok = 0;
    let untracked = 0;
    let totalUnits = 0;

    baseProducts.forEach((p) => {
      const level = getStockLevel(p.stock);
      if (level === 'critical') critical += 1;
      else if (level === 'low') low += 1;
      else if (level === 'ok') ok += 1;
      else untracked += 1;

      if (isStockTracked(p.stock)) {
        totalUnits += p.stock;
      }
    });

    return { critical, low, ok, untracked, totalUnits };
  }, [baseProducts]);

  const filteredProducts = useMemo(() => {
    const levelOrder: Record<StockLevel, number> = {
      critical: 0,
      low: 1,
      ok: 2,
      untracked: 3,
    };

    const q = search.trim().toLowerCase();

    return baseProducts
      .filter((p) => {
        if (filter !== 'all' && getStockLevel(p.stock) !== filter) return false;
        if (categoryFilter !== 'Todas' && p.category !== categoryFilter) {
          return false;
        }
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.category.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const lvlA = getStockLevel(a.stock);
        const lvlB = getStockLevel(b.stock);
        if (lvlA !== lvlB) return levelOrder[lvlA] - levelOrder[lvlB];
        const stockA = isStockTracked(a.stock) ? a.stock : Number.MAX_SAFE_INTEGER;
        const stockB = isStockTracked(b.stock) ? b.stock : Number.MAX_SAFE_INTEGER;
        if (stockA !== stockB) return stockA - stockB;
        return a.name.localeCompare(b.name);
      });
  }, [baseProducts, filter, categoryFilter, search]);

  const openAddForProduct = (prodId?: string) => {
    setSelectedProductId(prodId);
    setAddModalOpen(true);
  };

  const latestHistoryProduct = useMemo(() => {
    if (!historyProduct) return null;
    return products.find((p) => p.id === historyProduct.id) || historyProduct;
  }, [products, historyProduct]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Control de Stock
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Se descuenta automáticamente con cada venta y taza fallada.{' '}
            <span className="font-medium text-amber-600 dark:text-amber-400">
              Amarillo &lt; {STOCK_LOW_EXCLUSIVE_MAX} u.
            </span>{' '}
            ·{' '}
            <span className="font-medium text-rose-600 dark:text-rose-400">
              Rojo ≤ {STOCK_CRITICAL_MAX} u.
            </span>{' '}
            ·{' '}
            <span className="font-medium text-emerald-600 dark:text-emerald-400">
              Verde {STOCK_LOW_EXCLUSIVE_MAX}+ u.
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => openAddForProduct(undefined)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
        >
          <PackagePlus className="h-4 w-4" />
          Agregar Stock
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <button
          type="button"
          onClick={() =>
            setFilter((prev) => (prev === 'critical' ? 'all' : 'critical'))
          }
          className={`rounded-2xl border p-4 text-left transition ${
            filter === 'critical'
              ? 'border-rose-400 bg-rose-50 ring-2 ring-rose-500/20 dark:border-rose-700 dark:bg-rose-950/40'
              : summary.critical > 0
              ? 'border-rose-200 bg-rose-50/70 hover:border-rose-300 dark:border-rose-900/60 dark:bg-rose-950/20'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">
              Crítico (≤ {STOCK_CRITICAL_MAX} u.)
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-rose-600 dark:text-rose-400">
            {summary.critical}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.critical === 1 ? 'producto urgente' : 'productos urgentes'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === 'low' ? 'all' : 'low'))}
          className={`rounded-2xl border p-4 text-left transition ${
            filter === 'low'
              ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-500/20 dark:border-amber-700 dark:bg-amber-950/40'
              : summary.low > 0
              ? 'border-amber-200 bg-amber-50/70 hover:border-amber-300 dark:border-amber-900/60 dark:bg-amber-950/20'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
              Stock Bajo (&lt; {STOCK_LOW_EXCLUSIVE_MAX} u.)
            </span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            {summary.low}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            entre 3 y 5 unidades
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === 'ok' ? 'all' : 'ok'))}
          className={`rounded-2xl border p-4 text-left transition ${
            filter === 'ok'
              ? 'border-emerald-400 bg-emerald-50 ring-2 ring-emerald-500/20 dark:border-emerald-700 dark:bg-emerald-950/40'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
              Stock OK ({STOCK_LOW_EXCLUSIVE_MAX}+ u.)
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {summary.ok}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            con stock saludable
          </p>
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total en Stock
            </span>
            <Boxes className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.totalUnits} u.
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.untracked > 0
              ? `${summary.untracked} sin cargar aún`
              : 'todos los productos cargados'}
          </p>
        </div>
      </div>

      {/* Filtros y búsqueda */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `Todos (${baseProducts.length})` },
              { id: 'critical', label: `Crítico ≤2 (${summary.critical})` },
              { id: 'low', label: `Bajo <6 (${summary.low})` },
              { id: 'ok', label: `OK 6+ (${summary.ok})` },
              ...(summary.untracked > 0
                ? [
                    {
                      id: 'untracked' as const,
                      label: `Sin cargar (${summary.untracked})`,
                    },
                  ]
                : []),
            ] as Array<{ id: StockFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto o categoría..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'Todas' ? 'Todas las categorías' : cat}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Mostrar inactivos
          </label>
        </div>
      </div>

      {/* Lista de productos */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <Package className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
            No hay productos que coincidan con este filtro
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Podés cambiar los filtros o agregar stock desde el botón superior.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((prod) => {
            const tracked = isStockTracked(prod.stock);
            const meta = getStockStatusMeta(prod.stock);
            const lastMovement = prod.stockHistory?.[0];

            return (
              <div
                key={prod.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 shadow-sm transition ${meta.cardClass}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600 shadow-xs dark:bg-slate-800/80 dark:text-slate-300">
                        {prod.category}
                      </span>
                      {!prod.active && (
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                          Inactivo
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 truncate text-base font-bold text-slate-900 dark:text-white">
                      {prod.name}
                    </h3>
                  </div>

                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                </div>

                {/* Stock display + quick +/- */}
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-white/80 p-3 dark:bg-slate-950/40">
                  <div>
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Disponible
                    </span>
                    <span
                      className={`text-2xl font-extrabold tracking-tight ${meta.numberClass}`}
                    >
                      {tracked ? `${prod.stock} u.` : 'Sin cargar'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      title="Descontar 1 unidad"
                      disabled={!tracked || (prod.stock ?? 0) <= 0}
                      onClick={() =>
                        adjustProductStock(
                          prod.id,
                          -1,
                          'ajuste',
                          'Ajuste rápido (-1 u.)'
                        )
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Sumar 1 unidad"
                      onClick={() =>
                        adjustProductStock(
                          prod.id,
                          1,
                          'ingreso',
                          'Ingreso rápido (+1 u.)'
                        )
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Último movimiento + acciones */}
                <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                  <div className="min-w-0 flex-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {lastMovement ? (
                      <p className="truncate">
                        Último:{' '}
                        <span className="font-semibold">
                          {lastMovement.delta > 0
                            ? `+${lastMovement.delta}`
                            : lastMovement.delta}{' '}
                          u.
                        </span>{' '}
                        ({formatShortDate(lastMovement.date)})
                      </p>
                    ) : (
                      <p>Sin movimientos registrados</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHistoryProduct(prod)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      title="Ver historial de stock"
                    >
                      <History className="h-3.5 w-3.5" />
                      Historial
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddForProduct(prod.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                    >
                      <PackagePlus className="h-3.5 w-3.5" />
                      Cargar
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Agregar / Actualizar Stock */}
      <AddStockModal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        initialProductId={selectedProductId}
      />

      {/* Modal Historial de Stock */}
      {latestHistoryProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-4"
          onClick={() => setHistoryProduct(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Historial de Stock — {latestHistoryProduct.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Stock actual:{' '}
                  <strong>
                    {isStockTracked(latestHistoryProduct.stock)
                      ? `${latestHistoryProduct.stock} u.`
                      : 'Sin cargar'}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryProduct(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {!latestHistoryProduct.stockHistory ||
              latestHistoryProduct.stockHistory.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Todavía no hay movimientos de stock registrados para este
                  producto.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {latestHistoryProduct.stockHistory.map((item) => {
                    const badge = HISTORY_BADGE_MAP[item.type];
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {formatShortDate(item.date)}
                            </span>
                          </div>
                          {item.note && (
                            <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
                              {item.note}
                            </p>
                          )}
                        </div>

                        <div className="text-right">
                          <span
                            className={`text-sm font-bold ${
                              item.delta > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : item.delta < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {item.delta > 0 ? `+${item.delta}` : item.delta} u.
                          </span>
                          <span className="block text-[11px] text-slate-400">
                            Quedó: {item.resultingStock} u.
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
