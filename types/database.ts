export type TranslatedSpec = {
  label: string;
  meaning: string;
};

export type RealWorldFeedback = {
  praised: string[];
  complained: string[];
};

export type AiProfile = {
  one_liner: string;
  best_for: string[];
  avoid_if: string[];
  translated_specs: TranslatedSpec[];
  real_world_feedback: RealWorldFeedback;
};

export type WinnerByProfile = {
  profile: string;
  winner_slug: string;
  reason: string;
};

export type AiVerdict = {
  quick_decision: string;
  winners_by_profile: WinnerByProfile[];
  key_differences: string[];
};

export type MercadoLivreRawAttribute = {
  id?: string;
  name: string;
  value_name: string | null;
};

export type SpecsRaw = {
  source?: string;
  source_id?: string;
  gtin?: string | null;
  product_code?: string | null;
  icecat_id?: string | null;
  merchant_name?: string | null;
  category_id?: string;
  category_name?: string;
  price?: number | null;
  currency_id?: string | null;
  permalink?: string | null;
  attributes?: MercadoLivreRawAttribute[];
  [key: string]: unknown;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  image_url: string | null;
  affiliate_url: string | null;
  in_stock: boolean;
  specs_raw: SpecsRaw;
  ai_profile: AiProfile;
  updated_at: string;
};

export type ProductInsert = Omit<Product, "id" | "updated_at"> & {
  id?: string;
  updated_at?: string;
};

export type Comparison = {
  id: string;
  slug: string;
  product_a_id: string;
  product_b_id: string;
  ai_verdict: AiVerdict;
  created_at: string;
};

export type ComparisonInsert = Omit<Comparison, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

export type ComparisonWithProducts = Comparison & {
  product_a: Product;
  product_b: Product;
};

export type Database = {
  public: {
    Tables: {
      products: {
        Row: Product;
        Insert: ProductInsert;
        Update: Partial<ProductInsert>;
        Relationships: [];
      };
      comparisons: {
        Row: Comparison;
        Insert: ComparisonInsert;
        Update: Partial<ComparisonInsert>;
        Relationships: [
          {
            foreignKeyName: "comparisons_product_a_id_fkey";
            columns: ["product_a_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comparisons_product_b_id_fkey";
            columns: ["product_b_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          }
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
