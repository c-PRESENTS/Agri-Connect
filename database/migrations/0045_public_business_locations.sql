ALTER TABLE seller_business_profiles
  ADD COLUMN IF NOT EXISTS public_location_type varchar(20) NOT NULL DEFAULT 'business',
  ADD COLUMN IF NOT EXISTS public_location_visibility varchar(20) NOT NULL DEFAULT 'hidden',
  ADD COLUMN IF NOT EXISTS public_location_label varchar(180),
  ADD COLUMN IF NOT EXISTS public_latitude double precision,
  ADD COLUMN IF NOT EXISTS public_longitude double precision;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS preferred_country_code varchar(2),
  ADD COLUMN IF NOT EXISTS preferred_region text,
  ADD COLUMN IF NOT EXISTS preferred_city text,
  ADD COLUMN IF NOT EXISTS preferred_postal_code varchar(30),
  ADD COLUMN IF NOT EXISTS timezone varchar(80);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'seller_business_profiles_public_location_type_check'
  ) THEN
    ALTER TABLE seller_business_profiles
      ADD CONSTRAINT seller_business_profiles_public_location_type_check
      CHECK (public_location_type IN ('business','farm','warehouse'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'seller_business_profiles_public_location_visibility_check'
  ) THEN
    ALTER TABLE seller_business_profiles
      ADD CONSTRAINT seller_business_profiles_public_location_visibility_check
      CHECK (public_location_visibility IN ('hidden','city','region'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'seller_business_profiles_public_coordinates_check'
  ) THEN
    ALTER TABLE seller_business_profiles
      ADD CONSTRAINT seller_business_profiles_public_coordinates_check
      CHECK (
        (public_latitude IS NULL AND public_longitude IS NULL)
        OR (public_latitude BETWEEN -90 AND 90 AND public_longitude BETWEEN -180 AND 180)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS seller_business_profiles_public_location_idx
  ON seller_business_profiles(public_location_visibility, public_latitude, public_longitude);
