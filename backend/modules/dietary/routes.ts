import type { Express, Request, Response } from "express";
import { storage } from "../../storage";
import { sellerVerificationRepository } from "../../repositories/seller-verification-repository";
import { audit } from "../../audit";
import { authStorage } from "../../auth/storage";
import { configuredCatalogOwnerEmail } from "../../catalog/catalog-owner";

export interface DietaryProductItem {
  id: string;
  name: string;
  qty: number | string;
  unit: string;
  price: number;
  formattedPrice: string;
  isOrganic?: boolean;
  availableForCart?: boolean;
}

async function addDietaryProductsToCart(
  userId: string,
  productIds: string[],
  sellerId: string,
  requiredSubcategory?: string,
) {
  const addedProductIds: string[] = [];
  const unavailableItems: { productId: string; reason: string }[] = [];
  const requestedQuantities = new Map<string, number>();
  for (const productId of productIds.filter(Boolean)) {
    requestedQuantities.set(productId, (requestedQuantities.get(productId) ?? 0) + 1);
  }
  const originalCart = await storage.getCart(userId);
  const originalByProduct = new Map(originalCart.map((item) => [item.productId, item]));
  const validatedProducts = new Map<string, Awaited<ReturnType<typeof storage.getProduct>>>();

  for (const [productId, quantity] of Array.from(requestedQuantities.entries())) {
    const product = await storage.getProduct(productId);
    if (!product) {
      unavailableItems.push({ productId, reason: "Product not found" });
      continue;
    }
    if (product.farmerId !== sellerId) {
      unavailableItems.push({ productId, reason: "Product does not belong to this dietary-plan seller" });
      continue;
    }
    if ((product.publicationStatus ?? "published") !== "published" || product.stock < 1) {
      unavailableItems.push({ productId, reason: "Product is currently unavailable" });
      continue;
    }
    if ((product.currency ?? "GBP") !== "GBP") {
      unavailableItems.push({ productId, reason: "Product currency is not supported by checkout" });
      continue;
    }
    if (
      requiredSubcategory &&
      (product.categoryId !== "dietary" || product.subcategoryId !== requiredSubcategory)
    ) {
      unavailableItems.push({ productId, reason: "Product is not part of the selected dietary plan" });
      continue;
    }
    const existingQuantity = originalByProduct.get(productId)?.quantity ?? 0;
    if (existingQuantity + quantity > product.stock) {
      unavailableItems.push({
        productId,
        reason: `Only ${product.stock} ${product.unit} available for ${product.name}`,
      });
      continue;
    }
    validatedProducts.set(productId, product);
  }

  // A plan or meal bundle is an all-or-nothing purchase. Never mutate the cart
  // when any requested ingredient is invalid or short on stock.
  if (unavailableItems.length > 0) {
    return { addedProductIds, unavailableItems };
  }

  const appliedProductIds: string[] = [];
  try {
    for (const [productId, quantity] of Array.from(requestedQuantities.entries())) {
      const product = validatedProducts.get(productId);
      if (!product) continue;
      const cartItem = await storage.addToCart(userId, product.id, quantity);
      audit({ action: "cart.item_added", actorId: userId, targetType: "cart", targetId: cartItem.id });
      appliedProductIds.push(product.id);
      for (let count = 0; count < quantity; count += 1) addedProductIds.push(product.id);
    }
  } catch (error: any) {
    // Restore the exact pre-operation quantities if a concurrent stock/cart
    // change causes a failure after validation.
    try {
      const currentCart = await storage.getCart(userId);
      for (const productId of appliedProductIds) {
        const currentItem = currentCart.find((item) => item.productId === productId);
        if (!currentItem) continue;
        const originalItem = originalByProduct.get(productId);
        if (originalItem) {
          await storage.updateCartItem(userId, currentItem.id, originalItem.quantity);
        } else {
          await storage.removeFromCart(userId, currentItem.id);
        }
      }
    } catch (rollbackError) {
      console.error("Failed to roll back dietary cart operation:", rollbackError);
    }
    return {
      addedProductIds: [],
      unavailableItems: [{
        productId: appliedProductIds.at(-1) ?? "dietary-plan",
        reason: error?.message || "Could not add the complete bundle",
      }],
    };
  }

  return { addedProductIds, unavailableItems };
}

