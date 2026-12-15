-- Indra MART: correct fruit and vegetable default weights.
-- Run this in Supabase SQL Editor after taking your normal backup.
-- Only product weight/unit fields are changed. Prices, stock, images, orders,
-- customer profiles, payment settings, delivery charges and policies are untouched.

-- Coconut is the ONLY fruit/vegetable sold per piece (PC).
UPDATE public.products
SET pack_size = '1 PC',
    unit = 'PC',
    selling_type = 'piece',
    base_unit_grams = 1,
    updated_at = NOW()
WHERE LOWER(TRIM(COALESCE(name_en, ''))) = 'coconut'
  AND (LOWER(TRIM(COALESCE(category, ''))) LIKE '%fruit%'
       OR LOWER(TRIM(COALESCE(category, ''))) LIKE '%vegetable%');

-- All remaining fruits and vegetables are weight-based.
-- Potato/onion/tomato family: 1 KG default.
-- Lemon/ginger/garlic family: 250 GM default.
-- Every other fruit/vegetable: 500 GM default.
UPDATE public.products
SET pack_size = CASE
      WHEN LOWER(COALESCE(name_en, '') || ' ' || COALESCE(name_hi, '')) ~ '(potato|aloo|आलू|બટાકા|onion|pyaz|प्याज|ડુંગળી|tomato|tamatar|टमाटर|ટામેટા)'
        THEN '1 KG'
      WHEN LOWER(COALESCE(name_en, '') || ' ' || COALESCE(name_hi, '')) ~ '(ginger|adrak|अदरक|આદુ|lemon|nimbu|nimboo|limbu|नींबू|લીંબુ|garlic|lahsun|लहसुन|લસણ)'
        THEN '250 GM'
      ELSE '500 GM'
    END,
    unit = CASE
      WHEN LOWER(COALESCE(name_en, '') || ' ' || COALESCE(name_hi, '')) ~ '(potato|aloo|आलू|બટાકા|onion|pyaz|प्याज|ડુંગળી|tomato|tamatar|टमाटर|ટામેટા)'
        THEN 'KG'
      ELSE 'GM'
    END,
    selling_type = 'weight',
    base_unit_grams = CASE
      WHEN LOWER(COALESCE(name_en, '') || ' ' || COALESCE(name_hi, '')) ~ '(potato|aloo|आलू|બટાકા|onion|pyaz|प्याज|ડુંગળી|tomato|tamatar|टमाटर|ટામેટા)'
        THEN 1000
      WHEN LOWER(COALESCE(name_en, '') || ' ' || COALESCE(name_hi, '')) ~ '(ginger|adrak|अदरक|આદુ|lemon|nimbu|nimboo|limbu|नींबू|લીંબુ|garlic|lahsun|लहसुन|લસણ)'
        THEN 250
      ELSE 500
    END,
    updated_at = NOW()
WHERE (LOWER(TRIM(COALESCE(category, ''))) LIKE '%fruit%'
       OR LOWER(TRIM(COALESCE(category, ''))) LIKE '%vegetable%')
  AND LOWER(TRIM(COALESCE(name_en, ''))) <> 'coconut';

-- Verification: only Coconut should have selling_type = 'piece' among produce.
SELECT name_en, category, pack_size, unit, selling_type, base_unit_grams
FROM public.products
WHERE LOWER(TRIM(COALESCE(category, ''))) LIKE '%fruit%'
   OR LOWER(TRIM(COALESCE(category, ''))) LIKE '%vegetable%'
ORDER BY category, name_en;
