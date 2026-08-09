-- Remove the "Hero Carousel — Display Treks" feature (trek slides are no longer
-- shown in the hero — the hero is now a constant company/compass slide).
ALTER TABLE "home_page_settings" DROP COLUMN IF EXISTS "featuredTrekIds";

-- Remove the hero section description (title + highlight are kept).
ALTER TABLE "home_page_settings" DROP COLUMN IF EXISTS "heroDescription";

-- Remove the contact section description.
ALTER TABLE "home_page_settings" DROP COLUMN IF EXISTS "contactDescription";

-- Add dynamic hero CTA buttons (name + link) rendered under the hero headline.
ALTER TABLE "home_page_settings" ADD COLUMN "heroPrimaryCtaLabel" TEXT DEFAULT 'Start exploring';
ALTER TABLE "home_page_settings" ADD COLUMN "heroPrimaryCtaHref" TEXT DEFAULT '/search';
ALTER TABLE "home_page_settings" ADD COLUMN "heroSecondaryCtaLabel" TEXT DEFAULT 'View field notes';
ALTER TABLE "home_page_settings" ADD COLUMN "heroSecondaryCtaHref" TEXT DEFAULT '/blog';
