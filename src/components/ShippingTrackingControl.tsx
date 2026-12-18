import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Edit3, ExternalLink, Truck, X } from 'lucide-react';
import { useMuggy } from '../context/MuggyContext';
import { Sale, ShippingCarrier } from '../types';
import {
  copyTrackingToClipboard,
  getTrackingUrl,
  normalizeShippingCarrier,
  SHIPPING_CARRIERS,
} from '../utils/shipping';

interface ShippingTrackingModalProps {
  sale: Sale | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ShippingTrackingModal: React.FC<ShippingTrackingModalProps> = ({
  sale,
  isOpen,
  onClose,
}) => {
  const { updateShippingDetails } = useMuggy();

  const [carrier, setCarrier] = useState<ShippingCarrier>('Correo Argentino');
  const [tracking, setTracking] = useState('');

  useEffect(() => {
    if (!isOpen || !sale) return;
    setCarrier(normalizeShippingCarrier(sale.shippingCarrier));
    setTracking(sale.trackingNumber || '');
  }, [isOpen, sale]);

  if (!isOpen || !sale) return null;

  const trimmedTracking = tracking.trim();
  const carrierShort =
    carrier === 'Correo Argentino' ? 'Correo Argentino' : 'Andreani';

  const saveShipping = (openTracker = false) => {
    updateShippingDetails(sale.id, {
      orderStatus: 'Enviado',
      shippingCarrier: carrier,
      trackingNumber: trimmedTracking,
    });
    if (openTracker && trimmedTracking) {
      copyTrackingToClipboard(carrier, trimmedTracking);
      const url = getTrackingUrl(carrier, trimmedTracking);
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveShipping(false);
  };

  return createPortal(
    <div
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-indigo-100 overflow-hidden"
      >
        <div className="bg-gradient-to-r from-indigo-600 to-sky-500 px-5 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base leading-tight">
                Datos de Envío
              </h3>
              <p className="text-[11px] text-white/90 truncate max-w-[230px]">
                {sale.clientName || sale.productName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/20 hover:bg-white/30"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
              1. ¿Por qué correo enviás?
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SHIPPING_CARRIERS.map((c) => {
                const active = carrier === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCarrier(c)}
                    className={`py-3 px-3 rounded-2xl text-xs sm:text-sm font-bold border-2 transition-all ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
              2. N° de seguimiento (opcional)
            </label>
            <input
              type="text"
              autoFocus
              value={tracking}
              onChange={(e) => setTracking(e.target.value)}
              placeholder={
                carrier === 'Andreani'
                  ? 'Ej: 360003267034370 (podés cargarlo después)'
                  : 'Ej: 00009492298G56X00ICC901 (podés cargarlo después)'
              }
              className="w-full px-3.5 py-2.5 rounded-2xl border-2 border-slate-200 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-900 bg-white"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Si todavía no tenés el código, podés guardarlo ahora y sumarlo después.
            </p>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-3 rounded-2xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
              >
                Cerrar
              </button>
              <button
                type="submit"
                className="flex-1 py-3 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-display font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm transition-colors"
              >
                <Check className="w-4 h-4" />
                {trimmedTracking
                  ? 'Guardar seguimiento'
                  : `Guardar (${carrierShort})`}
              </button>
            </div>

            {trimmedTracking && (
              <button
                type="button"
                onClick={() => saveShipping(true)}
                className="w-full py-2.5 px-4 rounded-2xl bg-sky-50 hover:bg-sky-100 text-indigo-700 border border-indigo-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Guardar y rastrear en {carrierShort}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

interface ShippingTrackingBadgeProps {
  sale: Sale;
  variant?: 'table' | 'mobile' | 'compact';
  onEditTracking?: (sale: Sale) => void;
}

export const ShippingTrackingBadge: React.FC<ShippingTrackingBadgeProps> = ({
  sale,
  variant = 'table',
  onEditTracking,
}) => {
  const [selfModalOpen, setSelfModalOpen] = useState(false);

  const carrier = normalizeShippingCarrier(sale.shippingCarrier);
  const tracking = (sale.trackingNumber || '').trim();
  const trackingUrl = getTrackingUrl(carrier, tracking);

  const handleOpenEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onEditTracking) {
      onEditTracking(sale);
    } else {
      setSelfModalOpen(true);
    }
  };

  if (variant === 'compact') {
    return (
      <>
        {tracking ? (
          <a
            href={trackingUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              copyTrackingToClipboard(carrier, tracking);
            }}
            title={`Rastrear envío por ${carrier}: ${tracking}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-bold transition-colors shrink-0"
          >
            <Truck className="w-3 h-3 shrink-0" />
            <span>Rastrear envío</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={handleOpenEdit}
            title={`Envío por ${carrier} — tocar para cargar N° de seguimiento`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-200 text-[10px] font-bold transition-colors shrink-0"
          >
            <Truck className="w-3 h-3 shrink-0" />
            <span>+ Seguimiento</span>
          </button>
        )}

        {!onEditTracking && (
          <ShippingTrackingModal
            sale={sale}
            isOpen={selfModalOpen}
            onClose={() => setSelfModalOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          variant === 'mobile'
            ? 'flex flex-wrap items-center gap-1.5 w-full pt-1'
            : 'mt-1.5 space-y-1'
        }
      >
        <div className="flex items-center justify-between gap-1 text-[10px] text-indigo-900/80 font-semibold">
          <span className="inline-flex items-center gap-1 truncate">
            <Truck className="w-3 h-3 text-indigo-600 shrink-0" />
            {carrier}
          </span>
          <button
            type="button"
            onClick={handleOpenEdit}
            title="Editar correo o N° de seguimiento"
            className="p-0.5 rounded text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 shrink-0"
          >
            <Edit3 className="w-3 h-3" />
          </button>
        </div>

        {tracking ? (
          <a
            href={trackingUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              copyTrackingToClipboard(carrier, tracking);
            }}
            title={`Rastrear ${tracking} en ${carrier}`}
            className={
              variant === 'mobile'
                ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors'
                : 'w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold transition-colors'
            }
          >
            <ExternalLink className="w-3 h-3 shrink-0" />
            <span>Rastrear envío</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={handleOpenEdit}
            className={
              variant === 'mobile'
                ? 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition-colors'
                : 'w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-bold transition-colors'
            }
          >
            + Cargar seguimiento
          </button>
        )}
      </div>

      {!onEditTracking && (
        <ShippingTrackingModal
          sale={sale}
          isOpen={selfModalOpen}
          onClose={() => setSelfModalOpen(false)}
        />
      )}
    </>
  );
};
