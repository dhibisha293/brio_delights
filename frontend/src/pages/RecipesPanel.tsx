import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ChefHat,
  Clock,
  Edit2,
  Eye,
  Flame,
  ImagePlus,
  Plus,
  Scale,
  Search,
  Sparkles,
  Thermometer,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  addRecipe,
  deleteRecipe,
  getPantryPrices,
  listRecipes,
  updateRecipe,
  type PantryPriceInfo,
  type Recipe,
  type RecipePayload,
} from "../api";

const RECIPE_CATEGORIES = [
  "Cake",
  "Brownies",
  "Cookies",
  "Desserts",
  "Cupcakes",
  "Pastries",
  "Breads",
  "Other",
];

const MEASUREMENT_UNITS = [
  "g",
  "kg",
  "ml",
  "litre",
  "tsp",
  "tbsp",
  "pieces",
  "cups",
  "pinch",
  "oz",
  "packet",
  "box",
];

const OVEN_MODES = [
  "Convection",
  "Conventional",
  "Top & Bottom",
  "Fan Assisted",
  "Grill",
  "Air Fryer",
  "No Bake",
  "Steamed",
];

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function rupees(value: number | null | undefined): string {
  if (value == null) return "—";
  return `₹${value.toFixed(2)}`;
}

function normalizeUnit(unit: string): string {
  const u = unit.trim().toLowerCase();
  if (["l", "litre", "litres", "liter", "liters"].includes(u)) return "litre";
  if (["pc", "pcs", "piece", "pieces"].includes(u)) return "pieces";
  if (["cup", "cups"].includes(u)) return "cups";
  return u;
}

function convertQty(qty: number, fromUnit: string, toUnit: string): number | null {
  const fu = normalizeUnit(fromUnit);
  const tu = normalizeUnit(toUnit);
  if (fu === tu) return qty;
  if (fu === "g" && tu === "kg") return qty / 1000;
  if (fu === "kg" && tu === "g") return qty * 1000;
  if (fu === "ml" && tu === "litre") return qty / 1000;
  if (fu === "litre" && tu === "ml") return qty * 1000;
  return null;
}

function estimateIngredientCost(
  name: string,
  quantityStr: string,
  unit: string,
  priceMap: Map<string, PantryPriceInfo>
): { matched: boolean; cost: number | null } {
  const key = name.trim().toLowerCase();
  if (!key) return { matched: false, cost: null };
  const entry = priceMap.get(key);
  if (!entry) return { matched: false, cost: null };
  const qty = Number(quantityStr);
  if (!Number.isFinite(qty) || qty <= 0) return { matched: true, cost: null };
  const converted = convertQty(qty, unit, entry.unit);
  if (converted == null) return { matched: true, cost: null };
  return { matched: true, cost: Math.round(converted * entry.unit_cost * 100) / 100 };
}

