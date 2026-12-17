const CAKE_HALF_KG: Record<string, number> = {
  vanilla: 300,
  "black forest": 350,
  "white forest": 350,
  chocolate: 400,
  "red velvet": 400,
  "rose milk": 400,
  blackcurrant: 420,
  strawberry: 420,
  butterscotch: 450,
  blueberry: 450,
  "semi choco truffle": 450,
  "cookies & cream": 450,
  kitkat: 450,
  vancho: 450,
  "honey & almond": 450,
  nuts: 450,
  oreo: 450,
  "spanish delight": 450,
  "white chocolate truffle": 450,
  pistachio: 500,
  "tender coconut": 500,
  "gulab jamun": 500,
  "nutty bubble": 500,
  "choco truffle": 550,
  rasmalai: 600,
  "ferrero rocher": 650,
  raffaello: 650,
};

const BENTO_PRICES: Record<string, number> = {
  vanilla: 200,
  chocolate: 250,
  "red velvet": 250,
  "black forest": 250,
  "rose milk": 250,
  oreo: 280,
  "nutty bubble": 300,
  "honey & almond": 280,
  "white forest": 250,
  butterscotch: 260,
  blackcurrant: 250,
  strawberry: 250,
  pistachio: 280,
  badam: 280,
  blueberry: 250,
  "tender coconut": 300,
  "choco truffle": 300,
  kitkat: 280,
  "gulab jamun": 300,
  rasmalai: 300,
  "white chocolate truffle": 280,
  "white truffle": 280,
};

const BROWNIE_HALF_KG: Record<string, number> = {
  "classic brownie": 400,
  "triple chocolate brownie": 500,
  "nuts brownie": 500,
  blondie: 500,
  "blondie with milk chocolate": 550,
  "pista brownie": 500,
  "rosemilk brownie": 500,
  "assorted brownie with triple chocolate frosting": 600,
  brookie: 600,
  browndie: 600,
};

function parseKgMultiplier(q: string): number {
  if (q.includes("1/4")) return 0.5;
  if (q.includes("1/2")) return 1;
  const match = q.match(/(\d+(?:\.\d+)?)\s*kg/);
  if (match) {
    const kg = parseFloat(match[1]);
    if (!Number.isNaN(kg) && kg > 0) return kg / 0.5;
  }
  return 1;
}

function getMenuOverrides(): { cake_prices?: Record<string, number>; cake_costs?: Record<string, number> } {
  try {
    const raw = localStorage.getItem("brio_menu_overrides");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function lookupMenuPrice(
  productType: string,
  productName: string,
  flavour: string,
  quantity: string
): number | null {
  const f = flavour.trim().toLowerCase();
  const pt = productType.trim().toLowerCase();
  const pn = productName.trim().toLowerCase();
  const q = quantity.trim().toLowerCase();

  if (pt === "bento cake" || pn.includes("bento") || q.includes("bento")) {
    return BENTO_PRICES[f] ?? null;
  }

  if (pt === "brownie" || pn.includes("brownie")) {
    const base = BROWNIE_HALF_KG[f];
    if (base == null) return null;
    return Math.round(base * parseKgMultiplier(q));
  }

  if (pt === "plum cake" || pn.includes("plum cake")) {
    return Math.round(300 * parseKgMultiplier(q));
  }

  if (pt === "piece cake" || pn === "piece cake") {
    return null;
  }

  if (pt === "cake" || pn.includes("cake")) {
    const overrides = getMenuOverrides().cake_prices || {};
    const half = overrides[f] ?? CAKE_HALF_KG[f];
    if (half == null) return null;
    return Math.round(half * parseKgMultiplier(q));
  }

  return null;
}

const CAKE_HALF_KG_COST: Record<string, number> = {
  vanilla: 135,
  "black forest": 165,
  "white forest": 170,
  chocolate: 178,
  "red velvet": 170,
  "rose milk": 165,
  blackcurrant: 175,
  strawberry: 170,
  butterscotch: 175,
  blueberry: 185,
  "semi choco truffle": 185,
  "cookies & cream": 175,
  kitkat: 195,
  vancho: 185,
  "honey & almond": 185,
  nuts: 185,
  oreo: 175,
  "spanish delight": 195,
  "white chocolate truffle": 195,
  pistachio: 220,
  "tender coconut": 180,
  "gulab jamun": 195,
  "nutty bubble": 190,
  "choco truffle": 205,
  rasmalai: 215,
  "ferrero rocher": 245,
  raffaello: 230,
};

const BROWNIE_HALF_KG_COST: Record<string, number> = {
  "classic brownie": 150,
  "triple chocolate brownie": 150,
  "nuts brownie": 150,
  blondie: 150,
  "blondie with milk chocolate": 150,
  "pista brownie": 150,
  "rosemilk brownie": 150,
  "assorted brownie with triple chocolate frosting": 150,
  brookie: 150,
  browndie: 150,
};

export function lookupMenuCost(
  productType: string,
  productName: string,
  flavour: string,
  quantity: string
): number | null {
  const f = flavour.trim().toLowerCase();
  const pt = productType.trim().toLowerCase();
  const pn = productName.trim().toLowerCase();
  const q = quantity.trim().toLowerCase();

  if (pt === "bento cake" || pn.includes("bento") || q.includes("bento")) {
    const half = CAKE_HALF_KG_COST[f];
    if (half == null) return null;
    return Math.round(half * 0.5);
  }

  if (pt === "brownie" || pn.includes("brownie")) {
    const half = BROWNIE_HALF_KG_COST[f];
    if (half == null) return null;
    return Math.round(half * parseKgMultiplier(q));
  }

  if (pt === "plum cake" || pn.includes("plum cake")) {
    return Math.round(125 * parseKgMultiplier(q));
  }

  if (pt === "piece cake" || pn === "piece cake") {
    return null;
  }

  if (pt === "cake" || pn.includes("cake")) {
    const overrides = getMenuOverrides().cake_costs || {};
    const half = overrides[f] ?? CAKE_HALF_KG_COST[f];
    if (half == null) return null;
    return Math.round(half * parseKgMultiplier(q));
  }

  return null;
}
