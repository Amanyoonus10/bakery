import { PRODUCTS, ADDONS } from "../data/products.js";

const STORAGE_KEY = "keerthi_bakery_cart_v1";

class CartManager {
  constructor() {
    this.items = [];
    this.appliedCoupon = null;
    this.specialInstruction = "";
    this.deliverySlot = {
      date: new Date().toISOString().split("T")[0],
      time: "India Post Speed Post (24-48 Hours)"
    };
    this.deliveryPincode = "673001";
    this.deliveryCity = "Calicut (Kozhikode)";
    this.load();
  }

  load() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        // Purge any legacy cake/truffle items from old mock versions
        this.items = (parsed.items || []).filter(item => {
          const name = (item.name || "").toLowerCase();
          const pid = (item.productId || item.id || "").toLowerCase();
          return !name.includes("cake") && !name.includes("truffle") && !pid.includes("cake") && !pid.includes("truffle") && Boolean(item.productId || item.id);
        });
        this.appliedCoupon = parsed.appliedCoupon || null;
        this.specialInstruction = parsed.specialInstruction || "";
        this.deliverySlot = parsed.deliverySlot || this.deliverySlot;
        this.deliveryPincode = parsed.deliveryPincode || "673001";
        this.deliveryCity = parsed.deliveryCity || "Calicut (Kozhikode)";
      }
    } catch (e) {
      console.error("Failed to load cart from storage", e);
      this.items = [];
    }
  }

  save() {
    try {
      const state = {
        items: this.items,
        appliedCoupon: this.appliedCoupon,
        specialInstruction: this.specialInstruction,
        deliverySlot: this.deliverySlot,
        deliveryPincode: this.deliveryPincode,
        deliveryCity: this.deliveryCity
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error("Failed to save cart to storage", e);
    }
    window.dispatchEvent(new CustomEvent("cart:updated", { detail: this.getSummary() }));
  }

  addItem(item, fallbackQty = 1) {
    if (!item) return false;
    const rawProductId = item.productId || item.id || "";
    const cleanProductId = rawProductId.replace(/-[0-9]+[a-zA-Z]+$/, "");
    const product = PRODUCTS.find(p => p.id === cleanProductId || p.id === rawProductId);

    const weight = item.weight || item.selectedWeight || (product?.variants?.[0]?.weight) || "200g";
    const name = item.productName || item.name || (product ? product.name : "Keerthi Fresh Snack");
    const image = item.productImage || item.image || (product ? product.image : "/images/card_banana_chips_clean.jpg");
    
    let unitPrice = item.unitPrice !== undefined && item.unitPrice !== null ? item.unitPrice : item.price;
    if (unitPrice === undefined || unitPrice === null) {
      if (product) {
        const variant = product.variants?.find(v => v.weight === weight || v.label === weight) || product.variants?.[0];
        unitPrice = variant?.price || product.price || 100;
      } else {
        unitPrice = 100;
      }
    }

    const quantity = parseInt(item.quantity, 10) || parseInt(fallbackQty, 10) || 1;
    const itemKey = `${rawProductId || cleanProductId}_${weight}`;

    const existingIndex = this.items.findIndex(i => i.itemKey === itemKey);
    if (existingIndex > -1) {
      this.items[existingIndex].quantity += quantity;
      this.items[existingIndex].unitPrice = unitPrice;
    } else {
      this.items.push({
        itemKey,
        productId: rawProductId || cleanProductId,
        name,
        image,
        weight,
        unitPrice,
        quantity: Math.max(1, quantity)
      });
    }

    this.save();
    return true;
  }

  addAddon(addonId) {
    const addon = ADDONS.find(a => a.id === addonId);
    if (!addon) return;

    const itemKey = `addon_${addon.id}`;
    const existing = this.items.find(i => i.itemKey === itemKey);
    if (existing) {
      existing.quantity += 1;
    } else {
      let addonImg = "/images/malabar_savouries.jpg";
      if (addon.id.includes("tapioca")) addonImg = "/images/malabar_savouries.jpg";
      else if (addon.id.includes("upperi")) addonImg = "/images/kerala_plum_cake.jpg";
      else if (addon.id.includes("rusk") || addon.id.includes("murukku")) addonImg = "/images/artisan_bread_cookies.jpg";

      this.items.push({
        itemKey,
        productId: addon.id,
        name: addon.name,
        image: addonImg,
        weight: "100g Pouch",
        shape: null,
        isEggless: true,
        messageOnCake: "",
        unitPrice: addon.price,
        quantity: 1,
        isAddon: true
      });
    }
    this.save();
  }

  updateQuantity(itemKey, delta) {
    const idx = this.items.findIndex(i => i.itemKey === itemKey);
    if (idx === -1) return;

    const newQty = this.items[idx].quantity + delta;
    if (newQty <= 0) {
      this.items.splice(idx, 1);
    } else {
      this.items[idx].quantity = newQty;
    }
    this.save();
  }

  removeItem(itemKey) {
    this.items = this.items.filter(i => i.itemKey !== itemKey);
    this.save();
  }

  clear() {
    this.items = [];
    this.appliedCoupon = null;
    this.specialInstruction = "";
    this.save();
  }

  applyCoupon(code) {
    const cleanCode = (code || "").trim().toUpperCase();
    if (cleanCode === "PEEKAY100") {
      const subtotal = this.getSubtotal();
      if (subtotal < 499) {
        return { success: false, message: "Min order of ₹499 required for PEEKAY100" };
      }
      this.appliedCoupon = { code: "PEEKAY100", type: "flat", value: 100, label: "Peekay Welcome Flat ₹100 Off" };
      this.save();
      return { success: true, message: "Coupon applied! ₹100 discount saved." };
    }
    if (cleanCode === "KEERTHI10" || cleanCode === "SWEET10") {
      this.appliedCoupon = { code: cleanCode, type: "percentage", value: 10, maxDiscount: 200, label: "10% Keerthi Heritage Discount" };
      this.save();
      return { success: true, message: "10% discount applied successfully!" };
    }
    if (cleanCode === "FREEDEL") {
      this.appliedCoupon = { code: "FREEDEL", type: "free_delivery", value: 49, label: "Free Express Delivery" };
      this.save();
      return { success: true, message: "Free Delivery applied!" };
    }
    return { success: false, message: "Invalid promo code. Try PEEKAY100 or KEERTHI10" };
  }

  removeCoupon() {
    this.appliedCoupon = null;
    this.save();
  }

  setSpecialInstruction(text) {
    this.specialInstruction = text;
    this.save();
  }

  setDeliverySlot(date, time) {
    this.deliverySlot = { date, time };
    this.save();
  }

  setLocation(city, pincode) {
    this.deliveryCity = city;
    this.deliveryPincode = pincode;
    this.save();
  }

  getItemCount() {
    return this.items.reduce((sum, item) => sum + item.quantity, 0);
  }

  getSubtotal() {
    return this.items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
  }

  getDiscount() {
    if (!this.appliedCoupon) return 0;
    const subtotal = this.getSubtotal();
    if (this.appliedCoupon.type === "flat") {
      return Math.min(subtotal, this.appliedCoupon.value);
    }
    if (this.appliedCoupon.type === "percentage") {
      const calc = (subtotal * this.appliedCoupon.value) / 100;
      return Math.min(calc, this.appliedCoupon.maxDiscount || 9999);
    }
    if (this.appliedCoupon.type === "free_delivery") {
      return 49;
    }
    return 0;
  }

  isTestOnlyOrder() {
    return (
      this.items.length > 0 &&
      this.items.every((item) => {
        const pid = String(item.productId || item.id || "");
        return pid === "keerthi-payment-test" || pid.startsWith("keerthi-payment-test-");
      })
    );
  }

  getDeliveryFee() {
    const subtotal = this.getSubtotal();
    if (subtotal === 0) return 0;
    if (this.isTestOnlyOrder()) return 0;
    if (this.appliedCoupon && this.appliedCoupon.type === "free_delivery") return 0;
    if (subtotal >= 499) return 0; // Free delivery over ₹499
    return 49;
  }

  getPackagingFee() {
    return 0; // Complimentary Aroma-Lock packaging
  }

  getGrandTotal() {
    const subtotal = this.getSubtotal();
    if (subtotal === 0) return 0;
    const total = subtotal + this.getDeliveryFee() + this.getPackagingFee() - this.getDiscount();
    return Math.max(0, Math.round(total));
  }

  getFreeShippingThreshold() {
    const subtotal = this.getSubtotal();
    if (this.isTestOnlyOrder()) {
      return { target: 1, current: subtotal, progress: 100, remaining: 0, qualified: true };
    }
    const target = 499;
    const progress = Math.min(100, Math.round((subtotal / target) * 100));
    const remaining = Math.max(0, target - subtotal);
    return { target, current: subtotal, progress, remaining, qualified: subtotal >= target };
  }

  getSummary() {
    return {
      items: this.items,
      count: this.getItemCount(),
      subtotal: this.getSubtotal(),
      discount: this.getDiscount(),
      deliveryFee: this.getDeliveryFee(),
      packagingFee: this.getPackagingFee(),
      grandTotal: this.getGrandTotal(),
      appliedCoupon: this.appliedCoupon,
      freeShipping: this.getFreeShippingThreshold(),
      deliverySlot: this.deliverySlot,
      deliveryCity: this.deliveryCity,
      deliveryPincode: this.deliveryPincode,
      specialInstruction: this.specialInstruction
    };
  }
}

export const cart = new CartManager();