export interface DietaryMeal {
  id: string;
  time: string;
  mealType: string;
  title: string;
  calories: number;
  image: string;
  iconType: "sun" | "snack" | "lunch" | "tea" | "moon";
  nutrition: {
    protein: number;
    fat: number;
    carbs: number;
    fibre: number;
    netCarbs: number;
  };
  products: DietaryProductItem[];
  bundlePrice: number;
  bundlePriceFormatted: string;
}

export interface DietaryPlanData {
  id: string;
  subcategory: string;
  title: string;
  totalCalories: number;
  seller: {
    id: string;
    name: string;
    logo: string;
    verified: boolean;
    verificationStatus: "verified" | "unverified" | "pending";
    verificationLabel: string;
    rating: number;
    reviewCount: number;
    activeDietPlans: number;
    ordersDelivered: number;
    tags: string[];
    bio: string;
    farmerPhoto: string;
    storeUrl: string;
  };
  meals: DietaryMeal[];
  nutritionDashboard: {
    calories: { current: number; target: number; percentage: number };
    protein: { current: number; target: number; percentage: number };
    totalCarbs: { current: number; target: number; percentage: number };
    netCarbs: { current: number; target: number; percentage: number };
    totalFat: { current: number; target: number; percentage: number };
    fibre: { current: number; target: number; percentage: number };
    waterIntake: { current: number; target: number; percentage: number; unit: string };
  };
  macronutrientBreakdown: {
    protein: { grams: number; percentage: number };
    fat: { grams: number; percentage: number };
    carbs: { grams: number; percentage: number };
  };
  additionalNutrients: {
    fibre: string;
    sugar: string;
    sodium: string;
    cholesterol: string;
  };
  pricing: {
    totalProductsCost: number;
    dietPlanServiceFee: number;
    deliveryCharges: number;
    totalAmount: number;
  };
}

