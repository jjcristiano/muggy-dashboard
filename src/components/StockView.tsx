import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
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
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  venta: {
    label: 'Venta',
    className: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  fallada: {
    label: 'Taza Fallada',
    className: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  ajuste: {
    label: 'Ajuste',
    className: 'bg-amber-100 text-amber-900 border-amber-200',
  },
  reversion: {
    label: 'Reversión',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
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
      {/* Header estilo Muggy */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2">
            Control de Stock
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Se descuenta automáticamente con cada venta y taza fallada.{' '}
            <span className="font-bold text-amber-700">
              Amarillo &lt; {STOCK_LOW_EXCLUSIVE_MAX} u.
            </span>{' '}
            ·{' '}
            <span className="font-bold text-rose-700">
              Rojo ≤ {STOCK_CRITICAL_MAX} u.
            </span>{' '}
            ·{' '}
            <span className="font-bold text-emerald-700">
              Verde {STOCK_LOW_EXCLUSIVE_MAX}+ u.
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => openAddForProduct(undefined)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#FF0080] to-[#FF3399] hover:from-[#E60073] hover:to-[#FF0080] text-white font-bold text-xs sm:text-sm shadow-muggy hover:shadow-muggy-hover transition-all"
        >
          <PackagePlus className="w-4 h-4" />
          Agregar Stock
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() =>
            setFilter((prev) => (prev === 'critical' ? 'all' : 'critical'))
          }
          className={`rounded-3xl border p-4 text-left transition-all shadow-card ${
            filter === 'critical'
              ? 'border-rose-400 bg-rose-50 ring-2 ring-rose-500/20'
              : summary.critical > 0
              ? 'border-rose-200 bg-rose-50/75 hover:border-rose-300'
              : 'border-slate-200/80 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">
              Crítico (≤ {STOCK_CRITICAL_MAX} u.)
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-rose-700">
            {summary.critical}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {summary.critical === 1 ? 'producto urgente' : 'productos urgentes'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === 'low' ? 'all' : 'low'))}
          className={`rounded-3xl border p-4 text-left transition-all shadow-card ${
            filter === 'low'
              ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-500/20'
              : summary.low > 0
              ? 'border-amber-200 bg-amber-50/75 hover:border-amber-300'
              : 'border-slate-200/80 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
              Stock Bajo (&lt; {STOCK_LOW_EXCLUSIVE_MAX} u.)
            </span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-amber-700">
            {summary.low}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            entre 3 y 5 unidades
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === 'ok' ? 'all' : 'ok'))}
          className={`rounded-3xl border p-4 text-left transition-all shadow-card ${
            filter === 'ok'
              ? 'border-emerald-400 bg-emerald-50 ring-2 ring-emerald-500/20'
              : 'border-slate-200/80 bg-white hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
              Stock OK ({STOCK_LOW_EXCLUSIVE_MAX}+ u.)
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-emerald-700">
            {summary.ok}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">con stock saludable</p>
        </button>

        <div className="rounded-3xl border border-sky-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-700">
              Total en Stock
            </span>
            <Boxes className="w-4 h-4 text-[#00A8E8]" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-slate-900">
            {summary.totalUnits} u.
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {summary.untracked > 0
              ? `${summary.untracked} sin cargar aún`
              : 'todos los productos cargados'}
          </p>
        </div>
      </div>

      {/* Filtros y búsqueda */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-card space-y-3">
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
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                filter === tab.id
                  ? 'bg-[#FF0080] text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto o categoría..."
              className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF0080] outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-700 focus:border-[#FF0080] outline-none"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'Todas' ? 'Todas las categorías' : cat}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded text-[#FF0080] focus:ring-[#FF0080]"
            />
            Mostrar inactivos
          </label>
        </div>
      </div>

      {/* Lista de productos */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-card">
          <Package className="mx-auto w-10 h-10 text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-800">
            No hay productos que coincidan con este filtro
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Podés cambiar los filtros o agregar stock desde el botón superior.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProducts.map((prod) => {
            const tracked = isStockTracked(prod.stock);
            const meta = getStockStatusMeta(prod.stock);
            const lastMovement = prod.stockHistory?.[0];

            return (
              <div
                key={prod.id}
                className={`rounded-3xl border p-5 shadow-card transition-all flex flex-col justify-between ${
                  !prod.active ? 'opacity-70 ' : ''
                }${meta.cardClass}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200/70">
                        {prod.category}
                      </span>
                      {!prod.active && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                          Inactivo
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900 mt-1.5 truncate">
                      {prod.name}
                    </h3>
                  </div>

                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                </div>

                {/* Stock disponible + botones rápidos - / + */}
                <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-[#FDF9F5] border border-slate-200/70 p-3.5">
                  <div>
                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Disponible
                    </span>
                    <span
                      className={`font-display text-2xl font-bold tracking-tight ${meta.numberClass}`}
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
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 transition-colors"
                    >
                      <Minus className="w-4 h-4" />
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
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-pink-200 bg-pink-50 text-[#FF0080] hover:bg-pink-100 transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Último movimiento + acciones */}
                <div className="mt-4 pt-3 border-t border-slate-200/70 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 text-[11px] text-slate-600">
                    {lastMovement ? (
                      <p className="truncate">
                        Último:{' '}
                        <span className="font-bold text-slate-800">
                          {lastMovement.delta > 0
                            ? `+${lastMovement.delta}`
                            : lastMovement.delta}{' '}
                          u.
                        </span>{' '}
                        ({formatShortDate(lastMovement.date)})
                      </p>
                    ) : (
                      <p className="text-slate-400">Sin movimientos</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setHistoryProduct(prod)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:text-[#00A8E8] hover:border-sky-200 transition-colors"
                      title="Ver historial de stock"
                    >
                      <History className="w-3.5 h-3.5" />
                      Historial
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddForProduct(prod.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FF0080] to-[#FF3399] hover:from-[#E60073] hover:to-[#FF0080] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-all"
                    >
                      <PackagePlus className="w-3.5 h-3.5" />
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
      {latestHistoryProduct &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-4"
            onClick={() => setHistoryProduct(null)}
          >
            <div
              className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-gradient-to-r from-[#00A8E8] to-[#FF0080] px-6 py-4 flex items-center justify-between text-white shrink-0">
                <div>
                  <h3 className="font-display text-lg font-bold">
                    Historial de Stock — {latestHistoryProduct.name}
                  </h3>
                  <p className="text-xs text-white/90">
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
                  className="rounded-full p-1.5 bg-white/20 hover:bg-white/30 text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 bg-white">
                {!latestHistoryProduct.stockHistory ||
                latestHistoryProduct.stockHistory.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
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
                          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-xs font-semibold text-slate-600">
                                {formatShortDate(item.date)}
                              </span>
                            </div>
                            {item.note && (
                              <p className="mt-1 truncate text-xs text-slate-700">
                                {item.note}
                              </p>
                            )}
                          </div>

                          <div className="text-right shrink-0">
                            <span
                              className={`text-sm font-extrabold ${
                                item.delta > 0
                                  ? 'text-emerald-700'
                                  : item.delta < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-700'
                              }`}
                            >
                              {item.delta > 0 ? `+${item.delta}` : item.delta} u.
                            </span>
                            <span className="block text-[11px] font-medium text-slate-500">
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
          </div>,
          document.body
        )}
    </div>
  );
};
