import RecipesPanel from "./RecipesPanel";

export default function Recipes() {
  return (
    <div style={{ maxWidth: "72rem", margin: "0 auto" }} className="theme-bridge space-y-6">
      <div>
        <h1 style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: "2.15rem", color: "var(--ink)", margin: 0 }}>
          My Recipes
        </h1>
        <p style={{ marginTop: "0.35rem", color: "var(--muted)", fontWeight: 500 }}>
          Organize your bakery recipes, ingredients, preparation steps, and baking details.
        </p>
      </div>
      <RecipesPanel />
    </div>
  );
}