// Master plans configuration mapped to database products & nutritional breakdown
const SUBCATEGORY_PLAN_TEMPLATES: Record<string, {
  title: string;
  totalCalories: number;
  meals: {
    id: string;
    time: string;
    mealType: string;
    title: string;
    calories: number;
    image: string;
    iconType: "sun" | "snack" | "lunch" | "tea" | "moon";
    nutrition: { protein: number; fat: number; carbs: number; fibre: number; netCarbs: number };
    items: { name: string; qty: number | string; unit: string; fallbackPrice: number }[];
  }[];
  nutritionDashboard: DietaryPlanData["nutritionDashboard"];
  macronutrientBreakdown: DietaryPlanData["macronutrientBreakdown"];
  additionalNutrients: DietaryPlanData["additionalNutrients"];
}> = {
  keto: {
    title: "Rorz's Keto Day Plan",
    totalCalories: 2394,
    meals: [
      {
        id: "meal-1-breakfast",
        time: "7:30 AM",
        mealType: "BREAKFAST",
        title: "Chicken & Avocado Bowl",
        calories: 540,
        image: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&auto=format&fit=crop&q=80",
        iconType: "sun",
        nutrition: { protein: 46, fat: 36, carbs: 8, fibre: 7, netCarbs: 4 },
        items: [
          { name: "Chicken Breast", qty: 250, unit: "g", fallbackPrice: 4.50 },
          { name: "Hass Avocado", qty: 2, unit: "pcs", fallbackPrice: 2.80 },
          { name: "Olive Oil (Extra Virgin)", qty: 20, unit: "ml", fallbackPrice: 0.50 },
          { name: "Lemon", qty: 1, unit: "pcs", fallbackPrice: 0.30 },
        ],
      },
      {
        id: "meal-2-morning-snack",
        time: "10:30 AM",
        mealType: "MORNING SNACK",
        title: "Protein Shake & Kiwi",
        calories: 220,
        image: "https://images.unsplash.com/photo-1553530666-ba11a7da3888?w=400&auto=format&fit=crop&q=80",
        iconType: "snack",
        nutrition: { protein: 25, fat: 6, carbs: 6, fibre: 3, netCarbs: 3 },
        items: [
          { name: "Whey Protein (Unflavoured)", qty: 1, unit: "scoop", fallbackPrice: 1.20 },
          { name: "Kiwi", qty: 1, unit: "pcs", fallbackPrice: 0.40 },
          { name: "Almond Milk (Unsweetened)", qty: 200, unit: "ml", fallbackPrice: 0.40 },
        ],
      },
      {
        id: "meal-3-lunch",
        time: "1:00 PM",
        mealType: "LUNCH",
        title: "Steak & Eggs",
        calories: 580,
        image: "https://images.unsplash.com/photo-1544025162-d76694265947?w=400&auto=format&fit=crop&q=80",
        iconType: "lunch",
        nutrition: { protein: 40, fat: 42, carbs: 5, fibre: 2, netCarbs: 3 },
        items: [
          { name: "Lean Rump Steak", qty: 400, unit: "g", fallbackPrice: 7.90 },
          { name: "Farm Fresh Eggs", qty: 4, unit: "pcs", fallbackPrice: 1.20 },
          { name: "Butter (Grass Fed)", qty: 10, unit: "g", fallbackPrice: 0.30 },
          { name: "Mixed Leaf Greens", qty: 50, unit: "g", fallbackPrice: 0.60 },
        ],
      },
      {
        id: "meal-4-evening-snack",
        time: "4:30 PM",
        mealType: "EVENING SNACK",
        title: "Matcha Green Tea",
        calories: 120,
        image: "https://images.unsplash.com/photo-1536256263959-770b48d82b0a?w=400&auto=format&fit=crop&q=80",
        iconType: "tea",
        nutrition: { protein: 4, fat: 2, carbs: 2, fibre: 1, netCarbs: 1 },
        items: [
          { name: "Matcha Green Tea Powder", qty: 1, unit: "tsp", fallbackPrice: 0.80 },
          { name: "Almonds", qty: 10, unit: "pcs", fallbackPrice: 0.60 },
        ],
      },
      {
        id: "meal-5-dinner",
        time: "7:30 PM",
        mealType: "DINNER",
        title: "Salmon & Asparagus",
        calories: 934,
        image: "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=400&auto=format&fit=crop&q=80",
        iconType: "moon",
        nutrition: { protein: 71, fat: 86, carbs: 13, fibre: 7, netCarbs: 6 },
        items: [
          { name: "Atlantic Salmon Fillet", qty: 200, unit: "g", fallbackPrice: 5.80 },
          { name: "Asparagus", qty: 150, unit: "g", fallbackPrice: 1.60 },
          { name: "Olive Oil (Extra Virgin)", qty: 15, unit: "ml", fallbackPrice: 0.40 },
        ],
      },
    ],
    nutritionDashboard: {
      calories: { current: 2394, target: 2500, percentage: 96 },
      protein: { current: 186, target: 180, percentage: 103 },
      totalCarbs: { current: 34, target: 50, percentage: 68 },
      netCarbs: { current: 17, target: 30, percentage: 57 },
      totalFat: { current: 172, target: 170, percentage: 101 },
      fibre: { current: 26, target: 25, percentage: 104 },
      waterIntake: { current: 3.0, target: 3.0, percentage: 100, unit: "L" },
    },
    macronutrientBreakdown: {
      protein: { grams: 186, percentage: 31 },
      fat: { grams: 172, percentage: 65 },
      carbs: { grams: 34, percentage: 6 },
    },
    additionalNutrients: {
      fibre: "26g",
      sugar: "6g",
      sodium: "1,240mg",
      cholesterol: "586mg",
    },
  },
  "high-protein": {
    title: "Pro-Athlete High-Protein Power Plan",
    totalCalories: 2750,
    meals: [
      {
        id: "meal-hp-1",
        time: "7:00 AM",
        mealType: "BREAKFAST",
        title: "Egg Whites & Oats Power Bowl",
        calories: 620,
        image: "https://images.unsplash.com/photo-1525351484163-7529414344d8?w=400&auto=format&fit=crop&q=80",
        iconType: "sun",
        nutrition: { protein: 55, fat: 12, carbs: 65, fibre: 8, netCarbs: 57 },
        items: [
          { name: "Farm Fresh Eggs", qty: 6, unit: "pcs", fallbackPrice: 2.10 },
          { name: "Gluten-Free Oats", qty: 100, unit: "g", fallbackPrice: 1.20 },
          { name: "Almond Milk", qty: 250, unit: "ml", fallbackPrice: 0.60 },
        ],
      },
      {
        id: "meal-hp-2",
        time: "10:30 AM",
        mealType: "MORNING SNACK",
        title: "Whey Isolate & Spirulina Shake",
        calories: 310,
        image: "https://images.unsplash.com/photo-1553530666-ba11a7da3888?w=400&auto=format&fit=crop&q=80",
        iconType: "snack",
        nutrition: { protein: 42, fat: 4, carbs: 12, fibre: 4, netCarbs: 8 },
        items: [
          { name: "Whey Protein Isolate (Farm Fresh)", qty: 2, unit: "scoop", fallbackPrice: 2.40 },
          { name: "Spirulina Protein Powder", qty: 1, unit: "tsp", fallbackPrice: 1.50 },
        ],
      },
      {
        id: "meal-hp-3",
        time: "1:30 PM",
        mealType: "LUNCH",
        title: "Grilled Chicken Breast & Quinoa",
        calories: 780,
        image: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&auto=format&fit=crop&q=80",
        iconType: "lunch",
        nutrition: { protein: 68, fat: 18, carbs: 70, fibre: 9, netCarbs: 61 },
        items: [
          { name: "Chicken Breast", qty: 350, unit: "g", fallbackPrice: 6.20 },
          { name: "Mixed Leaf Greens", qty: 100, unit: "g", fallbackPrice: 1.10 },
          { name: "Olive Oil (Extra Virgin)", qty: 15, unit: "ml", fallbackPrice: 0.40 },
        ],
      },
      {
        id: "meal-hp-4",
        time: "5:00 PM",
        mealType: "EVENING SNACK",
        title: "Hemp Protein Bar & Almonds",
        calories: 280,
        image: "https://images.unsplash.com/photo-1536256263959-770b48d82b0a?w=400&auto=format&fit=crop&q=80",
        iconType: "tea",
        nutrition: { protein: 24, fat: 14, carbs: 16, fibre: 6, netCarbs: 10 },
        items: [
          { name: "Hemp Protein Powder", qty: 1, unit: "scoop", fallbackPrice: 1.20 },
          { name: "Raw Almonds", qty: 20, unit: "pcs", fallbackPrice: 1.10 },
        ],
      },
      {
        id: "meal-hp-5",
        time: "8:00 PM",
        mealType: "DINNER",
        title: "Lean Rump Steak & Steamed Greens",
        calories: 760,
        image: "https://images.unsplash.com/photo-1544025162-d76694265947?w=400&auto=format&fit=crop&q=80",
        iconType: "moon",
        nutrition: { protein: 62, fat: 28, carbs: 14, fibre: 5, netCarbs: 9 },
        items: [
          { name: "Lean Rump Steak", qty: 450, unit: "g", fallbackPrice: 8.80 },
          { name: "Asparagus", qty: 200, unit: "g", fallbackPrice: 1.90 },
        ],
      },
    ],
    nutritionDashboard: {
      calories: { current: 2750, target: 2800, percentage: 98 },
      protein: { current: 251, target: 220, percentage: 114 },
      totalCarbs: { current: 177, target: 200, percentage: 88 },
      netCarbs: { current: 145, target: 170, percentage: 85 },
      totalFat: { current: 76, target: 80, percentage: 95 },
      fibre: { current: 32, target: 30, percentage: 106 },
      waterIntake: { current: 4.0, target: 4.0, percentage: 100, unit: "L" },
    },
    macronutrientBreakdown: {
      protein: { grams: 251, percentage: 42 },
      fat: { grams: 76, percentage: 28 },
      carbs: { grams: 177, percentage: 30 },
    },
    additionalNutrients: {
      fibre: "32g",
      sugar: "11g",
      sodium: "1,450mg",
      cholesterol: "420mg",
    },
  },
  vegan: {
    title: "Plant-Powered Vegan Day Plan",
    totalCalories: 2210,
    meals: [
      {
        id: "meal-vegan-1",
        time: "7:30 AM",
        mealType: "BREAKFAST",
        title: "Berry Chia Overnight Oats",
        calories: 510,
        image: "https://images.unsplash.com/photo-1517673132405-a56a62b18caf?w=400&auto=format&fit=crop&q=80",
        iconType: "sun",
        nutrition: { protein: 18, fat: 16, carbs: 72, fibre: 14, netCarbs: 58 },
        items: [
          { name: "Gluten-Free Oats", qty: 90, unit: "g", fallbackPrice: 1.10 },
          { name: "Chia Seeds", qty: 25, unit: "g", fallbackPrice: 0.85 },
          { name: "Almond Milk", qty: 250, unit: "ml", fallbackPrice: 0.60 },
          { name: "Mixed Berries", qty: 120, unit: "g", fallbackPrice: 1.80 },
        ],
      },
      {
        id: "meal-vegan-2",
        time: "10:30 AM",
        mealType: "MORNING SNACK",
        title: "Kiwi, Almond & Spinach Smoothie",
        calories: 260,
        image: "https://images.unsplash.com/photo-1553530666-ba11a7da3888?w=400&auto=format&fit=crop&q=80",
        iconType: "snack",
        nutrition: { protein: 9, fat: 11, carbs: 34, fibre: 8, netCarbs: 26 },
        items: [
          { name: "Kiwi", qty: 2, unit: "pcs", fallbackPrice: 0.80 },
          { name: "Raw Almonds", qty: 20, unit: "g", fallbackPrice: 1.10 },
          { name: "Baby Spinach", qty: 60, unit: "g", fallbackPrice: 0.75 },
        ],
      },
      {
        id: "meal-vegan-3",
        time: "1:00 PM",
        mealType: "LUNCH",
        title: "Roasted Chickpea Quinoa Bowl",
        calories: 640,
        image: "https://images.unsplash.com/photo-1547592180-85f173990554?w=400&auto=format&fit=crop&q=80",
        iconType: "lunch",
        nutrition: { protein: 27, fat: 19, carbs: 88, fibre: 18, netCarbs: 70 },
        items: [
          { name: "Chickpeas", qty: 180, unit: "g", fallbackPrice: 1.30 },
          { name: "Quinoa", qty: 100, unit: "g", fallbackPrice: 1.60 },
          { name: "Mixed Leaf Greens", qty: 100, unit: "g", fallbackPrice: 1.10 },
          { name: "Olive Oil (Extra Virgin)", qty: 15, unit: "ml", fallbackPrice: 0.40 },
        ],
      },
      {
        id: "meal-vegan-4",
        time: "7:00 PM",
        mealType: "DINNER",
        title: "Lentil, Tofu & Garden Vegetable Curry",
        calories: 800,
        image: "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&auto=format&fit=crop&q=80",
        iconType: "moon",
        nutrition: { protein: 42, fat: 25, carbs: 101, fibre: 25, netCarbs: 76 },
        items: [
          { name: "Red Lentils", qty: 180, unit: "g", fallbackPrice: 1.45 },
          { name: "Organic Tofu", qty: 200, unit: "g", fallbackPrice: 2.40 },
          { name: "Garden Vegetables", qty: 250, unit: "g", fallbackPrice: 2.10 },
        ],
      },
    ],
    nutritionDashboard: {
      calories: { current: 2210, target: 2300, percentage: 96 },
      protein: { current: 96, target: 90, percentage: 107 },
      totalCarbs: { current: 295, target: 310, percentage: 95 },
      netCarbs: { current: 230, target: 250, percentage: 92 },
      totalFat: { current: 71, target: 75, percentage: 95 },
      fibre: { current: 65, target: 40, percentage: 163 },
      waterIntake: { current: 2.8, target: 3.0, percentage: 93, unit: "L" },
    },
    macronutrientBreakdown: {
      protein: { grams: 96, percentage: 18 },
      fat: { grams: 71, percentage: 29 },
      carbs: { grams: 295, percentage: 53 },
    },
    additionalNutrients: {
      fibre: "65g",
      sugar: "42g",
      sodium: "1,080mg",
      cholesterol: "0mg",
    },
  },
  diabetic: {
    title: "Steady Energy Diabetic-Friendly Plan",
    totalCalories: 1980,
    meals: [
      {
        id: "meal-diabetic-1",
        time: "7:30 AM",
        mealType: "BREAKFAST",
        title: "Spinach Omelette & Avocado",
        calories: 430,
        image: "https://images.unsplash.com/photo-1525351484163-7529414344d8?w=400&auto=format&fit=crop&q=80",
        iconType: "sun",
        nutrition: { protein: 29, fat: 28, carbs: 16, fibre: 8, netCarbs: 8 },
        items: [
          { name: "Farm Fresh Eggs", qty: 3, unit: "pcs", fallbackPrice: 1.20 },
          { name: "Baby Spinach", qty: 80, unit: "g", fallbackPrice: 0.85 },
          { name: "Hass Avocado", qty: 1, unit: "pcs", fallbackPrice: 1.40 },
        ],
      },
      {
        id: "meal-diabetic-2",
        time: "10:30 AM",
        mealType: "MORNING SNACK",
        title: "Greek Yoghurt, Berries & Seeds",
        calories: 240,
        image: "https://images.unsplash.com/photo-1488477181946-6428a0291777?w=400&auto=format&fit=crop&q=80",
        iconType: "snack",
        nutrition: { protein: 18, fat: 9, carbs: 23, fibre: 6, netCarbs: 17 },
        items: [
          { name: "Greek Yoghurt", qty: 180, unit: "g", fallbackPrice: 1.30 },
          { name: "Mixed Berries", qty: 80, unit: "g", fallbackPrice: 1.20 },
          { name: "Chia Seeds", qty: 15, unit: "g", fallbackPrice: 0.55 },
        ],
      },
      {
        id: "meal-diabetic-3",
        time: "1:00 PM",
        mealType: "LUNCH",
        title: "Grilled Chicken & Quinoa Greens",
        calories: 590,
        image: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&auto=format&fit=crop&q=80",
        iconType: "lunch",
        nutrition: { protein: 52, fat: 18, carbs: 49, fibre: 11, netCarbs: 38 },
        items: [
          { name: "Chicken Breast", qty: 220, unit: "g", fallbackPrice: 4.20 },
          { name: "Quinoa", qty: 80, unit: "g", fallbackPrice: 1.30 },
          { name: "Mixed Leaf Greens", qty: 120, unit: "g", fallbackPrice: 1.20 },
        ],
      },
      {
        id: "meal-diabetic-4",
        time: "7:00 PM",
        mealType: "DINNER",
        title: "Baked Salmon & Roasted Vegetables",
        calories: 720,
        image: "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=400&auto=format&fit=crop&q=80",
        iconType: "moon",
        nutrition: { protein: 58, fat: 37, carbs: 35, fibre: 12, netCarbs: 23 },
        items: [
          { name: "Atlantic Salmon Fillet", qty: 220, unit: "g", fallbackPrice: 6.20 },
          { name: "Garden Vegetables", qty: 250, unit: "g", fallbackPrice: 2.10 },
          { name: "Olive Oil (Extra Virgin)", qty: 10, unit: "ml", fallbackPrice: 0.30 },
        ],
      },
    ],
    nutritionDashboard: {
      calories: { current: 1980, target: 2000, percentage: 99 },
      protein: { current: 157, target: 150, percentage: 105 },
      totalCarbs: { current: 123, target: 140, percentage: 88 },
      netCarbs: { current: 86, target: 100, percentage: 86 },
      totalFat: { current: 92, target: 95, percentage: 97 },
      fibre: { current: 37, target: 35, percentage: 106 },
      waterIntake: { current: 2.5, target: 2.5, percentage: 100, unit: "L" },
    },
    macronutrientBreakdown: {
      protein: { grams: 157, percentage: 32 },
      fat: { grams: 92, percentage: 42 },
      carbs: { grams: 123, percentage: 26 },
    },
    additionalNutrients: {
      fibre: "37g",
      sugar: "24g",
      sodium: "1,120mg",
      cholesterol: "390mg",
    },
  },
};

