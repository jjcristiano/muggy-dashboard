import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Phone, Send, X } from 'lucide-react';
import { useMuggy } from '../context/MuggyContext';
import { Sale } from '../types';
import {
  buildPickupReadyMessage,
  buildShippedMessage,
  buildWhatsAppUrl,
  findClientForSale,
  formatWhatsAppPhoneAR,
} from '../utils/whatsapp';

export const WhatsAppIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    fillRule="evenodd"
    clipRule="evenodd"
    aria-hidden="true"
    className={className}
  >
    <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2zm5.79 14.07c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.91-1.26-4.81-4.18-4.96-4.38-.14-.2-1.18-1.57-1.18-3s.75-2.13 1.02-2.42c.27-.29.59-.36.79-.36.2 0 .4.01.57.01.18.01.43-.07.67.51.24.59.83 2.02.9 2.17.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.61.17.3.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.37 1.46.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.96.3.15.5.22.57.34.07.12.07.7-.17 1.38z" />
  </svg>
);

interface WhatsAppButtonProps {
  sale: Sale;
  variant?: 'table' | 'mobile' | 'iconOnly';
}

interface WhatsAppOrderActionButtonProps extends WhatsAppButtonProps {
  kind: 'pickup' | 'shipped';
}

const WhatsAppOrderActionButton: React.FC<WhatsAppOrderActionButtonProps> = ({
  sale,
  variant = 'table',
  kind,
}) => {
  const { visibleClients, settings, addClient, updateClient, updateSale } =
    useMuggy();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const matchedClient = findClientForSale(sale, visibleClients);
  const savedPhone = (matchedClient?.phone || '').trim();
  const hasSavedPhone = Boolean(formatWhatsAppPhoneAR(savedPhone));

  const defaultMessage =
    kind === 'shipped'
      ? buildShippedMessage(sale, settings.shippedMessageTemplate)
      : buildPickupReadyMessage(
          sale,
          settings.address,
          settings.pickupReadyMessageTemplate
        );

  const openModal = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPhoneInput(savedPhone);
    setNameInput(sale.clientName || matchedClient?.name || '');
    setMessageInput(defaultMessage);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleSaveAndSend = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const trimmedPhone = phoneInput.trim();
    if (!formatWhatsAppPhoneAR(trimmedPhone)) {
      setErrorMsg('Ingresá un número de WhatsApp válido (ej: 11 2345-6789).');
      return;
    }

    const trimmedName = nameInput.trim();
    const { id: _id, createdAt: _createdAt, ...salePayload } = sale;

    if (matchedClient) {
      updateClient(matchedClient.id, {
        phone: trimmedPhone,
        ...(trimmedName && matchedClient.name.startsWith('WhatsApp ')
          ? { name: trimmedName }
          : {}),
      });
      if (!sale.clientId || (trimmedName && !sale.clientName)) {
        updateSale(sale.id, {
          ...salePayload,
          clientId: matchedClient.id,
          clientName: trimmedName || matchedClient.name,
        });
      }
    } else {
      const created = addClient({
        name: trimmedName || `WhatsApp ${trimmedPhone}`,
        phone: trimmedPhone,
        instagram: '',
        notes:
          kind === 'shipped'
            ? 'Agendado al avisar envío por WhatsApp'
            : 'Agendado al avisar retiro por WhatsApp',
      });
      updateSale(sale.id, {
        ...salePayload,
        clientId: created.id,
        clientName: created.name,
      });
    }

    const url = buildWhatsAppUrl(trimmedPhone, messageInput || defaultMessage);
    setIsModalOpen(false);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const buttonClasses =
    variant === 'iconOnly'
      ? 'inline-flex items-center justify-center w-7 h-7 rounded-full bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#128C7E] border border-[#25D366]/40 transition-colors shrink-0'
      : variant === 'mobile'
      ? 'inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#E7FBF0] hover:bg-[#D1F7E2] text-[#128C7E] border border-[#25D366]/40 text-xs font-bold transition-colors'
      : 'w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-xl bg-[#E7FBF0] hover:bg-[#D1F7E2] text-[#128C7E] border border-[#25D366]/40 text-[10px] font-bold transition-colors';

  const tableLabel = kind === 'shipped' ? 'Avisar envío' : 'Avisar retiro';
  const modalTitle =
    kind === 'shipped' ? 'Avisar Pedido Enviado' : 'Avisar Pedido Listo';
  const tooltip =
    kind === 'shipped'
      ? hasSavedPhone
        ? `Mandar seguimiento por WhatsApp a ${savedPhone}`
        : 'Mandar código de seguimiento por WhatsApp'
      : hasSavedPhone
      ? `Avisar por WhatsApp a ${savedPhone} que está listo para retirar`
      : 'Avisar por WhatsApp que el pedido está listo para retirar';

  return (
    <>
      {hasSavedPhone ? (
        <a
          href={buildWhatsAppUrl(savedPhone, defaultMessage)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={tooltip}
          aria-label={tooltip}
          className={buttonClasses}
        >
          <WhatsAppIcon
            className={
              variant === 'iconOnly'
                ? 'w-4 h-4 text-[#25D366]'
                : 'w-3.5 h-3.5 text-[#25D366] shrink-0'
            }
          />
          {variant !== 'iconOnly' && (
            <span>{variant === 'mobile' ? 'WhatsApp' : tableLabel}</span>
          )}
        </a>
      ) : (
        <button
          type="button"
          onClick={openModal}
          title={tooltip}
          aria-label={tooltip}
          className={buttonClasses}
        >
          <WhatsAppIcon
            className={
              variant === 'iconOnly'
                ? 'w-4 h-4 text-[#25D366]'
                : 'w-3.5 h-3.5 text-[#25D366] shrink-0'
            }
          />
          {variant !== 'iconOnly' && (
            <span>{variant === 'mobile' ? 'WhatsApp' : tableLabel}</span>
          )}
        </button>
      )}

      {isModalOpen &&
        createPortal(
          <div
            onClick={(e) => {
              e.stopPropagation();
              setIsModalOpen(false);
            }}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-emerald-200 overflow-hidden"
            >
              <div className="bg-gradient-to-r from-[#128C7E] to-[#25D366] px-5 py-4 flex items-center justify-between text-white">
                <div className="flex items-center gap-2.5">
                  <WhatsAppIcon className="w-6 h-6 text-white shrink-0" />
                  <div>
                    <h3 className="font-display font-bold text-base leading-tight">
                      {modalTitle}
                    </h3>
                    <p className="text-[11px] text-white/90">
                      Este pedido todavía no tiene WhatsApp agendado
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="p-1 rounded-full bg-white/20 hover:bg-white/30"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveAndSend} className="p-5 space-y-3.5">
                {errorMsg && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {errorMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Cliente (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Nombre del cliente..."
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-bold uppercase text-emerald-700 mb-1">
                      <Phone className="w-3 h-3" />
                      WhatsApp *
                    </label>
                    <input
                      type="tel"
                      autoFocus
                      placeholder="Ej: 11 2345-6789"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-emerald-300 focus:border-emerald-500 outline-none text-xs font-bold bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Mensaje a enviar
                  </label>
                  <textarea
                    rows={6}
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white outline-none"
                  />
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="submit"
                    className="w-full py-3 rounded-2xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-display font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    Guardar número y abrir WhatsApp
                  </button>

                  <a
                    href={buildWhatsAppUrl('', messageInput || defaultMessage)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsModalOpen(false)}
                    className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir WhatsApp sin guardar (elegir chat allá)
                  </a>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const WhatsAppPickupButton: React.FC<WhatsAppButtonProps> = (props) => (
  <WhatsAppOrderActionButton {...props} kind="pickup" />
);

export const WhatsAppShippedButton: React.FC<WhatsAppButtonProps> = (props) => (
  <WhatsAppOrderActionButton {...props} kind="shipped" />
);
