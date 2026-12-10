CREATE TABLE IF NOT EXISTS provider_removal_suppression (
  "providerId" text PRIMARY KEY REFERENCES providers(id),
  "identityHashes" text[] NOT NULL,
  "requestDatePacific" date NOT NULL
)
-- statement
CREATE TABLE IF NOT EXISTS provider_churn_metrics (
  "requestMonth" date NOT NULL,
  "listingTier" text NOT NULL,
  removals integer NOT NULL,
  "accountAgeDaysTotal" integer NOT NULL,
  "leadsSent" integer NOT NULL,
  "leadsClaimed" integer NOT NULL,
  "leadsCompleted" integer NOT NULL,
  PRIMARY KEY ("requestMonth", "listingTier")
)
-- statement
CREATE OR REPLACE FUNCTION provider_removal_identity(
  slug text, name text, website text, emails text[], phones text[]
) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY(
    SELECT DISTINCT encode(sha256(convert_to(value, 'UTF8')), 'hex')
    FROM (
      SELECT 'slug:' || lower(trim(slug)) AS value WHERE nullif(trim(slug), '') IS NOT NULL
      UNION ALL SELECT 'name:' || regexp_replace(regexp_replace(lower(trim(name)), '[^a-z0-9]', '', 'g'), '(llc|inc|ltd)$', '')
        WHERE nullif(trim(name), '') IS NOT NULL
      UNION ALL SELECT 'domain:' || regexp_replace(regexp_replace(lower(trim(website)), '^(https?://)?(www\.)?', ''), '[/:?#].*$', '')
        WHERE nullif(trim(website), '') IS NOT NULL
      UNION ALL SELECT 'email:' || lower(trim(email)) FROM unnest(emails) AS email WHERE nullif(trim(email), '') IS NOT NULL
      UNION ALL SELECT 'phone:' || right(digits, 10) FROM (
        SELECT regexp_replace(phone, '[^0-9]', '', 'g') AS digits FROM unnest(phones) AS phone
      ) phones_clean WHERE length(digits) >= 10
    ) identity_values
  );
$$
-- statement
CREATE OR REPLACE FUNCTION enforce_provider_removal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE keys text[];
BEGIN
  IF NEW."removedAt" IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM provider_removal_suppression s WHERE s."providerId" = NEW.id) THEN
      IF TG_OP = 'UPDATE' THEN
        IF NEW."removedAt" IS DISTINCT FROM OLD."removedAt" OR NEW."removedReason" IS DISTINCT FROM OLD."removedReason"
           OR NEW.slug IS DISTINCT FROM OLD.slug OR NEW.name IS DISTINCT FROM OLD.name
           OR NEW.email IS NOT NULL OR NEW."claimEmail" IS NOT NULL OR NEW."notificationEmail" IS NOT NULL
           OR NEW.phone IS NOT NULL OR NEW."phonePublic" IS NOT NULL OR NEW.website IS NOT NULL THEN
          RAISE EXCEPTION 'Permanently removed provider identity cannot be modified' USING ERRCODE = '23514';
        END IF;
      END IF;
      NEW."doNotRelist" := true;
    END IF;
    NEW."eligibleForLeads" := false;
    NEW."notifyEnabled" := false;
    NEW."priorityRouting" := false;
    NEW."claimToken" := NULL;
    NEW."claimTokenExpiresAt" := NULL;
    NEW."onboardingToken" := NULL;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.slug IS NOT DISTINCT FROM OLD.slug AND NEW.name IS NOT DISTINCT FROM OLD.name
       AND NEW.website IS NOT DISTINCT FROM OLD.website AND NEW.email IS NOT DISTINCT FROM OLD.email
       AND NEW."claimEmail" IS NOT DISTINCT FROM OLD."claimEmail"
       AND NEW."notificationEmail" IS NOT DISTINCT FROM OLD."notificationEmail"
       AND NEW.phone IS NOT DISTINCT FROM OLD.phone AND NEW."phonePublic" IS NOT DISTINCT FROM OLD."phonePublic"
       AND OLD."removedAt" IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;
  keys := provider_removal_identity(NEW.slug, NEW.name, NEW.website,
    ARRAY[NEW.email, NEW."claimEmail", NEW."notificationEmail"], ARRAY[NEW.phone, NEW."phonePublic"]);
  IF EXISTS (SELECT 1 FROM provider_removal_suppression s WHERE s."providerId" = NEW.id OR s."identityHashes" && keys)
    OR EXISTS (
      SELECT 1 FROM providers p WHERE p."doNotRelist" AND p.id <> NEW.id
      AND provider_removal_identity(p.slug, p.name, p.website,
        ARRAY[p.email, p."claimEmail", p."notificationEmail"], ARRAY[p.phone, p."phonePublic"]) && keys
    ) THEN
    RAISE EXCEPTION 'Provider identity is suppressed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$
-- statement
CREATE OR REPLACE TRIGGER enforce_provider_removal
BEFORE INSERT OR UPDATE ON providers FOR EACH ROW EXECUTE FUNCTION enforce_provider_removal()
-- statement
CREATE OR REPLACE FUNCTION enforce_removed_provider_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target text;
BEGIN
  IF TG_TABLE_NAME = 'institutional_orders' THEN
    target := NEW."assignedProviderId";
    IF TG_OP = 'UPDATE' THEN
      IF target IS NOT DISTINCT FROM OLD."assignedProviderId" THEN RETURN NEW; END IF;
    END IF;
  ELSE
    target := NEW."routedToId";
    IF TG_OP = 'UPDATE' THEN
      IF target IS NOT DISTINCT FROM OLD."routedToId"
         AND (NEW.status::text NOT IN ('CLAIMED', 'SCHEDULED', 'ROUTING')
           OR NEW.status IS NOT DISTINCT FROM OLD.status) THEN RETURN NEW; END IF;
    END IF;
  END IF;
  IF target IS NOT NULL THEN
    PERFORM 1 FROM providers WHERE id = target AND "removedAt" IS NULL FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Provider is unavailable for assignment' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$
-- statement
CREATE OR REPLACE TRIGGER enforce_removed_provider_assignment
BEFORE INSERT OR UPDATE OF "assignedProviderId" ON institutional_orders
FOR EACH ROW EXECUTE FUNCTION enforce_removed_provider_assignment()
-- statement
CREATE OR REPLACE TRIGGER enforce_removed_provider_assignment
BEFORE INSERT OR UPDATE OF "routedToId", status ON leads
FOR EACH ROW EXECUTE FUNCTION enforce_removed_provider_assignment()
