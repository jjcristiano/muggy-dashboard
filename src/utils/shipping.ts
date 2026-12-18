import type { ShippingCarrier } from '../types';

export const DEFAULT_SHIPPING_CARRIER: ShippingCarrier = 'Correo Argentino';

export const SHIPPING_CARRIERS: ShippingCarrier[] = [
  'Correo Argentino',
  'Andreani',
];

export function normalizeShippingCarrier(
  carrier?: string
): ShippingCarrier {
  return carrier === 'Andreani' ? 'Andreani' : 'Correo Argentino';
}

export function normalizeTrackingNumber(
  carrier: ShippingCarrier | string | undefined,
  rawCode?: string
): string {
  const trimmed = (rawCode || '').trim();
  if (!trimmed) return '';
  if (normalizeShippingCarrier(carrier) === 'Andreani') {
    return trimmed.replace(/[\s-]+/g, '');
  }
  return trimmed.replace(/[\s.]+/g, '');
}

export function getTrackingUrl(
  carrier: ShippingCarrier | string | undefined,
  trackingNumber?: string
): string {
  const effectiveCarrier = normalizeShippingCarrier(carrier);
  const clean = normalizeTrackingNumber(effectiveCarrier, trackingNumber);

  if (effectiveCarrier === 'Andreani') {
    return clean
      ? `https://www.andreani.com/envio/${encodeURIComponent(clean)}`
      : 'https://www.andreani.com/?tab=seguir-envio';
  }

  return clean
    ? `https://www.correoargentino.com.ar/formularios/e-commerce?id=${encodeURIComponent(clean)}`
    : 'https://www.correoargentino.com.ar/formularios/e-commerce';
}

export function copyTrackingToClipboard(
  carrier: ShippingCarrier | string | undefined,
  trackingNumber?: string
): void {
  const clean = normalizeTrackingNumber(carrier, trackingNumber);
  if (!clean || typeof navigator === 'undefined' || !navigator.clipboard) {
    return;
  }
  navigator.clipboard.writeText(clean).catch(() => {});
}