const FEATURED_PLAN_IDS = ["keto", "vegan", "high-protein", "diabetic"] as const;

function resolvePlanId(value: unknown): keyof typeof SUBCATEGORY_PLAN_TEMPLATES {
  const requested = typeof value === "string" ? value : "keto";
  return Object.prototype.hasOwnProperty.call(SUBCATEGORY_PLAN_TEMPLATES, requested)
    ? requested
    : "keto";
}

export function registerDietaryRoutes(
  app: Express,
  deps: {
    getUserIdOrSession(req: Request): string;
    touchGuestSession(req: Request): void;
    mergeGuestCartIfNeeded(req: Request): Promise<void>;
  },
): void {
  app.get("/api/dietary/plan-options", (_req: Request, res: Response) => {
    return res.json({
      plans: FEATURED_PLAN_IDS.map((id) => {
        const template = SUBCATEGORY_PLAN_TEMPLATES[id];
        return {
          id,
          title: template.title,
          totalCalories: template.totalCalories,
          mealCount: template.meals.length,
          href: `/dietary?subcategory=${encodeURIComponent(id)}`,
        };
      }),
    });
  });

  // Get active dietary plan (supporting subcategory parameter with real database lookups)
  app.get("/api/dietary/plans", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=120");
    const subcat = resolvePlanId(req.query.subcategory);
    const template = SUBCATEGORY_PLAN_TEMPLATES[subcat];

    try {
      // Resolve the canonical MVP seller by email; never infer ownership from a
      // hardcoded UUID or from a product snapshot.
      const seller = await authStorage.getUserByEmail(configuredCatalogOwnerEmail());
      if (!seller || seller.accountStatus !== "active" || (seller.role !== "farmer" && !seller.sellerEnabled)) {
        return res.status(503).json({ error: "The configured dietary-plan seller is unavailable" });
      }
      const sellerId = seller.id;

      // 1. Fetch real products owned by the configured seller from storage/database.
      const allDbProducts = await storage.getProducts({ categoryId: "dietary", inStock: true });
      const cartEligibleProducts = allDbProducts.filter(
        (product) =>
          product.farmerId === sellerId &&
          (product.publicationStatus ?? "published") === "published" &&
          (product.currency ?? "GBP") === "GBP",
      );
      const subcategoryProducts = cartEligibleProducts.filter(
        (product) => product.subcategoryId === subcat,
      );
      // 2. Determine seller verification and seller-facing statistics from database.
      const verificationCase = await sellerVerificationRepository.getCase(sellerId);
      const verificationExpired = Boolean(
        verificationCase?.expiresAt && verificationCase.expiresAt <= new Date(),
      );
      const isVerified = verificationCase?.status === "verified" && !verificationExpired;
      let verificationStatus: "verified" | "unverified" | "pending" = "unverified";
      let verificationLabel = "Unverified Seller";
      if (isVerified) {
        verificationStatus = "verified";
        verificationLabel = "Verified Seller";
      } else if (["in_progress", "pending_review", "needs_information"].includes(verificationCase?.status ?? "")) {
        verificationStatus = "pending";
        verificationLabel = "Verification Pending";
      }
      const sellerOrders = await storage.getSellerOrders(sellerId);
      const ordersDelivered = sellerOrders.filter((order) =>
        ["delivered", "completed"].includes(String(order.status).toLowerCase()),
      ).length;

      // 3. Map real database products & calculate prices dynamically
      let totalProductsCost = 0;

      const dynamicMeals: DietaryMeal[] = template.meals.map((meal) => {
        let mealBundleTotal = 0;

        const dynamicProducts: DietaryProductItem[] = meal.items.map((item) => {
          // Find matching real product in DB if available
          const matchedDbProduct = subcategoryProducts.find(
            (p) => p.name.toLowerCase().includes(item.name.toLowerCase()) ||
                   item.name.toLowerCase().includes(p.name.toLowerCase())
          );
          const price = matchedDbProduct?.price ?? 0;
          const productId = matchedDbProduct?.id ?? `unavailable-${item.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
          if (matchedDbProduct) mealBundleTotal += price;

          return {
            id: productId,
            name: matchedDbProduct?.name ?? item.name,
            qty: matchedDbProduct ? 1 : item.qty,
            unit: matchedDbProduct?.unit ?? item.unit,
            price: price,
            formattedPrice: matchedDbProduct ? `£${price.toFixed(2)}` : "Unavailable",
            isOrganic: matchedDbProduct?.isOrganic ?? true,
            availableForCart: Boolean(matchedDbProduct),
          };
        });

        totalProductsCost += mealBundleTotal;

        return {
          id: meal.id,
          time: meal.time,
          mealType: meal.mealType as any,
          title: meal.title,
          calories: meal.calories,
          image: meal.image,
          iconType: meal.iconType,
          nutrition: meal.nutrition,
          products: dynamicProducts,
          bundlePrice: Number(mealBundleTotal.toFixed(2)),
          bundlePriceFormatted: `£${mealBundleTotal.toFixed(2)}`,
        };
      });

      const dietPlanServiceFee = 0;
      const totalAmount = Number((totalProductsCost + dietPlanServiceFee).toFixed(2));

      // 4. Build response with real DB values
      const responseData: DietaryPlanData = {
        id: `plan-${subcat}`,
        subcategory: subcat,
        title: template.title,
        totalCalories: template.totalCalories,
        seller: {
          id: sellerId,
          name: seller.name || [seller.firstName, seller.lastName].filter(Boolean).join(" ") || "Unnamed seller",
          logo: seller.avatar || seller.profileImageUrl || "/category-logos/daily-needs.svg",
          verified: isVerified,
          verificationStatus: verificationStatus,
          verificationLabel: verificationLabel,
          rating: Number.isFinite(seller.rating) ? Number(seller.rating) : 0,
          reviewCount: Number.isFinite(seller.reviewCount) ? Number(seller.reviewCount) : 0,
          activeDietPlans: Object.keys(SUBCATEGORY_PLAN_TEMPLATES).length,
          ordersDelivered,
          tags: [
            {
              keto: "Keto Nutrition",
              vegan: "Plant Based",
              "high-protein": "High Protein",
              diabetic: "Diabetic Friendly",
            }[subcat] ?? "Balanced Nutrition",
            seller.location || "Location not provided",
            "Farm Fresh Ingredients",
          ],
          bio: `Products in this dietary plan are supplied by ${seller.name || "the verified marketplace seller"}.`,
          farmerPhoto: seller.avatar || seller.profileImageUrl || subcategoryProducts[0]?.images?.[0] || "",
          storeUrl: `/sellers/${encodeURIComponent(sellerId)}`,
        },
        meals: dynamicMeals,
        nutritionDashboard: template.nutritionDashboard,
        macronutrientBreakdown: template.macronutrientBreakdown,
        additionalNutrients: template.additionalNutrients,
        pricing: {
          totalProductsCost: Number(totalProductsCost.toFixed(2)),
          dietPlanServiceFee: dietPlanServiceFee,
          deliveryCharges: 0,
          totalAmount: totalAmount,
        },
      };

      return res.json(responseData);
    } catch (err: any) {
      console.error("Failed to load dietary plan from DB:", err);
      return res.status(500).json({ error: "Failed to load dynamic dietary plan" });
    }
  });

  // Backward-compatible keto-day route
  app.get("/api/dietary/plans/keto-day", async (req: Request, res: Response) => {
    req.query.subcategory = "keto";
    return (app._router.handle as any)({ ...req, url: "/api/dietary/plans?subcategory=keto" }, res);
  });

  // Order individual meal bundle into user cart
  app.post("/api/dietary/add-bundle", async (req: Request, res: Response) => {
    const { bundleTitle, products } = req.body ?? {};

    try {
      deps.touchGuestSession(req);
      await deps.mergeGuestCartIfNeeded(req);
      const userIdOrSession = deps.getUserIdOrSession(req);
      const seller = await authStorage.getUserByEmail(configuredCatalogOwnerEmail());
      if (!seller || seller.accountStatus !== "active") {
        return res.status(503).json({ error: "The configured dietary-plan seller is unavailable" });
      }
      const productIds = Array.isArray(products)
        ? products.map((item: any) => typeof item?.id === "string" ? item.id : "").filter(Boolean)
        : [];
      if (productIds.length === 0) {
        return res.status(400).json({ error: "This bundle has no available products" });
      }

      const result = await addDietaryProductsToCart(userIdOrSession, productIds, seller.id);
      if (result.addedProductIds.length === 0) {
        return res.status(409).json({
          error: "The products in this bundle are currently unavailable",
          unavailableItems: result.unavailableItems,
        });
      }

      return res.json({
        success: true,
        message: `Added ${bundleTitle || "Meal Bundle"} to cart!`,
        addedCount: result.addedProductIds.length,
        unavailableItems: result.unavailableItems,
      });
    } catch (e: any) {
      return res.status(500).json({ error: e.message || "Failed to add bundle to cart" });
    }
  });

  // Order complete day plan
  app.post("/api/dietary/buy-complete-plan", async (req: Request, res: Response) => {
    const subcat = resolvePlanId(req.body?.subcategory);
    const template = SUBCATEGORY_PLAN_TEMPLATES[subcat];

    try {
      deps.touchGuestSession(req);
      await deps.mergeGuestCartIfNeeded(req);
      const userIdOrSession = deps.getUserIdOrSession(req);
      const seller = await authStorage.getUserByEmail(configuredCatalogOwnerEmail());
      if (!seller || seller.accountStatus !== "active") {
        return res.status(503).json({ error: "The configured dietary-plan seller is unavailable" });
      }
      const requestedIds = Array.isArray(req.body?.productIds)
        ? req.body.productIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
        : [];
      if (requestedIds.length === 0) {
        return res.status(400).json({ error: "This dietary plan has no purchasable products" });
      }

      const result = await addDietaryProductsToCart(userIdOrSession, requestedIds, seller.id, subcat);
      if (result.addedProductIds.length === 0) {
        return res.status(409).json({
          error: "No products from this plan are currently available",
          unavailableItems: result.unavailableItems,
        });
      }

      return res.json({
        success: true,
        message: `Complete ${template.title} added to your cart!`,
        addedCount: result.addedProductIds.length,
        unavailableItems: result.unavailableItems,
      });
    } catch (e: any) {
      return res.status(500).json({ error: e.message || "Failed to order complete plan" });
    }
  });
}
