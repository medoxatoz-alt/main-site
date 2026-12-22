export interface GuestCartItem {
  productId: string;
  variantId?: string;
  quantity: number;
}

const GUEST_CART_KEY = 'medox_guest_cart';

export function getGuestCart(): GuestCartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (i: any) =>
          i &&
          typeof i.productId === 'string' &&
          /^[A-Za-z0-9_-]{1,128}$/.test(i.productId) &&
          Number.isInteger(Number(i.quantity)) &&
          Number(i.quantity) >= 1,
      )
      .map((i: any) => ({
        productId: i.productId,
        ...(typeof i.variantId === 'string' && i.variantId ? { variantId: i.variantId } : {}),
        quantity: Math.min(100, Number(i.quantity)),
      }));
  } catch {
    return [];
  }
}

export function saveGuestCart(items: GuestCartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(GUEST_CART_KEY);
    } else {
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
    }
    window.dispatchEvent(new Event('cart-updated'));
  } catch {}
}

export function addToGuestCart(productId: string, quantity = 1, variantId?: string): GuestCartItem[] {
  const items = getGuestCart();
  const idx = items.findIndex((i) => i.productId === productId && (i.variantId || '') === (variantId || ''));
  if (idx >= 0) {
    items[idx] = { ...items[idx], quantity: Math.min(100, items[idx].quantity + quantity) };
  } else {
    items.push({ productId, ...(variantId ? { variantId } : {}), quantity: Math.min(100, Math.max(1, quantity)) });
  }
  saveGuestCart(items);
  return items;
}

export function updateGuestCartQty(productId: string, quantity: number, variantId?: string): GuestCartItem[] {
  const items = getGuestCart();
  const next =
    quantity <= 0
      ? items.filter((i) => !(i.productId === productId && (i.variantId || '') === (variantId || '')))
      : items.map((i) =>
          i.productId === productId && (i.variantId || '') === (variantId || '')
            ? { ...i, quantity: Math.min(100, quantity) }
            : i,
        );
  saveGuestCart(next);
  return next;
}

export function removeFromGuestCart(productId: string, variantId?: string): GuestCartItem[] {
  const items = getGuestCart().filter(
    (i) => !(i.productId === productId && (i.variantId || '') === (variantId || '')),
  );
  saveGuestCart(items);
  return items;
}

export function clearGuestCart(): void {
  saveGuestCart([]);
}

export function guestCartCount(): number {
  return getGuestCart().reduce((acc, i) => acc + i.quantity, 0);
}
