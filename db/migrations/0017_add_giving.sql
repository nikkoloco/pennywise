-- Giving joins the top-level categories and the tiles, with its subgroups.
-- Insert-only: nothing existing is changed except Miscellaneous moving back to the end.
INSERT INTO "categories" ("user_id", "name", "emoji", "color", "sort_order")
SELECT
  u."id",
  'Giving',
  '🎁',
  'swatch-4',
  COALESCE((SELECT MAX(c."sort_order") FROM "categories" c WHERE c."user_id" = u."id" AND c."parent_id" IS NULL), 0) + 1
FROM "users" u
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "categories" ("user_id", "name", "emoji", "color", "sort_order", "parent_id")
SELECT p."user_id", x."name", p."emoji", p."color", x."ord", p."id"
FROM "categories" p
JOIN (VALUES
  ('Gifts', 1),
  ('Tips/donations', 2),
  ('Family support', 3),
  ('Comp', 4)
) AS x("name", "ord") ON TRUE
WHERE p."name" = 'Giving' AND p."parent_id" IS NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "quick_taps" ("user_id", "category_id", "label", "emoji", "amount_minor", "sort_order")
SELECT
  c."user_id",
  c."id",
  c."name",
  c."emoji",
  NULL,
  COALESCE((SELECT MAX(q."sort_order") FROM "quick_taps" q WHERE q."user_id" = c."user_id"), -1) + 1
FROM "categories" c
WHERE c."name" = 'Giving' AND c."parent_id" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "quick_taps" q WHERE q."category_id" = c."id");
--> statement-breakpoint
-- Miscellaneous stays last, among categories and among tiles.
UPDATE "categories" SET "sort_order" = (
  SELECT COALESCE(MAX(c2."sort_order"), 0) + 1
  FROM "categories" c2
  WHERE c2."user_id" = "categories"."user_id" AND c2."parent_id" IS NULL
)
WHERE "name" = 'Miscellaneous' AND "parent_id" IS NULL;
--> statement-breakpoint
UPDATE "quick_taps" SET "sort_order" = (
  SELECT COALESCE(MAX(q2."sort_order"), 0) + 1
  FROM "quick_taps" q2
  WHERE q2."user_id" = "quick_taps"."user_id"
)
WHERE "label" = 'Miscellaneous';
