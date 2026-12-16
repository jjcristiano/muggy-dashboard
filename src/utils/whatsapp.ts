import type { Client, Sale } from '../types';

/**
 * Busca el cliente asociado a una venta (por clientId o por coincidencia de nombre).
 */
export function findClientForSale(
  sale: Sale,
  clients: Client[]
): Client | undefined {
  if (sale.clientId) {
    const byId = clients.find((c) => c.id === sale.clientId);
    if (byId) return byId;
  }
  const trimmedName = (sale.clientName || '').trim().toLowerCase();
  if (trimmedName && trimmedName !== 'consumidor final') {
    return clients.find((c) => c.name.trim().toLowerCase() === trimmedName);
  }
  return undefined;
}

/**
 * Normaliza un número argentino (o internacional con '+') para enlaces wa.me.
 */
export function formatWhatsAppPhoneAR(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) return '';

  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  // Número internacional explícito que no es de Argentina (+54)
  if (trimmed.startsWith('+') && !digits.startsWith('54')) {
    return digits;
  }

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
    if (!digits.startsWith('54')) {
      return digits;
    }
  }

  if (digits.startsWith('54')) {
    if (digits.startsWith('5490')) {
      return `549${digits.slice(4)}`;
    }
    if (digits.startsWith('549')) {
      return digits;
    }
    if (digits.startsWith('540')) {
      return `549${digits.slice(3)}`;
    }
    return `549${digits.slice(2)}`;
  }

  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  // Ej: 11 15-6707-2851 -> 1167072851
  if (digits.startsWith('1115') && digits.length === 12) {
    digits = `11${digits.slice(4)}`;
  } else if (digits.startsWith('15') && digits.length === 10) {
    // Ej: 15 6707-2851 (AMBA sin el 11) -> 1167072851
    digits = `11${digits.slice(2)}`;
  }

  return `549${digits}`;
}

/**
 * Extrae el primer nombre amigable si es un cliente persona (evita nombres genéricos o institucionales).
 */
function getFriendlyFirstName(clientName?: string): string {
  const clean = (clientName || '').replace(/\s*\(DEMO\)\s*/gi, '').trim();
  if (
    !clean ||
    clean.toLowerCase() === 'consumidor final' ||
    /^whatsapp\b/i.test(clean)
  ) {
    return '';
  }

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';

  const first = words[0];
  const lowerFirst = first.toLowerCase();
  const institutionalPrefixes = [
    'jardin',
    'jardín',
    'escuela',
    'colegio',
    'instituto',
    'empresa',
    'club',
    'municipio',
    'municipalidad',
    'la',
    'el',
    'los',
    'las',
  ];

  if (institutionalPrefixes.includes(lowerFirst) || words.length >= 4) {
    return '';
  }

  return first;
}

/**
 * Genera el mensaje amigable e informal para avisar que el pedido está listo para retirar.
 */
export function buildPickupReadyMessage(
  sale: Sale,
  customAddress?: string
): string {
  const firstName = getFriendlyFirstName(sale.clientName);
  const greeting = firstName
    ? `¡Hola ${firstName}! ¿Cómo estás?`
    : '¡Hola! ¿Cómo estás?';

  const productDesc = `${sale.quantity}x ${sale.productName}${
    sale.variant ? ` - ${sale.variant}` : ''
  }`;

  const defaultSettingAddress = 'José C. Paz (Gaspar Campos 5875)';
  const pickupAddress =
    !customAddress || customAddress.trim() === defaultSettingAddress
      ? 'Gaspar Campos 5875, José C. Paz'
      : customAddress.trim();

  return [
    `${greeting}\nTe aviso que ya está listo tu pedido (${productDesc}).`,
    `Podés pasar a retirarlo de lunes a viernes de 8 a 21 hs por ${pickupAddress}. Porfa confirmame en qué horario pasarías así coordinamos!`,
    `Si preferís que sea con envío, avisame por acá y coordinamos la entrega.`,
  ].join('\n\n');
}

/**
 * Construye el link wa.me con el teléfono normalizado (si existe) y el texto prellenado.
 */
export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const normalizedPhone = formatWhatsAppPhoneAR(rawPhone);
  const encodedText = encodeURIComponent(message);
  if (normalizedPhone) {
    return `https://wa.me/${normalizedPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}
