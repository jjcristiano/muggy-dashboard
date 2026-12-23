import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Boxes, Check, PackagePlus, Plus, X } from 'lucide-react';
import { useMuggy } from '../context/MuggyContext';
import { getStockStatusMeta, isStockTracked } from '../utils/stock';

interface AddStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialProductId?: string;
}

const QUICK_QUANTITIES = [6, 12, 24, 36, 50];

export const AddStockModal: React.FC<AddStockModalProps> = ({
  isOpen,
  onClose,
  initialProductId,
}) => {
  const { products, adjustProductStock, setProductStockLevel } = useMuggy();

  const sortedProducts = useMemo(() => {
    return [...products].sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      const aStock = isStockTracked(a.stock) ? a.stock : Number.MAX_SAFE_INTEGER;
      const bStock = isStockTracked(b.stock) ? b.stock : Number.MAX_SAFE_INTEGER;
      if (aStock !== bStock) return aStock - bStock;
      return a.name.localeCompare(b.name);
    });
  }, [products]);

  const [productId, setProductId] = useState<string>('');
  const [mode, setMode] = useState<'add' | 'set'>('add');
  const [quantity, setQuantity] = useState<number>(12);
  const [note, setNote] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const defaultId =
      (initialProductId &&
        products.some((p) => p.id === initialProductId) &&
        initialProductId) ||
      sortedProducts[0]?.id ||
      '';
    setProductId(defaultId);
    setMode('add');
    setQuantity(12);
    setNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialProductId]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId),
    [products, productId]
  );

  const groupedProducts = useMemo(() => {
    const groups = new Map<string, typeof sortedProducts>();
    sortedProducts.forEach((p) => {
      const cat = p.category || 'Otros';
      const arr = groups.get(cat) || [];
      arr.push(p);
      groups.set(cat, arr);
    });
    return Array.from(groups.entries());
  }, [sortedProducts]);

  if (!isOpen) return null;

  const currentStock = isStockTracked(selectedProduct?.stock)
    ? selectedProduct!.stock
    : 0;
  const currentMeta = getStockStatusMeta(selectedProduct?.stock);

  const parsedQty = Number.isFinite(Number(quantity))
    ? Math.round(Number(quantity))
    : 0;
  const safeQty = Math.max(0, parsedQty);
  const resultingStock =
    mode === 'add' ? currentStock + safeQty : safeQty;
  const resultingMeta = getStockStatusMeta(resultingStock);

  const canSubmit =
    Boolean(selectedProduct) &&
    (mode === 'add' ? safeQty > 0 : safeQty >= 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !canSubmit) return;

    const cleanNote = note.trim();
    if (mode === 'add') {
      adjustProductStock(
        selectedProduct.id,
        safeQty,
        'ingreso',
        cleanNote || `Ingreso de stock (+${safeQty} u.)`
      );
    } else {
      setProductStockLevel(
        selectedProduct.id,
        safeQty,
        cleanNote || `Stock fijado manualmente en ${safeQty} u.`
      );
    }
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#FF0080] via-[#FF4DA6] to-[#00C2FF] px-5 py-4 flex items-center justify-between text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/20 backdrop-blur">
              <PackagePlus className="h-5 w-5 text-white" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold leading-tight">
                Agregar / Actualizar Stock
              </h3>
              <p className="text-[11px] text-white/90">
                Elegí el producto y la cantidad a cargar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 bg-white/20 hover:bg-white/30 text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 p-5 bg-white overflow-y-auto flex-1"
        >
          {/* Selector de Producto */}
          <div>
            <label className="mb-1.5 block text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Producto
            </label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full rounded-2xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none transition focus:border-[#FF0080]"
              required
            >
              {groupedProducts.map(([category, items]) => (
                <optgroup key={category} label={`— ${category} —`}>
                  {items.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {!p.active ? ' (Inactivo)' : ''} —{' '}
                      {isStockTracked(p.stock)
                        ? `Stock: ${p.stock} u.`
                        : 'Sin cargar'}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Modo de carga */}
          <div>
            <label className="mb-1.5 block text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Tipo de carga
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('add');
                  if (quantity === 0) setQuantity(12);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                  mode === 'add'
                    ? 'bg-white text-[#FF0080] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Sumar stock
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('set');
                  setQuantity(currentStock);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                  mode === 'set'
                    ? 'bg-white text-[#00A8E8] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Boxes className="h-3.5 w-3.5" />
                Fijar stock exacto
              </button>
            </div>
          </div>

          {/* Cantidad */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                {mode === 'add' ? 'Cantidad a sumar (u.)' : 'Stock total (u.)'}
              </label>
              {mode === 'add' && (
                <span className="text-[11px] font-medium text-slate-400">
                  Accesos rápidos
                </span>
              )}
            </div>

            {mode === 'add' && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {QUICK_QUANTITIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuantity(q)}
                    className={`rounded-xl border px-3 py-1 text-xs font-bold transition ${
                      quantity === q
                        ? 'border-[#FF0080] bg-pink-50 text-[#FF0080]'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    +{q}
                  </button>
                ))}
              </div>
            )}

            <input
              type="number"
              min={mode === 'add' ? 1 : 0}
              step={1}
              value={Number.isNaN(quantity) ? '' : quantity}
              onChange={(e) =>
                setQuantity(
                  e.target.value === '' ? 0 : Math.max(0, Number(e.target.value))
                )
              }
              className="w-full rounded-2xl border-2 border-slate-200 bg-white px-3.5 py-2.5 font-display text-xl font-bold text-slate-900 outline-none transition focus:border-[#FF0080]"
              required
            />
          </div>

          {/* Vista previa con semáforo */}
          {selectedProduct && (
            <div
              className={`rounded-2xl border p-3.5 transition ${resultingMeta.cardClass}`}
            >
              <div className="flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="block font-semibold text-slate-600">
                    Stock actual
                  </span>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="font-display text-base font-bold text-slate-900">
                      {isStockTracked(selectedProduct.stock)
                        ? `${selectedProduct.stock} u.`
                        : 'Sin cargar'}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${currentMeta.badgeClass}`}
                    >
                      {currentMeta.label}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="block font-semibold text-slate-600">
                    Stock resultante
                  </span>
                  <div className="mt-1 flex items-center justify-end gap-1.5">
                    <span
                      className={`font-display text-lg font-extrabold ${resultingMeta.numberClass}`}
                    >
                      {resultingStock} u.
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${resultingMeta.badgeClass}`}
                    >
                      {resultingMeta.label}
                    </span>
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-600">
                Semáforo: <strong className="text-rose-700">Rojo</strong> ≤ 2 u. ·{' '}
                <strong className="text-amber-700">Amarillo</strong> &lt; 6 u. (3–5 u.) ·{' '}
                <strong className="text-emerald-700">Verde</strong> 6+ u.
              </p>
            </div>
          )}

          {/* Nota opcional */}
          <div>
            <label className="mb-1.5 block text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Nota (opcional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej: Compra a proveedor, reposición semanal..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#FF0080]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-600 transition hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF0080] to-[#FF3399] hover:from-[#E60073] hover:to-[#FF0080] px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-muggy transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              Guardar stock
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
