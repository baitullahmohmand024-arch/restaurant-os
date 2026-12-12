export interface IntegrationAdapterStatus {
  provider: string;
  displayName: string;
  category: 'hardware' | 'payments' | 'notifications' | 'tax' | 'storage';
  configured: boolean;
  statusMessage: string;
  setupInstructions: string;
}

export interface ReceiptPrintPayload {
  organizationName: string;
  branchName: string;
  orderNumber: string;
  channel: string;
  currency: string;
  items: Array<{ name: string; qty: number; total: number }>;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paidAmount: number;
  header: string;
  footer: string;
  paperWidthMm: number;
}

/**
 * Generates an ESC/POS printable text layout and raw byte preview.
 * Does not claim physical printer output unless a local printer bridge is configured.
 */
export function buildEscPosReceiptPreview(payload: ReceiptPrintPayload): {
  textLines: string[];
  escPosCommandsBase64: string;
} {
  const width = payload.paperWidthMm >= 80 ? 42 : 32;
  const divider = '-'.repeat(width);
  const lines = [
    payload.organizationName.toUpperCase(),
    payload.branchName,
    payload.header,
    divider,
    `Order: ${payload.orderNumber} (${payload.channel})`,
    `Date: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    divider,
    ...payload.items.map((item) => {
      const left = `${item.qty}x ${item.name}`.slice(0, width - 12);
      const right = `${payload.currency} ${item.total.toFixed(2)}`;
      return left.padEnd(width - right.length, ' ') + right;
    }),
    divider,
    `Subtotal:${`${payload.currency} ${payload.subtotal.toFixed(2)}`.padStart(width - 9, ' ')}`,
    `Discount:${`-${payload.currency} ${payload.discount.toFixed(2)}`.padStart(width - 9, ' ')}`,
    `Tax:${`${payload.currency} ${payload.tax.toFixed(2)}`.padStart(width - 4, ' ')}`,
    `TOTAL:${`${payload.currency} ${payload.total.toFixed(2)}`.padStart(width - 6, ' ')}`,
    `Paid:${`${payload.currency} ${payload.paidAmount.toFixed(2)}`.padStart(width - 5, ' ')}`,
    divider,
    payload.footer,
  ];
  const raw = `\x1B@${lines.join('\n')}\n\n\n\x1DV\x00`;
  return {
    textLines: lines,
    escPosCommandsBase64: Buffer.from(raw, 'utf8').toString('base64'),
  };
}

export function getDefaultIntegrationAdapters(): IntegrationAdapterStatus[] {
  const hasFcm = Boolean(process.env['FCM_SERVER_KEY']?.trim());
  const hasPayment = Boolean(process.env['PAYMENT_GATEWAY_SECRET']?.trim());
  const hasTax = Boolean(process.env['TAX_AUTHORITY_API_KEY']?.trim());

  return [
    {
      provider: 'escpos_printer',
      displayName: 'Thermal Receipt Printer (ESC/POS 80mm / 58mm)',
      category: 'hardware',
      configured: false,
      statusMessage: 'Unconfigured — configure LAN IP or USB bridge in Hardware Settings (browser print fallback active).',
      setupInstructions: 'Connect thermal printer to local LAN/USB, enter local print-relay IP:9100, and run a test print.',
    },
    {
      provider: 'kitchen_printer',
      displayName: 'Kitchen Station Printer (Grill / Drinks / Bakery)',
      category: 'hardware',
      configured: false,
      statusMessage: 'Unconfigured — station tickets route to KitchenFlow Digital Display by default.',
      setupInstructions: 'Assign station IP addresses for Grill, Drinks, and Bakery printers.',
    },
    {
      provider: 'barcode_scanner',
      displayName: 'USB / HID Barcode Scanner',
      category: 'hardware',
      configured: true,
      statusMessage: 'Keyboard-wedge HID listener ready in POS & Inventory Stock Count.',
      setupInstructions: 'Plug in USB/Bluetooth HID scanner configured with Enter suffix.',
    },
    {
      provider: 'cash_drawer',
      displayName: 'RJ11 Cash Drawer Kick Adapter',
      category: 'hardware',
      configured: false,
      statusMessage: 'Unconfigured — requires linked ESC/POS receipt printer.',
      setupInstructions: 'Connect cash drawer RJ11 cable to primary thermal receipt printer.',
    },
    {
      provider: 'customer_display',
      displayName: 'Secondary Customer Pole / Tablet Display',
      category: 'hardware',
      configured: false,
      statusMessage: 'Unconfigured — open /?display=customer on secondary screen.',
      setupInstructions: 'Pair secondary screen or open customer-facing display mode.',
    },
    {
      provider: 'jazzcash_easypaisa',
      displayName: 'JazzCash / EasyPaisa / Card Payment Terminal',
      category: 'payments',
      configured: hasPayment,
      statusMessage: hasPayment
        ? 'Server credentials detected.'
        : 'Unconfigured — add PAYMENT_GATEWAY_SECRET in server environment; manual POS tender logging active.',
      setupInstructions: 'Set PAYMENT_GATEWAY_SECRET and merchant ID in server environment variables.',
    },
    {
      provider: 'fcm_push',
      displayName: 'Firebase Cloud Messaging (Ready & Low-Stock Push)',
      category: 'notifications',
      configured: hasFcm,
      statusMessage: hasFcm
        ? 'FCM server key detected.'
        : 'Unconfigured — add FCM_SERVER_KEY in server secrets for mobile push alerts.',
      setupInstructions: 'Configure FCM_SERVER_KEY and register Android/Web push tokens.',
    },
    {
      provider: 'tax_fbr',
      displayName: 'FBR / PRA Digital Invoice Integration',
      category: 'tax',
      configured: hasTax,
      statusMessage: hasTax
        ? 'Tax authority API key detected.'
        : 'Unconfigured — requires licensed POS Fiscal ID & TAX_AUTHORITY_API_KEY.',
      setupInstructions: 'Register POS Fiscal ID with FBR/PRA and configure TAX_AUTHORITY_API_KEY on server.',
    },
  ];
}