async function compressImageToDataUrl(
  file: File,
  maxWidth = 960,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function RecipesPanel() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [pantryPrices, setPantryPrices] = useState<PantryPriceInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");

  const [view, setView] = useState<"list" | "form" | "view">("list");
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [viewingRecipe, setViewingRecipe] = useState<Recipe | null>(null);
  const [recipeToDelete, setRecipeToDelete] = useState<Recipe | null>(null);

  const pantryPriceMap = useMemo(() => {
    const map = new Map<string, PantryPriceInfo>();
    for (const item of pantryPrices) {
      map.set(item.name.trim().toLowerCase(), item);
    }
    return map;
  }, [pantryPrices]);

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      const [recipesData, pricesData] = await Promise.all([
        listRecipes(),
        getPantryPrices().catch(() => [] as PantryPriceInfo[]),
      ]);
      setRecipes(recipesData);
      setPantryPrices(pricesData);
    } catch (err: any) {
      setError(err?.message || "Failed to load recipes.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleDeleteConfirm(id: string) {
    try {
      await deleteRecipe(id);
      if (viewingRecipe?.id === id) {
        setViewingRecipe(null);
        setView("list");
      }
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to delete recipe.");
    } finally {
      setRecipeToDelete(null);
    }
  }

  const availableCategories = useMemo(() => {
    const extras = recipes
      .map((r) => r.category)
      .filter((c) => c && !RECIPE_CATEGORIES.includes(c));
    return ["All", ...RECIPE_CATEGORIES, ...Array.from(new Set(extras))];
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      const matchesCategory =
        selectedCategory === "All" ||
        r.category.toLowerCase() === selectedCategory.toLowerCase();
      const matchesSearch =
        !q ||
        r.name.toLowerCase().includes(q) ||
        (r.description || "").toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [recipes, searchQuery, selectedCategory]);

  if (view === "form") {
    return (
      <RecipeForm
        initialData={editingRecipe}
        pantryPriceMap={pantryPriceMap}
        onClose={() => {
          setView("list");
          setEditingRecipe(null);
        }}
        onSuccess={async () => {
          setView("list");
          setEditingRecipe(null);
          await loadData();
        }}
      />
    );
  }

  if (view === "view" && viewingRecipe) {
    return (
      <>
        <RecipeView
          recipe={viewingRecipe}
          onClose={() => {
            setView("list");
            setViewingRecipe(null);
          }}
          onEdit={() => {
            setEditingRecipe(viewingRecipe);
            setView("form");
          }}
          onDelete={() => setRecipeToDelete(viewingRecipe)}
        />
        {recipeToDelete && (
          <DeleteModal
            recipe={recipeToDelete}
            onCancel={() => setRecipeToDelete(null)}
            onConfirm={() => handleDeleteConfirm(recipeToDelete.id)}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col gap-4 rounded-3xl border border-lav-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lav-100 text-lav-600">
            <BookOpen className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-lav-600">
              Recipe Collection
            </p>
            <p className="text-2xl font-bold text-lav-900">
              {recipes.length} {recipes.length === 1 ? "Recipe" : "Recipes"}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-lav-400" />
            <input
              type="text"
              placeholder="Search recipes by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-full border border-lav-200 bg-lav-50/40 py-2.5 pl-10 pr-4 text-sm text-lav-900 outline-none transition-all placeholder:text-lav-400 focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20 sm:w-64"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingRecipe(null);
              setView("form");
            }}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-lav-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-lav-700"
          >
            <Plus className="h-4 w-4" />
            Add New Recipe
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {availableCategories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                active
                  ? "bg-lav-600 text-white shadow-sm"
                  : "border border-lav-200 bg-white text-lav-700 hover:border-lav-300 hover:bg-lav-50"
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Recipe Cards Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-lav-200 bg-white py-16 text-lav-600 shadow-sm">
          <div className="mb-4 h-9 w-9 animate-spin rounded-full border-4 border-lav-200 border-t-lav-600" />
          <p className="text-sm font-medium">Loading your recipes…</p>
        </div>
      ) : recipes.length === 0 ? (
        <div className="rounded-3xl border border-lav-200 bg-white px-6 py-16 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-lav-50 text-lav-500">
            <ChefHat className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-bold text-lav-900">No recipes yet</h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-lav-600">
            Start building your bakery recipe book with ingredients, step-by-step instructions, and baking temperatures.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingRecipe(null);
              setView("form");
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-lav-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-lav-700"
          >
            <Plus className="h-4 w-4" />
            Add New Recipe
          </button>
        </div>
      ) : filteredRecipes.length === 0 ? (
        <div className="rounded-3xl border border-lav-200 bg-white px-6 py-14 text-center shadow-sm">
          <p className="text-sm font-medium text-lav-600">
            No recipes found matching{" "}
            {searchQuery ? `"${searchQuery}"` : "the selected category"}.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setSelectedCategory("All");
            }}
            className="mt-4 rounded-full bg-lav-50 px-4 py-2 text-xs font-semibold text-lav-700 hover:bg-lav-100"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredRecipes.map((recipe) => (
            <article
              key={recipe.id}
              onClick={() => {
                setViewingRecipe(recipe);
                setView("view");
              }}
              className="group flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-lav-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-lav-300 hover:shadow-md"
            >
              {/* Card Image */}
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-lav-50">
                {recipe.image_url ? (
                  <img
                    src={recipe.image_url}
                    alt={recipe.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-lav-50 to-lav-100 text-lav-400">
                    <ChefHat className="h-10 w-10 stroke-[1.5]" />
                    <span className="mt-1.5 text-xs font-medium text-lav-500">
                      No photo added
                    </span>
                  </div>
                )}
                <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-lav-800 shadow-sm backdrop-blur-sm">
                  {recipe.category}
                </span>
              </div>

              {/* Card Body */}
              <div className="flex flex-1 flex-col p-5">
                <h3
                  className="line-clamp-1 text-lg font-bold text-lav-900"
                  style={{ fontFamily: "var(--serif)" }}
                >
                  {recipe.name}
                </h3>
                {recipe.description ? (
                  <p className="mt-1 line-clamp-2 text-sm text-lav-600">
                    {recipe.description}
                  </p>
                ) : (
                  <p className="mt-1 text-xs italic text-lav-400">
                    {recipe.ingredients.length} ingredients
                    {recipe.steps?.length ? ` · ${recipe.steps.length} steps` : ""}
                  </p>
                )}

                <div className="mt-auto pt-4">
                  <div className="flex items-center justify-between border-t border-lav-100 pt-3 text-xs text-lav-500">
                    <span>Updated {formatDate(recipe.updated_at || recipe.created_at)}</span>
                    {recipe.yield_text && (
                      <span className="truncate max-w-[9rem] font-medium text-lav-700">
                        {recipe.yield_text}
                      </span>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div
                    className="mt-3 flex items-center justify-end gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setViewingRecipe(recipe);
                        setView("view");
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-lav-50 px-3 py-1.5 text-xs font-semibold text-lav-700 transition-colors hover:bg-lav-100"
                      title="View recipe"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRecipe(recipe);
                        setView("form");
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-lav-50 px-3 py-1.5 text-xs font-semibold text-lav-700 transition-colors hover:bg-lav-100"
                      title="Edit recipe"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecipeToDelete(recipe)}
                      className="inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-100"
                      title="Delete recipe"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {recipeToDelete && (
        <DeleteModal
          recipe={recipeToDelete}
          onCancel={() => setRecipeToDelete(null)}
          onConfirm={() => handleDeleteConfirm(recipeToDelete.id)}
        />
      )}
    </div>
  );
}

function DeleteModal({
  recipe,
  onCancel,
  onConfirm,
}: {
  recipe: Recipe;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-lav-950/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-lav-200 bg-white p-6 shadow-xl">
        <h2 className="flex items-center gap-2 text-xl font-bold text-lav-900">
          <AlertCircle className="h-5 w-5 text-red-500" />
          Delete Recipe
        </h2>
        <p className="mt-2 text-sm text-lav-700">
          Are you sure you want to delete <strong>{recipe.name}</strong>? This action cannot be undone and will <strong>not</strong> affect your Pantry stock.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full bg-lav-50 px-5 py-2.5 text-sm font-semibold text-lav-700 hover:bg-lav-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-full bg-red-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-600"
          >
            Yes, Delete
          </button>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// RECIPE FORM (ADD & EDIT)
// -----------------------------------------------------------------------------

type DraftIngredient = {
  name: string;
  quantity: string;
  unit: string;
};

type DraftStep = {
  instruction: string;
  image_url: string | null;
};

function RecipeForm({
  initialData,
  pantryPriceMap,
  onClose,
  onSuccess,
}: {
  initialData: Recipe | null;
  pantryPriceMap: Map<string, PantryPriceInfo>;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const isEditing = !!initialData;

  const [name, setName] = useState(initialData?.name || "");
  const [category, setCategory] = useState(
    initialData?.category || RECIPE_CATEGORIES[0]
  );
  const [imageUrl, setImageUrl] = useState<string | null>(
    initialData?.image_url || null
  );
  const [description, setDescription] = useState(
    initialData?.description || ""
  );
  const [yieldText, setYieldText] = useState(initialData?.yield_text || "");

  const [ingredients, setIngredients] = useState<DraftIngredient[]>(
    initialData?.ingredients?.length
      ? initialData.ingredients.map((i) => ({
          name: i.name || "",
          quantity: String(i.quantity),
          unit: i.unit || "g",
        }))
      : [{ name: "", quantity: "", unit: "g" }]
  );

  const [steps, setSteps] = useState<DraftStep[]>(
    initialData?.steps?.length
      ? initialData.steps.map((s) => ({
          instruction: s.instruction,
          image_url: s.image_url || null,
        }))
      : [{ instruction: "", image_url: null }]
  );

  const [ovenTempC, setOvenTempC] = useState(
    initialData?.oven_temp_c != null ? String(initialData.oven_temp_c) : ""
  );
  const [bakingDurationMin, setBakingDurationMin] = useState(
    initialData?.baking_duration_min != null
      ? String(initialData.baking_duration_min)
      : ""
  );
  const [ovenMode, setOvenMode] = useState(initialData?.oven_mode || "");
  const [notes, setNotes] = useState(initialData?.notes || "");

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const totalEstimatedCost = useMemo(() => {
    let sum = 0;
    let hasAny = false;
    for (const ing of ingredients) {
      const est = estimateIngredientCost(
        ing.name,
        ing.quantity,
        ing.unit,
        pantryPriceMap
      );
      if (est.cost != null) {
        sum += est.cost;
        hasAny = true;
      }
    }
    return hasAny ? Math.round(sum * 100) / 100 : null;
  }, [ingredients, pantryPriceMap]);

  async function handleMainImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 960, 0.82);
      setImageUrl(dataUrl);
    } catch (err: any) {
      setError(err?.message || "Could not process image.");
    }
  }

  async function handleStepImageChange(
    index: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 720, 0.8);
      setSteps((prev) =>
        prev.map((s, i) => (i === index ? { ...s, image_url: dataUrl } : s))
      );
    } catch (err: any) {
      setError(err?.message || "Could not process step image.");
    }
  }

  function addIngredientRow() {
    setIngredients((prev) => [...prev, { name: "", quantity: "", unit: "g" }]);
  }

  function updateIngredientRow(index: number, patch: Partial<DraftIngredient>) {
    setIngredients((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  }

  function removeIngredientRow(index: number) {
    setIngredients((prev) => prev.filter((_, i) => i !== index));
  }

  function addStepRow() {
    setSteps((prev) => [...prev, { instruction: "", image_url: null }]);
  }

  function updateStepRow(index: number, patch: Partial<DraftStep>) {
    setSteps((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  }

  function removeStepRow(index: number) {
    setSteps((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Recipe Name is required.");
      return;
    }
    if (!category.trim()) {
      setError("Recipe Category is required.");
      return;
    }
    if (ingredients.length === 0) {
      setError("Please add at least one ingredient.");
      return;
    }

    for (let idx = 0; idx < ingredients.length; idx++) {
      const ing = ingredients[idx];
      if (!ing.name.trim()) {
        setError(`Ingredient #${idx + 1} name cannot be empty.`);
        return;
      }
      const qty = Number(ing.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError(`Ingredient "${ing.name.trim()}" needs a quantity greater than 0.`);
        return;
      }
      if (!ing.unit.trim()) {
        setError(`Ingredient "${ing.name.trim()}" needs a measurement unit.`);
        return;
      }
    }

    if (ovenTempC.trim() && (Number(ovenTempC) < 0 || !Number.isFinite(Number(ovenTempC)))) {
      setError("Oven temperature must be a valid non-negative number.");
      return;
    }
    if (
      bakingDurationMin.trim() &&
      (Number(bakingDurationMin) < 0 || !Number.isFinite(Number(bakingDurationMin)))
    ) {
      setError("Baking duration must be a valid non-negative number.");
      return;
    }

    const cleanedSteps = steps
      .map((s) => ({
        instruction: s.instruction.trim(),
        image_url: s.image_url,
      }))
      .filter((s) => s.instruction.length > 0)
      .map((s, idx) => ({
        step_number: idx + 1,
        instruction: s.instruction,
        image_url: s.image_url,
      }));

    const payload: RecipePayload = {
      name: name.trim(),
      category: category.trim(),
      image_url: imageUrl,
      description: description.trim() || null,
      yield_text: yieldText.trim() || null,
      oven_temp_c: ovenTempC.trim() ? Math.round(Number(ovenTempC)) : null,
      baking_duration_min: bakingDurationMin.trim()
        ? Math.round(Number(bakingDurationMin))
        : null,
      oven_mode: ovenMode.trim() || null,
      selling_price: initialData?.selling_price ?? null,
      notes: notes.trim() || null,
      ingredients: ingredients.map((ing) => ({
        name: ing.name.trim(),
        quantity: Number(ing.quantity),
        unit: ing.unit.trim(),
      })),
      steps: cleanedSteps,
    };

    setBusy(true);
    try {
      if (isEditing && initialData) {
        await updateRecipe(initialData.id, payload);
      } else {
        await addRecipe(payload);
      }
      onSuccess();
    } catch (err: any) {
      setError(err?.message || "Could not save recipe.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onClose}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-lav-600 hover:text-lav-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to My Recipes
          </button>
          <h2
            className="text-2xl font-bold text-lav-900"
            style={{ fontFamily: "var(--serif)" }}
          >
            {isEditing ? "Edit Recipe" : "Add New Recipe"}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-lav-200 bg-white px-4 py-2 text-sm font-semibold text-lav-700 hover:bg-lav-50"
        >
          Cancel
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Basic Information */}
        <section className="rounded-3xl border border-lav-200 bg-white p-6 shadow-sm">
          <h3 className="mb-4 text-base font-bold text-lav-900">
            Basic Information
          </h3>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Recipe Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Classic Belgian Chocolate Truffle Cake"
                className="w-full rounded-xl border border-lav-200 bg-lav-50/30 px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Recipe Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-lav-200 bg-lav-50/30 px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
              >
                {RECIPE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Recipe Yield
              </label>
              <input
                type="text"
                value={yieldText}
                onChange={(e) => setYieldText(e.target.value)}
                placeholder="e.g., 1 kg cake, 12 cupcakes, 500g brownies"
                className="w-full rounded-xl border border-lav-200 bg-lav-50/30 px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Recipe Image Upload
              </label>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-lav-300 bg-lav-50/50 px-4 py-2.5 text-xs font-semibold text-lav-700 transition-colors hover:bg-lav-100">
                  <ImagePlus className="h-4 w-4" />
                  {imageUrl ? "Change Image" : "Upload Image"}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleMainImageChange}
                    className="hidden"
                  />
                </label>
                {imageUrl && (
                  <div className="relative h-12 w-16 overflow-hidden rounded-xl border border-lav-200">
                    <img
                      src={imageUrl}
                      alt="Recipe preview"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setImageUrl(null)}
                      className="absolute right-0.5 top-0.5 rounded-full bg-white/90 p-0.5 text-lav-800 shadow hover:bg-white"
                      title="Remove image"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Short Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief note about texture, flavour profile, or occasion..."
                className="w-full rounded-xl border border-lav-200 bg-lav-50/30 px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
              />
            </div>
          </div>
        </section>

        {/* 2. Ingredients Section (Manual Entry) */}
        <section className="rounded-3xl border border-lav-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-lav-900">Ingredients *</h3>
              <p className="text-xs text-lav-600">
                Type any ingredient name manually. Matching Pantry items automatically show estimated cost.
              </p>
            </div>
            <button
              type="button"
              onClick={addIngredientRow}
              className="inline-flex items-center gap-1.5 rounded-full bg-lav-100 px-4 py-2 text-xs font-semibold text-lav-800 transition-colors hover:bg-lav-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Ingredient
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-lav-100">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-lav-100 bg-lav-50/70 text-xs font-semibold uppercase tracking-wide text-lav-700">
                <tr>
                  <th className="px-4 py-3">Ingredient Name</th>
                  <th className="w-32 px-4 py-3">Quantity</th>
                  <th className="w-36 px-4 py-3">Unit</th>
                  <th className="w-24 px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-lav-100">
                {ingredients.map((row, idx) => {
                  const est = estimateIngredientCost(
                    row.name,
                    row.quantity,
                    row.unit,
                    pantryPriceMap
                  );
                  return (
                    <tr key={idx} className="bg-white">
                      <td className="px-4 py-3 align-top">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) =>
                            updateIngredientRow(idx, { name: e.target.value })
                          }
                          placeholder="e.g., Maida, Sugar, Butter"
                          className="w-full rounded-lg border border-lav-200 bg-lav-50/20 px-3 py-2 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
                          required
                        />
                        {est.matched && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <Sparkles className="h-3 w-3" />
                            <span>
                              Pantry match
                              {est.cost != null ? ` · Est. ${rupees(est.cost)}` : ""}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={row.quantity}
                          onChange={(e) =>
                            updateIngredientRow(idx, { quantity: e.target.value })
                          }
                          placeholder="500"
                          className="w-full rounded-lg border border-lav-200 bg-lav-50/20 px-3 py-2 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
                          required
                        />
                      </td>
                      <td className="px-4 py-3 align-top">
                        <select
                          value={row.unit}
                          onChange={(e) =>
                            updateIngredientRow(idx, { unit: e.target.value })
                          }
                          className="w-full rounded-lg border border-lav-200 bg-lav-50/20 px-3 py-2 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
                        >
                          {MEASUREMENT_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                          {!MEASUREMENT_UNITS.includes(row.unit) && row.unit && (
                            <option value={row.unit}>{row.unit}</option>
                          )}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        <button
                          type="button"
                          onClick={() => removeIngredientRow(idx)}
                          disabled={ingredients.length === 1}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-red-500 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                          title="Delete ingredient"
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalEstimatedCost != null && (
            <div className="mt-3 flex items-center justify-end gap-2 text-xs font-semibold text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              Estimated cost (matched Pantry items): {rupees(totalEstimatedCost)}
            </div>
          )}
        </section>

        {/* 3. Preparation Instructions */}
        <section className="rounded-3xl border border-lav-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-lav-900">
                Preparation Instructions
              </h3>
              <p className="text-xs text-lav-600">
                Add step-by-step instructions and optional reference photos.
              </p>
            </div>
            <button
              type="button"
              onClick={addStepRow}
              className="inline-flex items-center gap-1.5 rounded-full bg-lav-100 px-4 py-2 text-xs font-semibold text-lav-800 transition-colors hover:bg-lav-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Step
            </button>
          </div>

          <div className="space-y-4">
            {steps.map((step, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-lav-100 bg-lav-50/30 p-4"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center rounded-full bg-lav-100 px-3 py-1 text-xs font-bold text-lav-800">
                    Step {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeStepRow(idx)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-red-500 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Step
                  </button>
                </div>

                <textarea
                  rows={2}
                  value={step.instruction}
                  onChange={(e) =>
                    updateStepRow(idx, { instruction: e.target.value })
                  }
                  placeholder={`Describe step ${idx + 1} (e.g., Sift maida and cocoa powder together)...`}
                  className="w-full rounded-xl border border-lav-200 bg-white px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:ring-2 focus:ring-lav-400/20"
                />

                <div className="mt-2.5 flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-lav-200 bg-white px-3 py-1.5 text-xs font-semibold text-lav-700 hover:bg-lav-50">
                    <ImagePlus className="h-3.5 w-3.5" />
                    {step.image_url ? "Change Step Photo" : "Optional Step Photo"}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleStepImageChange(idx, e)}
                      className="hidden"
                    />
                  </label>
                  {step.image_url && (
                    <div className="relative h-11 w-14 overflow-hidden rounded-lg border border-lav-200">
                      <img
                        src={step.image_url}
                        alt={`Step ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => updateStepRow(idx, { image_url: null })}
                        className="absolute right-0.5 top-0.5 rounded-full bg-white/90 p-0.5 text-lav-800 shadow"
                        title="Remove step image"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Baking Details */}
        <section className="rounded-3xl border border-lav-200 bg-white p-6 shadow-sm">
          <h3 className="mb-4 text-base font-bold text-lav-900">
            Baking Details
          </h3>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Oven Temperature (°C)
              </label>
              <input
                type="number"
                min="0"
                value={ovenTempC}
                onChange={(e) => setOvenTempC(e.target.value)}
                placeholder="e.g., 180"
                className="w-full rounded-xl border border-lav-200 bg-lav-50/30 px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Baking Duration (min)
              </label>
              <input
                type="number"
                min="0"
                value={bakingDurationMin}
                onChange={(e) => setBakingDurationMin(e.target.value)}
                placeholder="e.g., 35"
                className="w-full rounded-xl border border-lav-200 bg-lav-50/30 px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Oven Mode
              </label>
              <select
                value={ovenMode}
                onChange={(e) => setOvenMode(e.target.value)}
                className="w-full rounded-xl border border-lav-200 bg-lav-50/30 px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
              >
                <option value="">Select mode (optional)</option>
                {OVEN_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-lav-700">
                Additional Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Resting time, pan size, frosting tips, storage instructions..."
                className="w-full rounded-xl border border-lav-200 bg-lav-50/30 px-3.5 py-2.5 text-sm text-lav-900 outline-none focus:border-lav-400 focus:bg-white focus:ring-2 focus:ring-lav-400/20"
              />
            </div>
          </div>
        </section>

        {/* Submit */}
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-lav-200 bg-white px-6 py-2.5 text-sm font-semibold text-lav-700 hover:bg-lav-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-lav-600 px-7 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-lav-700 disabled:opacity-60"
          >
            {busy ? "Saving…" : isEditing ? "Save Changes" : "Save Recipe"}
          </button>
        </div>
      </form>
    </div>
  );
}

// -----------------------------------------------------------------------------
// RECIPE DETAILS PAGE
// -----------------------------------------------------------------------------

function RecipeView({
  recipe,
  onClose,
  onEdit,
  onDelete,
}: {
  recipe: Recipe;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-full border border-lav-200 bg-white px-4 py-2 text-sm font-semibold text-lav-700 hover:bg-lav-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to My Recipes
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1.5 rounded-full bg-lav-100 px-4 py-2 text-sm font-semibold text-lav-800 hover:bg-lav-200"
          >
            <Edit2 className="h-4 w-4" />
            Edit
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-100"
          >
            <Trash2 className="h-4 w-4" />
            Delete
          </button>
        </div>
      </div>

      {/* Hero Card */}
      <div className="overflow-hidden rounded-3xl border border-lav-200 bg-white shadow-sm">
        {recipe.image_url ? (
          <div className="aspect-[21/9] w-full overflow-hidden bg-lav-50">
            <img
              src={recipe.image_url}
              alt={recipe.name}
              className="h-full w-full object-cover"
            />
          </div>
        ) : (
          <div className="flex h-44 w-full items-center justify-center bg-gradient-to-br from-lav-50 to-lav-100 text-lav-400">
            <ChefHat className="h-14 w-14 stroke-[1.4]" />
          </div>
        )}

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-lav-100 px-3.5 py-1 text-xs font-semibold text-lav-800">
              {recipe.category}
            </span>
            <span className="text-xs text-lav-500">
              Last updated {formatDate(recipe.updated_at || recipe.created_at)}
            </span>
          </div>

          <h2
            className="mt-3 text-3xl font-bold text-lav-900"
            style={{ fontFamily: "var(--serif)" }}
          >
            {recipe.name}
          </h2>

          {recipe.description && (
            <p className="mt-2 text-base text-lav-700">{recipe.description}</p>
          )}

          {/* Quick Specs Strip */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-lav-100 bg-lav-50/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-lav-600">
                <Scale className="h-3.5 w-3.5" />
                Yield
              </div>
              <p className="mt-1 text-sm font-bold text-lav-900">
                {recipe.yield_text || "—"}
              </p>
            </div>

            <div className="rounded-2xl border border-lav-100 bg-lav-50/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-lav-600">
                <Thermometer className="h-3.5 w-3.5" />
                Temperature
              </div>
              <p className="mt-1 text-sm font-bold text-lav-900">
                {recipe.oven_temp_c != null ? `${recipe.oven_temp_c}°C` : "—"}
              </p>
            </div>

            <div className="rounded-2xl border border-lav-100 bg-lav-50/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-lav-600">
                <Clock className="h-3.5 w-3.5" />
                Duration
              </div>
              <p className="mt-1 text-sm font-bold text-lav-900">
                {recipe.baking_duration_min != null
                  ? `${recipe.baking_duration_min} min`
                  : "—"}
              </p>
            </div>

            <div className="rounded-2xl border border-lav-100 bg-lav-50/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-lav-600">
                <Flame className="h-3.5 w-3.5" />
                Oven Mode
              </div>
              <p className="mt-1 text-sm font-bold text-lav-900">
                {recipe.oven_mode || "—"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Ingredients Card */}
      <section className="rounded-3xl border border-lav-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-bold text-lav-900">
            <UtensilsCrossed className="h-5 w-5 text-lav-600" />
            Ingredients ({recipe.ingredients.length})
          </h3>
          {recipe.estimated_cost != null && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              Est. Pantry Cost: {rupees(recipe.estimated_cost)}
            </span>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border border-lav-100">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-lav-100 bg-lav-50/70 text-xs font-semibold uppercase tracking-wide text-lav-700">
              <tr>
                <th className="px-4 py-3">Ingredient</th>
                <th className="px-4 py-3">Quantity</th>
                <th className="px-4 py-3 text-right">Est. Cost (Pantry)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-lav-100">
              {recipe.ingredients.map((ing, idx) => (
                <tr key={ing.id || idx}>
                  <td className="px-4 py-3 font-medium text-lav-900">
                    {ing.name}
                  </td>
                  <td className="px-4 py-3 text-lav-700">
                    {ing.quantity} {ing.unit}
                  </td>
                  <td className="px-4 py-3 text-right text-lav-600">
                    {ing.estimated_cost != null ? rupees(ing.estimated_cost) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Preparation Steps */}
      <section className="rounded-3xl border border-lav-200 bg-white p-6 shadow-sm sm:p-8">
        <h3 className="mb-4 text-lg font-bold text-lav-900">
          Preparation Steps
        </h3>
        {!recipe.steps || recipe.steps.length === 0 ? (
          <p className="text-sm italic text-lav-500">
            No preparation steps added yet.
          </p>
        ) : (
          <ol className="space-y-4">
            {recipe.steps.map((step, idx) => (
              <li
                key={idx}
                className="flex flex-col gap-3 rounded-2xl border border-lav-100 bg-lav-50/30 p-4 sm:flex-row sm:items-start"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lav-600 text-xs font-bold text-white">
                  {step.step_number || idx + 1}
                </span>
                <div className="flex-1 space-y-2.5">
                  <p className="text-sm leading-relaxed text-lav-900">
                    {step.instruction}
                  </p>
                  {step.image_url && (
                    <img
                      src={step.image_url}
                      alt={`Step ${step.step_number || idx + 1}`}
                      className="max-h-52 rounded-xl border border-lav-200 object-cover"
                    />
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Additional Notes */}
      {recipe.notes && (
        <section className="rounded-3xl border border-lav-200 bg-white p-6 shadow-sm sm:p-8">
          <h3 className="mb-2 text-lg font-bold text-lav-900">
            Additional Notes
          </h3>
          <p className="whitespace-pre-line text-sm leading-relaxed text-lav-700">
            {recipe.notes}
          </p>
        </section>
      )}
    </div>
  );
}
