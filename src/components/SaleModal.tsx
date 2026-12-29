import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Box,
  Candy,
  Check,
  Coins,
  ExternalLink,
  PackageCheck,
  PackageX,
  Phone,
  Plus,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useMuggy } from '../context/MuggyContext';
import {
  PackagingMode,
  PaymentStatus,
  Product,
  Sale,
  SaleAddon,
  SaleItem,
  SaleModality,
  SalePackagingItemSnapshot,
  ShippingCarrier,
} from '../types';
import { getSaleItems, isDefectiveSale } from '../utils/analytics';
import { formatARS, formatShortDate, getTodayAR } from '../utils/formatters';
import { getStockStatusMeta, isStockTracked } from '../utils/stock';
import {
  copyTrackingToClipboard,
  DEFAULT_SHIPPING_CARRIER,
  getTrackingUrl,
  normalizeShippingCarrier,
  SHIPPING_CARRIERS,
} from '../utils/shipping';
import {
  buildShippedMessage,
  buildWhatsAppUrl,
  formatWhatsAppPhoneAR,
} from '../utils/whatsapp';

interface SaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingSale?: Sale | null;
  initialMode?: 'normal' | 'fallada';
}

interface ModalSaleItem {
  id: string;
  productId: string;
  variant: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  manualPrice: boolean;
}

const MODALITIES: SaleModality[] = [
  'Minorista con presentación',
  'Mayorista con presentación',
  'Mayorista sin presentación',
  'Venta personalizada',
];

