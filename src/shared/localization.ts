import type { SupportedLocale } from './types.ts';

export const LOCALE_META: Record<SupportedLocale, { label: string; dir: 'ltr' | 'rtl'; fontClass: string }> = {
  en: { label: 'English', dir: 'ltr', fontClass: 'font-sans' },
  ur: { label: 'اردو (Urdu)', dir: 'rtl', fontClass: 'font-urdu' },
  ps: { label: 'پښتو (Pashto)', dir: 'rtl', fontClass: 'font-urdu' },
};

const EN = {
  brandName: 'RestaurantOS',
  tagline: 'Run Your Food Business. Master Every Operation.',
  navDashboard: 'Owner Pulse',
  navPos: 'Point of Sale',
  navOrders: 'Orders',
  navKds: 'KitchenFlow',
  navTables: 'Floor & Tables',
  navMenu: 'Menu Studio',
  navRecipes: 'Recipes',
  navInventory: 'Smart Stock',
  navPurchasing: 'Purchasing',
  navCustomers: 'Customers',
  navEmployees: 'Team & Shifts',
  navFinance: 'Finance & Cash',
  navProfitPulse: 'Profit Pulse',
  navAi: 'Intelligence AI',
  navQr: 'QR Ordering',
  navReports: 'Reports',
  navSettings: 'Settings & License',
  todaysSales: "Today's Sales",
  totalOrders: 'Total Orders',
  netSales: 'Net Sales',
  recordedExpenses: 'Recorded Expenses',
  operatingProfit: 'Est. Operating Profit',
  activeKitchenOrders: 'Active Kitchen Orders',
  lowStockAlerts: 'Low-Stock Alerts',
  offlineMode: 'Offline Mode Active',
  onlineSynced: 'Synced to Cloud SQL',
  pendingSync: 'Pending Sync',
  dineIn: 'Dine-In',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
  qrOrdering: 'QR Ordering',
  checkout: 'Finalize & Pay',
  splitBill: 'Split Bill',
  cashSession: 'Cash Register',
  signOut: 'Sign Out',
};

const UR: typeof EN = {
  brandName: 'ریسٹورنٹ او ایس',
  tagline: 'اپنے فوڈ بزنس کو چلائیں۔ ہر آپریشن پر مکمل کنٹرول۔',
  navDashboard: 'اونر ڈیش بورڈ',
  navPos: 'پوائنٹ آف سیل',
  navOrders: 'آرڈرز',
  navKds: 'کچن ڈسپلے',
  navTables: 'ٹیبل اور فلور',
  navMenu: 'مینو اسٹوڈیو',
  navRecipes: 'ریسیپیز',
  navInventory: 'اسمارٹ اسٹاک',
  navPurchasing: 'خریداری و سپلائرز',
  navCustomers: 'کسٹمرز',
  navEmployees: 'اسٹاف و شفٹس',
  navFinance: 'فنانس اور کیش',
  navProfitPulse: 'پرافٹ پلس',
  navAi: 'انٹیلی جنس اے آئی',
  navQr: 'کیو آر آرڈرنگ',
  navReports: 'رپورٹس',
  navSettings: 'سیٹنگز اور لائسنس',
  todaysSales: 'آج کی فروخت',
  totalOrders: 'کل آرڈرز',
  netSales: 'خالص فروخت',
  recordedExpenses: 'درج اخراجات',
  operatingProfit: 'متوقع آپریٹنگ منافع',
  activeKitchenOrders: 'کچن میں جاری آرڈرز',
  lowStockAlerts: 'کم اسٹاک الرٹس',
  offlineMode: 'آف لائن موڈ فعال ہے',
  onlineSynced: 'کلاؤڈ سے منسلک',
  pendingSync: 'سنک کے منتظر',
  dineIn: 'ڈائن ان',
  takeaway: 'ٹیک اوے',
  delivery: 'ڈیلیوری',
  qrOrdering: 'کیو آر آرڈر',
  checkout: 'آرڈر مکمل کریں',
  splitBill: 'بل تقسیم کریں',
  cashSession: 'کیش سیشن',
  signOut: 'لاگ آؤٹ',
};

// Pashto architectural scaffold ready for full regional rollout
const PS: typeof EN = {
  ...UR,
  brandName: 'ریسټورانټ او ایس',
  tagline: 'خپل د خوړو کاروبار پرمخ بوځئ. هر عملیات کنټرول کړئ.',
  navDashboard: 'د مالک ډشبورډ',
  navPos: 'د پلور نقطه',
  navOrders: 'فرمایشونه',
  navKds: 'د پخلنځي سکرین',
  todaysSales: 'د نن پلور',
  totalOrders: 'ټول فرمایشونه',
  netSales: 'خالص پلور',
  checkout: 'تادیه بشپړه کړئ',
};

export const TRANSLATIONS: Record<SupportedLocale, typeof EN> = {
  en: EN,
  ur: UR,
  ps: PS,
};

export function formatMoney(amount: number | string, currency = 'PKR', locale: SupportedLocale = 'en'): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  const safe = Number.isFinite(num) ? num : 0;
  try {
    return new Intl.NumberFormat(locale === 'ur' ? 'ur-PK' : 'en-PK', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency} ${safe.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  }
}

export function formatDateTime(iso: string | Date, locale: SupportedLocale = 'en'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat(locale === 'ur' ? 'ur-PK' : 'en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}