function createEmptyItemId(): string {
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const SaleModal: React.FC<SaleModalProps> = ({
  isOpen,
  onClose,
  editingSale,
  initialMode = 'normal',
}) => {
  const {
    products,
    packagingComponents,
    standardPackagingCost,
    visibleClients,
    settings,
    addSale,
    updateSale,
    addClient,
    updateClient,
  } = useMuggy();

  const activeProducts = products.filter((p) => p.active && !p.isAddon);
  const addonCatalogProducts = products.filter((p) => p.active && p.isAddon);
  const activePackagingComponents = packagingComponents.filter((c) => c.active);
  const defaultSaleChannel =
    settings.saleChannels.find((ch) => ch.toLowerCase() === 'whatsapp') ||
    settings.saleChannels[0] ||
    'WhatsApp';

  const [entryMode, setEntryMode] = useState<'normal' | 'fallada'>(initialMode);
  const sendShippedWhatsAppRef = useRef(false);

  // Modo Taza Fallada (1 producto + 1 observación, pérdida = solo costo del producto)
  const [defectiveProductId, setDefectiveProductId] = useState<string>(
    activeProducts[0]?.id || ''
  );
  const [defectiveQty, setDefectiveQty] = useState<number>(1);
  const [defectiveUnitCost, setDefectiveUnitCost] = useState<number>(
    activeProducts[0]?.unitCost || 0
  );
  const [defectiveObservation, setDefectiveObservation] = useState<string>('');
  const [defectiveDate, setDefectiveDate] = useState<string>(getTodayAR());
  const [showDefectiveExtra, setShowDefectiveExtra] = useState<boolean>(false);

  // Pasos rápidos Mobile-First: Lista de productos combinables en el mismo pedido
  const [items, setItems] = useState<ModalSaleItem[]>(() => {
    const firstProd = activeProducts[0];
    return [
      {
        id: 'item-init',
        productId: firstProd?.id || '',
        variant: '',
        quantity: 1,
        unitPrice: firstProd ? firstProd.unitPrice : 0,
        unitCost: firstProd ? firstProd.unitCost : 0,
        manualPrice: false,
      },
    ];
  });
  const [saleModality, setSaleModality] = useState<SaleModality>(
    'Minorista con presentación'
  );
  const [packagingMode, setPackagingMode] =
    useState<PackagingMode>('con_presentacion');
  const [customSelectedPkgIds, setCustomSelectedPkgIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<string>(
    settings.paymentMethods[0] || 'Transferencia'
  );
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Seña');
  const [depositAmount, setDepositAmount] = useState<number>(0);

  // Detalles adicionales opcionales (siempre visibles para carga rápida)
  const [date, setDate] = useState(getTodayAR());
  const [clientId, setClientId] = useState<string>('');
  const [clientName, setClientName] = useState<string>('');
  const [discount, setDiscount] = useState<number>(0);
  const [otherCosts, setOtherCosts] = useState<number>(0);
  const [addons, setAddons] = useState<SaleAddon[]>([]);
  const [orderStatus, setOrderStatus] = useState<string>(
    settings.orderStatuses[2] || 'En producción'
  );
  const [shippingCarrier, setShippingCarrier] = useState<ShippingCarrier>(
    DEFAULT_SHIPPING_CARRIER
  );
  const [trackingNumber, setTrackingNumber] = useState<string>('');
  const [showOptionalShipping, setShowOptionalShipping] =
    useState<boolean>(false);
  const [saleChannel, setSaleChannel] = useState<string>(defaultSaleChannel);
  const [notes, setNotes] = useState<string>('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // En modo edición, si queremos conservar exactamente el snapshot histórico de packaging
  const [historicalPkgSnapshot, setHistoricalPkgSnapshot] = useState<
    SalePackagingItemSnapshot[] | null
  >(null);

  // Precio automático de cada modelo considerando la cantidad total combinada del pedido
  const getAutoUnitPrice = (
    prod: Product | undefined,
    totalUnits: number,
    modality: SaleModality,
    forceRetail = false
  ): number => {
    if (!prod || prod.isCustomPrice) return 0;
    if (forceRetail) return prod.unitPrice;
    const isWholesaleModality =
      modality === 'Mayorista con presentación' ||
      modality === 'Mayorista sin presentación';
    if (
      prod.bulkPrice !== null &&
      (isWholesaleModality || totalUnits >= (prod.bulkMinQty || 2))
    ) {
      return prod.bulkPrice;
    }
    return prod.unitPrice;
  };

  const applyAutoPricingToItems = (
    nextItems: ModalSaleItem[],
    nextModality: SaleModality,
    forceRetail = false
  ): ModalSaleItem[] => {
    const totalUnits = nextItems.reduce(
      (sum, it) => sum + (Number(it.quantity) || 0),
      0
    );
    return nextItems.map((it) => {
      const prod = products.find((p) => p.id === it.productId);
      if (!prod || prod.isCustomPrice || it.manualPrice) return it;
      return {
        ...it,
        unitPrice: getAutoUnitPrice(prod, totalUnits, nextModality, forceRetail),
      };
    });
  };

  // Inicializar estado al abrir el modal
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    const firstProd = activeProducts[0];

    if (editingSale) {
      const editingIsDefective = isDefectiveSale(editingSale);
      setEntryMode(editingIsDefective ? 'fallada' : 'normal');

      if (editingIsDefective) {
        const firstItem = getSaleItems(editingSale)[0];
        setDefectiveProductId(firstItem?.productId || firstProd?.id || '');
        setDefectiveQty(Math.max(1, Number(firstItem?.quantity ?? editingSale.quantity) || 1));
        setDefectiveUnitCost(
          Number(firstItem?.unitCost ?? editingSale.unitCost) || 0
        );
        setDefectiveObservation(editingSale.notes || '');
        setDefectiveDate(editingSale.date || getTodayAR());
        setShowDefectiveExtra(false);
      } else {
        setDefectiveProductId(firstProd?.id || '');
        setDefectiveQty(1);
        setDefectiveUnitCost(firstProd?.unitCost || 0);
        setDefectiveObservation('');
        setDefectiveDate(getTodayAR());
        setShowDefectiveExtra(false);
      }

      setDate(editingSale.date);
      const matchedClient = visibleClients.find(
        (c) =>
          (editingSale.clientId && c.id === editingSale.clientId) ||
          (editingSale.clientName &&
            c.name.toLowerCase() === editingSale.clientName.toLowerCase())
      );
      setClientId(editingSale.clientId || matchedClient?.id || '');
      setClientName(editingSale.clientName || '');
      setNewClientPhone(matchedClient?.phone || '');

      const loadedItems: ModalSaleItem[] = getSaleItems(editingSale).map(
        (it, idx) => {
          const prod = products.find((p) => p.id === it.productId);
          const isStandardPrice = Boolean(
            prod &&
              !prod.isCustomPrice &&
              (it.unitPrice === prod.unitPrice ||
                (prod.bulkPrice !== null && it.unitPrice === prod.bulkPrice))
          );
          return {
            id: it.id || `${editingSale.id}-item-${idx}`,
            productId: it.productId,
            variant: it.variant || '',
            quantity: Math.max(1, Number(it.quantity) || 1),
            unitPrice: Number(it.unitPrice) || 0,
            unitCost: Number(it.unitCost) || 0,
            manualPrice: !isStandardPrice,
          };
        }
      );
      setItems(loadedItems);

      setSaleModality(
        editingSale.saleModality || 'Minorista con presentación'
      );
      const mode: PackagingMode =
        editingSale.packagingMode || 'con_presentacion';
      setPackagingMode(mode);

      if (
        editingSale.packagingItemsSnapshot &&
        editingSale.packagingItemsSnapshot.length > 0
      ) {
        setHistoricalPkgSnapshot(editingSale.packagingItemsSnapshot);
        setCustomSelectedPkgIds(
          editingSale.packagingItemsSnapshot.map((i) => i.componentId)
        );
      } else {
        setHistoricalPkgSnapshot(null);
        setCustomSelectedPkgIds(
          activePackagingComponents
            .filter((c) => c.defaultIncluded)
            .map((c) => c.id)
        );
      }

      setDiscount(editingSale.discount || 0);
      setOtherCosts(editingSale.otherCosts || 0);
      setAddons(editingSale.addons || []);
      setPaymentMethod(editingSale.paymentMethod);
      setPaymentStatus(editingSale.paymentStatus);
      setDepositAmount(editingSale.depositAmount);
      setOrderStatus(
        editingIsDefective ? 'En producción' : editingSale.orderStatus
      );
      setShippingCarrier(normalizeShippingCarrier(editingSale.shippingCarrier));
      setTrackingNumber(editingSale.trackingNumber || '');
      setShowOptionalShipping(
        Boolean(editingSale.shippingCarrier || editingSale.trackingNumber)
      );
      setSaleChannel(editingSale.saleChannel || defaultSaleChannel);
      setNotes(editingSale.notes || '');
    } else {
      setEntryMode(initialMode);
      setDefectiveProductId(firstProd?.id || '');
      setDefectiveQty(1);
      setDefectiveUnitCost(firstProd?.unitCost || 0);
      setDefectiveObservation('');
      setDefectiveDate(getTodayAR());
      setShowDefectiveExtra(false);

      setDate(getTodayAR());
      setClientId('');
      setClientName('');
      setNewClientPhone('');
      setItems([
        {
          id: createEmptyItemId(),
          productId: firstProd?.id || '',
          variant: '',
          quantity: 1,
          unitPrice: firstProd ? firstProd.unitPrice : 0,
          unitCost: firstProd ? firstProd.unitCost : 0,
          manualPrice: false,
        },
      ]);
      setSaleModality('Minorista con presentación');
      setPackagingMode('con_presentacion');
      setHistoricalPkgSnapshot(null);
      setCustomSelectedPkgIds(
        activePackagingComponents
          .filter((c) => c.defaultIncluded)
          .map((c) => c.id)
      );
      setDiscount(0);
      setOtherCosts(0);
      setAddons([]);
      setPaymentMethod('Transferencia');
      setPaymentStatus('Seña');
      setDepositAmount(0);
      setOrderStatus('En producción');
      setShippingCarrier(DEFAULT_SHIPPING_CARRIER);
      setTrackingNumber('');
      setShowOptionalShipping(false);
      setSaleChannel(defaultSaleChannel);
      setNotes('');
    }
  }, [isOpen, editingSale, initialMode]);

  const totalQuantity = items.reduce(
    (sum, it) => sum + (Number(it.quantity) || 0),
    0
  );

  // Sincroniza modalidad y precios promocionales cuando cambia el total de unidades combinadas
  const commitItemsAndRecalculate = (
    rawItems: ModalSaleItem[],
    currentModality = saleModality
  ) => {
    const nextTotalUnits = rawItems.reduce(
      (sum, it) => sum + (Number(it.quantity) || 0),
      0
    );
    let nextModality = currentModality;
    if (
      nextTotalUnits >= 2 &&
      currentModality === 'Minorista con presentación'
    ) {
      nextModality = 'Mayorista con presentación';
      setSaleModality(nextModality);
    } else if (
      nextTotalUnits === 1 &&
      currentModality === 'Mayorista con presentación'
    ) {
      nextModality = 'Minorista con presentación';
      setSaleModality(nextModality);
    }

    setItems(applyAutoPricingToItems(rawItems, nextModality));
  };

  const handleItemProductChange = (itemId: string, newProdId: string) => {
    const prod = products.find((p) => p.id === newProdId);
    const updated = items.map((it) => {
      if (it.id !== itemId) return it;
      return {
        ...it,
        productId: newProdId,
        variant: '',
        unitCost: prod ? prod.unitCost : 0,
        unitPrice: prod
          ? getAutoUnitPrice(prod, totalQuantity, saleModality)
          : 0,
        manualPrice: false,
      };
    });
    commitItemsAndRecalculate(updated);
  };

  const handleItemQuantityChange = (itemId: string, newQty: number) => {
    const validQty = Math.max(1, Number(newQty) || 1);
    const updated = items.map((it) =>
      it.id === itemId ? { ...it, quantity: validQty } : it
    );
    commitItemsAndRecalculate(updated);
  };

  const handleItemVariantChange = (itemId: string, variantVal: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId ? { ...it, variant: variantVal } : it
      )
    );
  };

  const handleItemUnitPriceChange = (
    itemId: string,
    nextPrice: number,
    manualFlag?: boolean
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const prod = products.find((p) => p.id === it.productId);
        const autoPrice = getAutoUnitPrice(prod, totalQuantity, saleModality);
        const isManual =
          manualFlag !== undefined
            ? manualFlag
            : Boolean(prod?.isCustomPrice) || nextPrice !== autoPrice;
        return {
          ...it,
          unitPrice: Math.max(0, Number(nextPrice) || 0),
          manualPrice: isManual,
        };
      })
    );
  };

  const handleItemUnitCostChange = (itemId: string, nextCost: number) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? { ...it, unitCost: Math.max(0, Number(nextCost) || 0) }
          : it
      )
    );
  };

  const handleAddItem = () => {
    if (activeProducts.length === 0) return;
    const usedIds = new Set(items.map((it) => it.productId));
    const suggestedProd =
      activeProducts.find((p) => !usedIds.has(p.id)) ||
      activeProducts[1] ||
      activeProducts[0];

    const newItem: ModalSaleItem = {
      id: createEmptyItemId(),
      productId: suggestedProd.id,
      variant: '',
      quantity: 1,
      unitPrice: suggestedProd.unitPrice,
      unitCost: suggestedProd.unitCost,
      manualPrice: false,
    };

    commitItemsAndRecalculate([...items, newItem]);
  };

  const handleRemoveItem = (itemId: string) => {
    if (items.length <= 1) return;
    const remaining = items.filter((it) => it.id !== itemId);
    commitItemsAndRecalculate(remaining);
  };

  const handleModalityChange = (nextModality: SaleModality) => {
    setSaleModality(nextModality);
    setHistoricalPkgSnapshot(null);

    if (nextModality === 'Minorista con presentación') {
      setPackagingMode('con_presentacion');
      setItems((prev) =>
        prev.map((it) => {
          const prod = products.find((p) => p.id === it.productId);
          if (!prod || prod.isCustomPrice) return it;
          return {
            ...it,
            unitPrice: prod.unitPrice,
            manualPrice: totalQuantity >= (prod.bulkMinQty || 2),
          };
        })
      );
    } else if (
      nextModality === 'Mayorista con presentación' ||
      nextModality === 'Mayorista sin presentación'
    ) {
      setPackagingMode(
        nextModality === 'Mayorista sin presentación'
          ? 'sin_presentacion'
          : 'con_presentacion'
      );
      setItems((prev) => {
        const bumped =
          totalQuantity < 2 && prev.length > 0
            ? prev.map((it, idx) =>
                idx === 0 ? { ...it, quantity: 2 } : it
              )
            : prev;
        const resetManual = bumped.map((it) => {
          const prod = products.find((p) => p.id === it.productId);
          if (!prod || prod.isCustomPrice) return it;
          return { ...it, manualPrice: false };
        });
        return applyAutoPricingToItems(resetManual, nextModality);
      });
    } else {
      // Venta personalizada
      setPackagingMode('personalizada');
    }
  };

  const handlePackagingModeChange = (mode: PackagingMode) => {
    setPackagingMode(mode);
    setHistoricalPkgSnapshot(null);
    if (mode === 'sin_presentacion' && saleModality === 'Mayorista con presentación') {
      setSaleModality('Mayorista sin presentación');
    } else if (mode === 'con_presentacion' && saleModality === 'Mayorista sin presentación') {
      setSaleModality('Mayorista con presentación');
    } else if (mode === 'personalizada') {
      setSaleModality('Venta personalizada');
    }
  };

  const toggleCustomPkgComponent = (compId: string) => {
    setHistoricalPkgSnapshot(null);
    setCustomSelectedPkgIds((prev) =>
      prev.includes(compId)
        ? prev.filter((id) => id !== compId)
        : [...prev, compId]
    );
  };

  const handleAddGolosinaAddon = () => {
    const golosinaProd =
      addonCatalogProducts[0] ||
      products.find((p) => p.id === 'prod-adicional-golosinas');

    const newAddon: SaleAddon = {
      id: `addon-${Date.now()}`,
      name: golosinaProd ? golosinaProd.name : 'Adicional golosinas',
      quantity: 1,
      unitPrice: golosinaProd ? golosinaProd.unitPrice : 3500,
      unitCost: golosinaProd ? golosinaProd.unitCost : 1500,
    };
    setAddons((prev) => [...prev, newAddon]);
  };

  const handleRemoveAddon = (addonId: string) => {
    setAddons((prev) => prev.filter((a) => a.id !== addonId));
  };

  // Cálculo del Snapshot de Packaging para esta venta (NUNCA descuenta packaging dos veces)
  let currentPkgSnapshot: SalePackagingItemSnapshot[] = [];
  if (packagingMode === 'sin_presentacion') {
    currentPkgSnapshot = [];
  } else if (historicalPkgSnapshot !== null) {
    currentPkgSnapshot = historicalPkgSnapshot;
  } else if (packagingMode === 'con_presentacion') {
    currentPkgSnapshot = activePackagingComponents
      .filter((c) => c.defaultIncluded)
      .map((c) => ({
        componentId: c.id,
        name: c.name,
        unitCost: c.unitCost,
      }));
  } else {
    // Presentación personalizada
    currentPkgSnapshot = activePackagingComponents
      .filter((c) => customSelectedPkgIds.includes(c.id))
      .map((c) => ({
        componentId: c.id,
        name: c.name,
        unitCost: c.unitCost,
      }));
  }

  const unitPackagingCost = currentPkgSnapshot.reduce(
    (sum, item) => sum + (Number(item.unitCost) || 0),
    0
  );
  const totalPackagingCost = totalQuantity * unitPackagingCost;

  // Cálculos automáticos de Facturación, Costo de Productos, Packaging y Ganancia
  const baseProductsSubtotal = items.reduce(
    (acc, it) => acc + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
    0
  );
  const baseProductsCost = items.reduce(
    (acc, it) => acc + (Number(it.quantity) || 0) * (Number(it.unitCost) || 0),
    0
  );
  const addonsRevenueTotal = addons.reduce(
    (acc, a) => acc + (Number(a.quantity) || 0) * (Number(a.unitPrice) || 0),
    0
  );
  const addonsCostTotal = addons.reduce(
    (acc, a) => acc + (Number(a.quantity) || 0) * (Number(a.unitCost) || 0),
    0
  );

  const totalRevenue = Math.max(
    0,
    baseProductsSubtotal + addonsRevenueTotal - (Number(discount) || 0)
  );

  const totalProductCost = baseProductsCost + addonsCostTotal;
  const avgUnitBaseCost =
    totalQuantity > 0 ? Math.round(baseProductsCost / totalQuantity) : 0;
  const unitTotalCost = avgUnitBaseCost + unitPackagingCost;
  const totalCost =
    totalProductCost + totalPackagingCost + (Number(otherCosts) || 0);

  const grossProfit = totalRevenue - totalProductCost - totalPackagingCost;
  const netProfit = totalRevenue - totalCost;

  // Cuánto representa el packaging dentro del costo total de la operación
  const packagingShareOfCostPct =
    totalCost > 0 ? Math.round((totalPackagingCost / totalCost) * 100) : 0;

  const effectiveDeposit =
    paymentStatus === 'Pagado'
      ? totalRevenue
      : paymentStatus === 'Pendiente'
      ? 0
      : Math.min(totalRevenue, Math.max(0, Number(depositAmount) || 0));

  const pendingBalance = Math.max(0, totalRevenue - effectiveDeposit);

  const defectiveSelectableProducts = products.filter(
    (p) => !p.isAddon && (p.active || p.id === defectiveProductId)
  );
  const selectedDefectiveProd = products.find(
    (p) => p.id === defectiveProductId
  );
  const defectiveTotalLoss =
    Math.max(1, Number(defectiveQty) || 1) *
    Math.max(0, Number(defectiveUnitCost) || 0);

  const handleDefectiveProductChange = (nextProdId: string) => {
    setDefectiveProductId(nextProdId);
    const prod = products.find((p) => p.id === nextProdId);
    setDefectiveUnitCost(prod ? Number(prod.unitCost) || 0 : 0);
  };

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (entryMode === 'fallada') {
      const prod = products.find((p) => p.id === defectiveProductId);
      if (!prod) {
        setErrorMsg('Por favor seleccioná un producto válido del catálogo.');
        return;
      }
      const qty = Math.max(1, Number(defectiveQty) || 1);
      const unitCostVal = Math.max(0, Number(defectiveUnitCost) || 0);
      const totalLoss = qty * unitCostVal;
      const builtItem: SaleItem = {
        id: editingSale?.items?.[0]?.id || createEmptyItemId(),
        productId: prod.id,
        productName: prod.name,
        category: prod.category,
        variant: '',
        quantity: qty,
        unitPrice: 0,
        unitCost: unitCostVal,
      };

      const defectivePayload: Omit<Sale, 'id' | 'createdAt'> = {
        date: defectiveDate || getTodayAR(),
        clientId: undefined,
        clientName: '',
        items: [builtItem],
        productId: prod.id,
        productName: prod.name,
        category: prod.category,
        variant: '',
        quantity: qty,
        saleModality: 'Venta personalizada',
        packagingMode: 'sin_presentacion',
        packagingItemsSnapshot: [],
        unitPackagingCost: 0,
        totalPackagingCost: 0,
        unitPrice: 0,
        discount: 0,
        unitCost: unitCostVal,
        totalProductCost: totalLoss,
        unitTotalCost: unitCostVal,
        addons: [],
        otherCosts: 0,
        totalRevenue: 0,
        totalCost: totalLoss,
        grossProfit: -totalLoss,
        netProfit: -totalLoss,
        paymentMethod: 'Efectivo',
        paymentStatus: 'Pagado',
        depositAmount: 0,
        pendingBalance: 0,
        orderStatus: 'Fallada',
        saleChannel: 'Venta directa',
        notes: defectiveObservation.trim(),
        isDefective: true,
        isDemo: editingSale?.isDemo || false,
      };

      if (editingSale) {
        updateSale(editingSale.id, defectivePayload);
      } else {
        addSale(defectivePayload);
      }
      onClose();
      return;
    }

    if (items.length === 0) {
      setErrorMsg('Por favor agregá al menos un producto.');
      return;
    }

    const builtItems: SaleItem[] = [];
    for (const it of items) {
      const prod = products.find((p) => p.id === it.productId);
      if (!prod) {
        setErrorMsg('Por favor seleccioná un producto válido del catálogo.');
        return;
      }
      if ((Number(it.quantity) || 0) < 1) {
        setErrorMsg(`La cantidad de "${prod.name}" debe ser al menos 1 unidad.`);
        return;
      }
      if ((Number(it.unitPrice) || 0) <= 0) {
        setErrorMsg(
          prod.isCustomPrice
            ? `"${prod.name}" tiene precio a consultar: ingresá su precio unitario de venta.`
            : `El precio unitario de "${prod.name}" debe ser mayor a $0.`
        );
        return;
      }
      builtItems.push({
        id: it.id,
        productId: prod.id,
        productName: prod.name,
        category: prod.category,
        variant: it.variant.trim(),
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
        unitCost: Number(it.unitCost) || 0,
      });
    }

    let finalClientId = clientId || undefined;
    let finalClientName = clientName.trim();
    const trimmedPhone = newClientPhone.trim();

    if (finalClientId) {
      const existingClient = visibleClients.find((c) => c.id === finalClientId);
      if (existingClient && trimmedPhone && trimmedPhone !== existingClient.phone) {
        updateClient(finalClientId, { phone: trimmedPhone });
      }
    } else if (finalClientName || trimmedPhone) {
      const existingMatch = visibleClients.find(
        (c) =>
          (finalClientName &&
            c.name.toLowerCase() === finalClientName.toLowerCase()) ||
          (trimmedPhone && c.phone && c.phone.trim() === trimmedPhone)
      );
      if (existingMatch) {
        finalClientId = existingMatch.id;
        if (!finalClientName) {
          finalClientName = existingMatch.name;
        }
        if (trimmedPhone && trimmedPhone !== existingMatch.phone) {
          updateClient(existingMatch.id, { phone: trimmedPhone });
        }
      } else {
        const createdName = finalClientName || `WhatsApp ${trimmedPhone}`;
        const created = addClient({
          name: createdName,
          phone: trimmedPhone,
          instagram: '',
          notes: 'Agendado desde carga de venta',
        });
        finalClientId = created.id;
        finalClientName = created.name;
      }
    }

    const uniqueCategories = Array.from(
      new Set(builtItems.map((it) => it.category).filter(Boolean))
    );
    const summaryProductName =
      builtItems.length === 1
        ? builtItems[0].productName
        : builtItems
            .map((it) => `${it.quantity}x ${it.productName}`)
            .join(' + ');
    const summaryVariant =
      builtItems.length === 1
        ? builtItems[0].variant
        : builtItems
            .map((it) =>
              it.variant ? `${it.productName}: ${it.variant}` : ''
            )
            .filter(Boolean)
            .join(' / ');

    // Guardar copia histórica completa de precios, ítems y costos vigentes en este momento
    const payload: Omit<Sale, 'id' | 'createdAt'> = {
      date,
      clientId: finalClientId,
      clientName: finalClientName,
      items: builtItems,
      productId: builtItems[0].productId,
      productName: summaryProductName,
      category:
        uniqueCategories.length === 1 ? uniqueCategories[0] : 'Combinado',
      variant: summaryVariant,
      quantity: totalQuantity,
      saleModality,
      packagingMode,
      packagingItemsSnapshot: currentPkgSnapshot,
      unitPackagingCost,
      totalPackagingCost,
      unitPrice:
        builtItems.length === 1
          ? builtItems[0].unitPrice
          : Math.round(baseProductsSubtotal / Math.max(1, totalQuantity)),
      discount: Number(discount) || 0,
      unitCost:
        builtItems.length === 1
          ? builtItems[0].unitCost
          : avgUnitBaseCost,
      totalProductCost,
      unitTotalCost,
      addons,
      otherCosts: Number(otherCosts) || 0,
      totalRevenue,
      totalCost,
      grossProfit,
      netProfit,
      paymentMethod,
      paymentStatus,
      depositAmount: effectiveDeposit,
      pendingBalance,
      orderStatus,
      shippingCarrier:
        orderStatus === 'Enviado' ||
        showOptionalShipping ||
        Boolean(trackingNumber.trim())
          ? shippingCarrier
          : undefined,
      trackingNumber: trackingNumber.trim() || undefined,
      saleChannel,
      notes: notes.trim(),
      isDefective: false,
      isDemo: editingSale?.isDemo || false,
    };

    const shouldOpenWhatsApp =
      sendShippedWhatsAppRef.current && payload.orderStatus === 'Enviado';
    sendShippedWhatsAppRef.current = false;

    if (editingSale) {
      updateSale(editingSale.id, payload);
    } else {
      addSale(payload);
    }

    if (shouldOpenWhatsApp) {
      const savedClientPhone =
        trimmedPhone ||
        (finalClientId
          ? visibleClients.find((c) => c.id === finalClientId)?.phone || ''
          : '');
      const tempSale: Sale = {
        ...payload,
        id: editingSale?.id || `temp-${Date.now()}`,
        createdAt: editingSale?.createdAt || new Date().toISOString(),
      };
      const shippedMsg = buildShippedMessage(
        tempSale,
        settings.shippedMessageTemplate,
        payload.shippingCarrier,
        payload.trackingNumber
      );
      const waPhone = formatWhatsAppPhoneAR(savedClientPhone)
        ? savedClientPhone
        : '';
      window.open(
        buildWhatsAppUrl(waPhone, shippedMsg),
        '_blank',
        'noopener,noreferrer'
      );
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-2xl w-full shadow-2xl border border-pink-100 overflow-hidden max-h-[95vh] flex flex-col">
        {/* Header Compacto Mobile-First */}
        <div
          className={`px-5 py-3.5 flex items-center justify-between text-white shrink-0 ${
            entryMode === 'fallada'
              ? 'bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500'
              : 'bg-gradient-to-r from-[#FF0080] via-[#FF4DA6] to-[#00C2FF]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center">
              {entryMode === 'fallada' ? (
                <AlertTriangle className="w-5 h-5 text-amber-100" />
              ) : (
                <Sparkles className="w-5 h-5 text-yellow-200" />
              )}
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold leading-tight">
                {entryMode === 'fallada'
                  ? editingSale
                    ? 'Editar Taza Fallada'
                    : 'Registrar Taza Fallada'
                  : editingSale
                  ? 'Editar Venta'
                  : 'Nueva Venta Rápida'}
              </h2>
              <p className="text-[11px] text-white/90">
                {entryMode === 'fallada'
                  ? 'Solo pérdida del producto · Sin packaging ($0)'
                  : 'Completá en segundos • Costos históricos protegidos'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/15 hover:bg-white/30 transition-colors"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cuerpo del Formulario */}
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1"
        >
          {!editingSale && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setEntryMode('normal');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                  entryMode === 'normal'
                    ? 'bg-white text-[#FF0080] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Venta Normal
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setEntryMode('fallada');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                  entryMode === 'fallada'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-rose-700'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Taza Fallada (Pérdida)
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center gap-2 font-semibold">
              <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {entryMode === 'fallada' ? (
            <div className="space-y-4">
              {/* 1. Producto fallado */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    1. Producto fallado *
                  </label>
                  {selectedDefectiveProd && (
                    <div className="flex items-center gap-2">
                      {isStockTracked(selectedDefectiveProd.stock) && (
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            getStockStatusMeta(selectedDefectiveProd.stock)
                              .badgeClass
                          }`}
                        >
                          Stock: {selectedDefectiveProd.stock} u.
                        </span>
                      )}
                      <span className="text-[11px] font-bold text-rose-600">
                        Costo unidad: {formatARS(defectiveUnitCost)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={defectiveProductId}
                    onChange={(e) => handleDefectiveProductChange(e.target.value)}
                    aria-label="Producto fallado"
                    className="min-w-0 flex-1 px-3.5 py-3 rounded-2xl border-2 border-slate-200 focus:border-rose-500 outline-none text-sm font-bold bg-white text-slate-900"
                  >
                    {settings.categories.map((cat) => {
                      const prodsInCat = defectiveSelectableProducts.filter(
                        (p) => p.category === cat
                      );
                      if (prodsInCat.length === 0) return null;
                      return (
                        <optgroup key={cat} label={`— ${cat} —`}>
                          {prodsInCat.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({formatARS(p.unitCost)})
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>

                  <div className="flex items-center h-[46px] shrink-0">
                    <button
                      type="button"
                      onClick={() => setDefectiveQty((q) => Math.max(1, q - 1))}
                      aria-label="Restar cantidad"
                      className="w-9 h-full rounded-l-2xl bg-slate-100 active:bg-slate-200 border-2 border-r-0 border-slate-200 font-bold text-base text-slate-700 flex items-center justify-center"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={defectiveQty}
                      onChange={(e) =>
                        setDefectiveQty(Math.max(1, Number(e.target.value) || 1))
                      }
                      aria-label="Cantidad fallada"
                      className="w-10 h-full text-center border-y-2 border-slate-200 font-display font-bold text-sm outline-none bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setDefectiveQty((q) => q + 1)}
                      aria-label="Sumar cantidad"
                      className="w-9 h-full rounded-r-2xl bg-rose-50 active:bg-rose-100 border-2 border-l-0 border-rose-200 font-bold text-base text-rose-600 flex items-center justify-center"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Observación */}
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                  2. Observación
                </label>
                <input
                  type="text"
                  placeholder="Ej: Se quebró el asa, salió corrida al sublimar, manchada..."
                  value={defectiveObservation}
                  onChange={(e) => setDefectiveObservation(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl border-2 border-slate-200 focus:border-rose-500 outline-none text-sm bg-white text-slate-900"
                />
              </div>

              {/* Resumen automático ultra claro */}
              <div className="rounded-2xl bg-rose-950 text-white p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-rose-300 font-bold block">
                      Pérdida (solo costo producto)
                    </span>
                    <span className="text-xs text-rose-100/80">
                      Sin packaging ($0) · Facturación $0 ·{' '}
                      {formatShortDate(defectiveDate)}
                    </span>
                  </div>
                  <div className="font-display text-2xl font-bold text-rose-300">
                    -{formatARS(defectiveTotalLoss)}
                  </div>
                </div>

                <div className="pt-1.5 border-t border-white/10 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowDefectiveExtra((v) => !v)}
                    className="text-[11px] font-bold text-rose-200 hover:text-white underline"
                  >
                    {showDefectiveExtra
                      ? 'Ocultar costo / fecha'
                      : 'Cambiar costo o fecha'}
                  </button>
                </div>

                {(showDefectiveExtra || defectiveUnitCost === 0) && (
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-rose-200 mb-1">
                        Costo Unit. (ARS)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={defectiveUnitCost}
                        onChange={(e) =>
                          setDefectiveUnitCost(
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="w-full px-3 py-1.5 rounded-xl bg-white text-slate-900 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-rose-200 mb-1">
                        Fecha
                      </label>
                      <input
                        type="date"
                        value={defectiveDate}
                        onChange={(e) => setDefectiveDate(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl bg-white text-slate-900 text-xs font-bold"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-3.5 rounded-2xl border border-slate-200 text-slate-600 font-bold text-sm hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-700 hover:to-rose-600 text-white font-display font-bold text-base shadow-lg flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
                >
                  <Check className="w-5 h-5" />
                  {editingSale ? 'Guardar Cambios' : 'Registrar Taza Fallada'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* PASO 1 y 2: Productos y Cantidades (permite combinar modelos en la misma venta) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600">
                1. Productos y Cantidades ({totalQuantity} u.{' '}
                {totalQuantity === 1 ? 'total' : 'totales'}) *
              </label>
              {totalQuantity >= 2 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[#0088CC] text-[11px] font-bold">
                  <Sparkles className="w-3 h-3" />
                  {items.length > 1
                    ? 'Combinado 2+ u.: aplica precio promo de cada modelo'
                    : '2+ u.: precio promocional aplicado'}
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {items.map((item, idx) => {
                const itemProd = products.find((p) => p.id === item.productId);
                const hasPromo = Boolean(
                  itemProd &&
                    !itemProd.isCustomPrice &&
                    itemProd.bulkPrice !== null
                );
                const isBulkActive = Boolean(
                  hasPromo && item.unitPrice === itemProd?.bulkPrice
                );
                const variantListId = `product-variants-list-${item.id}`;

                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-2.5"
                  >
                    {items.length > 1 && (
                      <div className="flex items-center justify-between pb-1 border-b border-slate-200/70">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FF0080]">
                          Producto #{idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-700">
                            Subtotal: {formatARS(item.quantity * item.unitPrice)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            title="Quitar este producto"
                            className="p-1 rounded-lg text-rose-500 hover:bg-rose-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-8">
                        <select
                          value={item.productId}
                          onChange={(e) =>
                            handleItemProductChange(item.id, e.target.value)
                          }
                          aria-label={`Producto ${idx + 1}`}
                          className="w-full px-3.5 py-2.5 rounded-2xl border-2 border-slate-200 focus:border-[#FF0080] outline-none text-sm font-bold bg-white text-slate-900"
                        >
                          {settings.categories.map((cat) => {
                            const prodsInCat = activeProducts.filter(
                              (p) => p.category === cat
                            );
                            if (prodsInCat.length === 0) return null;
                            return (
                              <optgroup key={cat} label={`— ${cat} —`}>
                                {prodsInCat.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}{' '}
                                    {p.isCustomPrice
                                      ? '(Precio manual)'
                                      : p.bulkPrice !== null
                                      ? `(${formatARS(p.unitPrice)} · 2+: ${formatARS(p.bulkPrice)})`
                                      : `(${formatARS(p.unitPrice)})`}
                                  </option>
                                ))}
                              </optgroup>
                            );
                          })}
                        </select>
                        {itemProd && isStockTracked(itemProd.stock) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1">
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                                getStockStatusMeta(itemProd.stock).badgeClass
                              }`}
                            >
                              Stock actual: {itemProd.stock} u.
                            </span>
                            {item.quantity > itemProd.stock && (
                              <span className="text-[10px] font-bold text-rose-600">
                                Quedaría en 0 u. (faltan {item.quantity - itemProd.stock} u.)
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-4">
                        <div className="flex items-center h-[44px]">
                          <button
                            type="button"
                            onClick={() =>
                              handleItemQuantityChange(
                                item.id,
                                item.quantity - 1
                              )
                            }
                            className="w-11 h-full rounded-l-2xl bg-slate-100 active:bg-slate-200 border-2 border-r-0 border-slate-200 font-bold text-lg text-slate-700 flex items-center justify-center"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) =>
                              handleItemQuantityChange(
                                item.id,
                                Number(e.target.value)
                              )
                            }
                            aria-label={`Cantidad producto ${idx + 1}`}
                            className="w-full h-full text-center border-y-2 border-slate-200 font-display font-bold text-base outline-none bg-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleItemQuantityChange(
                                item.id,
                                item.quantity + 1
                              )
                            }
                            className="w-11 h-full rounded-r-2xl bg-pink-50 active:bg-pink-100 border-2 border-l-0 border-pink-200 font-bold text-lg text-[#FF0080] flex items-center justify-center"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-5">
                        <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                          <label className="text-[11px] font-bold text-slate-700">
                            Precio Unit. (ARS) *
                          </label>
                          {hasPromo && itemProd && (
                            <div className="flex items-center gap-1 text-[10px]">
                              <button
                                type="button"
                                onClick={() =>
                                  handleItemUnitPriceChange(
                                    item.id,
                                    itemProd.unitPrice,
                                    totalQuantity >= (itemProd.bulkMinQty || 2)
                                  )
                                }
                                className={`px-1.5 py-0.5 rounded font-bold border ${
                                  item.unitPrice === itemProd.unitPrice
                                    ? 'bg-[#FF0080] text-white border-[#FF0080]'
                                    : 'bg-white text-slate-600 border-slate-200'
                                }`}
                              >
                                1u: {formatARS(itemProd.unitPrice)}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleItemUnitPriceChange(
                                    item.id,
                                    itemProd.bulkPrice!,
                                    false
                                  )
                                }
                                className={`px-1.5 py-0.5 rounded font-bold border ${
                                  isBulkActive
                                    ? 'bg-[#00A8E8] text-white border-[#00A8E8]'
                                    : 'bg-white text-slate-600 border-slate-200'
                                }`}
                              >
                                {itemProd.bulkMinQty || 2}+:{' '}
                                {formatARS(itemProd.bulkPrice!)}
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-2 text-slate-400 font-bold text-xs">
                            $
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={item.unitPrice}
                            onChange={(e) =>
                              handleItemUnitPriceChange(
                                item.id,
                                Number(e.target.value)
                              )
                            }
                            className="w-full pl-6 pr-2.5 py-2 rounded-xl border border-slate-200 focus:border-[#FF0080] outline-none text-xs sm:text-sm font-bold text-slate-900 bg-white"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Costo Unit. (ARS)
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-2 text-slate-400 font-bold text-xs">
                            $
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={item.unitCost}
                            onChange={(e) =>
                              handleItemUnitCostChange(
                                item.id,
                                Number(e.target.value)
                              )
                            }
                            className="w-full pl-6 pr-2.5 py-2 rounded-xl border border-slate-200 focus:border-sky-500 outline-none text-xs sm:text-sm font-semibold text-slate-700 bg-white"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Diseño / Variante (opc.)
                        </label>
                        <input
                          type="text"
                          list={variantListId}
                          placeholder="Ej: Stitch, Polaroid..."
                          value={item.variant}
                          onChange={(e) =>
                            handleItemVariantChange(item.id, e.target.value)
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white"
                        />
                        {itemProd && itemProd.variants.length > 0 && (
                          <datalist id={variantListId}>
                            {itemProd.variants.map((v) => (
                              <option key={v} value={v} />
                            ))}
                          </datalist>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAddItem}
              className="w-full py-2.5 px-4 rounded-2xl border-2 border-dashed border-pink-300 bg-pink-50/50 hover:bg-pink-50 text-[#FF0080] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Agregar otro producto distinto al pedido (combinar modelos)
            </button>
          </div>

          {/* PASO 3: Modalidad de Venta (Minorista / Mayorista con o sin presentación) */}
          <div className="p-3.5 rounded-2xl bg-[#FDF8F3] border border-amber-200/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                2. Modalidad de Venta
              </span>
              <span className="text-[11px] text-slate-500 font-semibold">
                {totalQuantity >= 2
                  ? 'Promo 2+ u. activa según el precio de cada modelo'
                  : '1 unidad: precio minorista'}
              </span>
            </div>

            {/* Botones táctiles de Modalidad */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {MODALITIES.map((mod) => {
                const active = saleModality === mod;
                return (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => handleModalityChange(mod)}
                    className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border text-center leading-tight transition-all ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {mod}
                  </button>
                );
              })}
            </div>
          </div>

          {/* PASO 4: Selección de Presentación (Packaging) */}
          <div className="p-3.5 rounded-2xl bg-sky-50/60 border border-sky-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-sky-950 flex items-center gap-1.5">
                <Box className="w-4 h-4 text-[#00A8E8]" />
                3. Presentación (Packaging)
              </span>
              <span className="text-xs font-bold text-sky-900">
                Costo pkg: {formatARS(unitPackagingCost)} c/u (Total:{' '}
                {formatARS(totalPackagingCost)})
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handlePackagingModeChange('con_presentacion')}
                className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                  packagingMode === 'con_presentacion'
                    ? 'bg-[#00A8E8] text-white border-[#00A8E8] shadow-sm font-bold'
                    : 'bg-white text-slate-700 border-slate-200 font-semibold'
                }`}
              >
                <PackageCheck className="w-4 h-4" />
                <span className="text-xs leading-tight">Con presentación</span>
                <span
                  className={`text-[10px] ${
                    packagingMode === 'con_presentacion'
                      ? 'text-sky-100'
                      : 'text-slate-400'
                  }`}
                >
                  +{formatARS(standardPackagingCost)} c/u
                </span>
              </button>

              <button
                type="button"
                onClick={() => handlePackagingModeChange('sin_presentacion')}
                className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                  packagingMode === 'sin_presentacion'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm font-bold'
                    : 'bg-white text-slate-700 border-slate-200 font-semibold'
                }`}
              >
                <PackageX className="w-4 h-4" />
                <span className="text-xs leading-tight">Sin presentación</span>
                <span
                  className={`text-[10px] ${
                    packagingMode === 'sin_presentacion'
                      ? 'text-slate-300'
                      : 'text-slate-400'
                  }`}
                >
                  $0 packaging
                </span>
              </button>

              <button
                type="button"
                onClick={() => handlePackagingModeChange('personalizada')}
                className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                  packagingMode === 'personalizada'
                    ? 'bg-[#FF0080] text-white border-[#FF0080] shadow-sm font-bold'
                    : 'bg-white text-slate-700 border-slate-200 font-semibold'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span className="text-xs leading-tight">Personalizada</span>
                <span
                  className={`text-[10px] ${
                    packagingMode === 'personalizada'
                      ? 'text-pink-100'
                      : 'text-slate-400'
                  }`}
                >
                  Elegir ítems
                </span>
              </button>
            </div>

            {/* Selector de componentes cuando es Presentación Personalizada */}
            {packagingMode === 'personalizada' && (
              <div className="pt-2 border-t border-sky-200/70">
                <span className="block text-[11px] font-bold text-slate-700 mb-2">
                  Seleccioná qué elementos de packaging incluye cada unidad:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {activePackagingComponents.map((comp) => {
                    const checked = customSelectedPkgIds.includes(comp.id);
                    return (
                      <button
                        key={comp.id}
                        type="button"
                        onClick={() => toggleCustomPkgComponent(comp.id)}
                        className={`p-2 rounded-xl border text-left text-xs flex items-center justify-between transition-all ${
                          checked
                            ? 'bg-pink-50 border-[#FF0080] text-slate-900 font-bold'
                            : 'bg-white border-slate-200 text-slate-500'
                        }`}
                      >
                        <span className="truncate">{comp.name}</span>
                        <span className="text-[11px] text-[#FF0080] shrink-0 ml-1">
                          {formatARS(comp.unitCost)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* PASO 4 y 5: Método de Pago y Estado del Pago con botones táctiles rápidos */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                4. Método de Pago
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {settings.paymentMethods.slice(0, 4).map((pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setPaymentMethod(pm)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all ${
                      paymentMethod === pm
                        ? 'bg-pink-50 border-[#FF0080] text-[#FF0080] shadow-sm'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {pm}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                5. Estado del Cobro
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Pagado', 'Seña', 'Pendiente'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setPaymentStatus(st);
                      if (st === 'Seña' && depositAmount === 0) {
                        setDepositAmount(Math.round(totalRevenue / 2));
                      }
                    }}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-all ${
                      paymentStatus === st
                        ? st === 'Pagado'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : st === 'Seña'
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {paymentStatus === 'Seña' && (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-xs font-bold text-amber-800 shrink-0">
                    Seña abonada ($):
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={totalRevenue}
                    placeholder="0"
                    value={depositAmount || ''}
                    onChange={(e) =>
                      setDepositAmount(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 font-bold text-xs text-amber-900"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Botón rápido para Golosinas */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleAddGolosinaAddon}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pink-100 hover:bg-pink-200 text-[#FF0080] font-bold text-xs transition-colors"
            >
              <Candy className="w-4 h-4" />
              + Sumar Adicional Golosinas ($3.500)
            </button>
            <span className="text-[11px] font-semibold text-slate-400">
              Cliente, WhatsApp, diseño y descuentos son opcionales
            </span>
          </div>

          {/* Detalles Adicionales Opcionales (siempre visibles) */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Fecha de Venta
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Nombre del Cliente
                </label>
                <input
                  type="text"
                  list="muggy-clients-list"
                  placeholder="Opcional..."
                  value={clientName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setClientName(val);
                    const match = visibleClients.find(
                      (c) => c.name.toLowerCase() === val.trim().toLowerCase()
                    );
                    setClientId(match ? match.id : '');
                    if (match) {
                      setNewClientPhone(match.phone || '');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                />
                <datalist id="muggy-clients-list">
                  {visibleClients.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="flex items-center gap-1 text-[11px] font-bold uppercase text-emerald-700 mb-1">
                  <Phone className="w-3 h-3" />
                  WhatsApp (se agenda)
                </label>
                <input
                  type="tel"
                  placeholder="Ej: 11 2345-6789"
                  value={newClientPhone}
                  onChange={(e) => setNewClientPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-emerald-200 focus:border-emerald-500 outline-none text-xs bg-white"
                />
              </div>
            </div>

            {/* Adicionales cargados */}
            {addons.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-600 block">
                  Adicionales incluidos:
                </span>
                {addons.map((ad) => (
                  <div
                    key={ad.id}
                    className="flex items-center justify-between gap-2 bg-white p-2 rounded-xl border border-pink-100 text-xs"
                  >
                    <span className="font-bold text-slate-800">{ad.name}</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        value={ad.quantity}
                        onChange={(e) =>
                          setAddons((prev) =>
                            prev.map((x) =>
                              x.id === ad.id
                                ? { ...x, quantity: Number(e.target.value) }
                                : x
                            )
                          )
                        }
                        className="w-14 px-2 py-1 rounded border text-center font-bold"
                      />
                      <span className="font-semibold text-[#FF0080]">
                        {formatARS(ad.unitPrice * ad.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAddon(ad.id)}
                        className="p-1 text-rose-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Descuento (ARS)
                </label>
                <input
                  type="number"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-rose-600 bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Otros Gastos (ARS)
                </label>
                <input
                  type="number"
                  min={0}
                  value={otherCosts}
                  onChange={(e) => setOtherCosts(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Estado Pedido
                </label>
                <select
                  value={orderStatus}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setOrderStatus(nextStatus);
                    if (nextStatus === 'Enviado' && !shippingCarrier) {
                      setShippingCarrier(DEFAULT_SHIPPING_CARRIER);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  {settings.orderStatuses.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Canal de Venta
                </label>
                <select
                  value={saleChannel}
                  onChange={(e) => setSaleChannel(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  {(settings.saleChannels.some(
                    (ch) => ch.toLowerCase() === 'whatsapp'
                  )
                    ? settings.saleChannels
                    : ['WhatsApp', ...settings.saleChannels]
                  ).map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {orderStatus === 'Enviado' ||
            showOptionalShipping ||
            Boolean(trackingNumber.trim()) ? (
              <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-900">
                    <Truck className="w-3.5 h-3.5 text-indigo-600" />
                    Datos de Envío (Correo)
                  </span>
                  {orderStatus !== 'Enviado' && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowOptionalShipping(false);
                        setTrackingNumber('');
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:underline"
                    >
                      Ocultar envío
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] font-bold uppercase text-indigo-800 mb-1">
                      Correo
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SHIPPING_CARRIERS.map((c) => {
                        const active = shippingCarrier === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setShippingCarrier(c)}
                            className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                              active
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                : 'bg-white text-slate-700 border-indigo-200 hover:border-indigo-400'
                            }`}
                          >
                            {c}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="sm:col-span-7">
                    <label className="block text-[10px] font-bold uppercase text-indigo-800 mb-1">
                      N° de seguimiento (opcional)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder={
                          shippingCarrier === 'Andreani'
                            ? 'Ej: 360003267034370 (opcional)'
                            : 'Ej: 00009492298... (opcional)'
                        }
                        value={trackingNumber}
                        onChange={(e) => setTrackingNumber(e.target.value)}
                        className="min-w-0 flex-1 px-3 py-2 rounded-xl border border-indigo-200 focus:border-indigo-500 outline-none text-xs font-semibold bg-white"
                      />
                      {trackingNumber.trim() && (
                        <a
                          href={getTrackingUrl(
                            shippingCarrier,
                            trackingNumber
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            copyTrackingToClipboard(
                              shippingCarrier,
                              trackingNumber
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shrink-0 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Rastrear
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShippingCarrier(DEFAULT_SHIPPING_CARRIER);
                  setShowOptionalShipping(true);
                }}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 hover:text-indigo-900 hover:underline"
              >
                <Truck className="w-3.5 h-3.5" />
                + Cargar correo y seguimiento (opcional, para envíos)
              </button>
            )}

            <div>
              <input
                type="text"
                placeholder="Observaciones del pedido (ej. retira viernes, frase especial)..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              />
            </div>
          </div>

          {/* Resumen Automático de Costos y Ganancia Real */}
          <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-2.5">
            <div className="grid grid-cols-3 gap-2 items-center">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                  Importe Venta
                </span>
                <span className="text-lg sm:text-xl font-display font-bold text-white">
                  {formatARS(totalRevenue)}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                  Costo Total ({totalQuantity} u.)
                </span>
                <span className="text-base sm:text-lg font-display font-bold text-amber-300">
                  {formatARS(totalCost)}
                </span>
              </div>

              <div className="bg-emerald-500/20 border border-emerald-400/40 rounded-xl p-2 text-right">
                <span className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold flex items-center justify-end gap-1">
                  <Coins className="w-3 h-3" /> Ganancia Real
                </span>
                <span className="text-lg sm:text-xl font-display font-bold text-emerald-300">
                  {formatARS(netProfit)}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>
                Prod: <strong>{formatARS(totalProductCost)}</strong> + Packaging:{' '}
                <strong className="text-sky-300">
                  {formatARS(totalPackagingCost)}
                </strong>{' '}
                ({packagingShareOfCostPct}% del costo)
              </span>
              {pendingBalance > 0 && (
                <span className="text-rose-300 font-bold">
                  Saldo a cobrar: {formatARS(pendingBalance)}
                </span>
              )}
            </div>
          </div>

          {/* PASO 7: Botón Grande Guardar Venta */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-3.5 rounded-2xl border border-slate-200 text-slate-600 font-bold text-sm hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              onClick={() => {
                sendShippedWhatsAppRef.current = false;
              }}
              className="flex-1 min-w-[160px] py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#FF0080] to-[#FF3399] hover:from-[#E60073] hover:to-[#FF0080] text-white font-display font-bold text-base shadow-muggy flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
            >
              <Check className="w-5 h-5" />
              {editingSale ? 'Guardar Cambios' : 'Guardar Venta'}
            </button>
            {orderStatus === 'Enviado' && (
              <button
                type="submit"
                onClick={() => {
                  sendShippedWhatsAppRef.current = true;
                }}
                className="flex-1 min-w-[190px] py-3.5 px-5 rounded-2xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-display font-bold text-sm sm:text-base shadow-sm flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
              >
                <Send className="w-4 h-4" />
                Guardar y enviar WhatsApp
              </button>
            )}
          </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
