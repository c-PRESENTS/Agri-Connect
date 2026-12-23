-- Pre-provision the canonical marketplace seller without credentials.
-- First Replit Auth sign-in links this existing profile by verified email,
-- preserving the seller ID and every product/order relationship.
INSERT INTO users (
  email,
  auth_method,
  first_name,
  last_name,
  name,
  role,
  seller_enabled,
  is_verified,
  profile_complete,
  account_status,
  location,
  latitude,
  longitude,
  email_verified_at
)
VALUES (
  'harsh.gavand.tech@gmail.com',
  'replit',
  'Harsh',
  'Gavand',
  'Harsh Gavand',
  'farmer',
  true,
  true,
  true,
  'active',
  'Mumbai, Maharashtra, India',
  19.076,
  72.8777,
  NULL
)
ON CONFLICT (email) DO UPDATE SET
  role = 'farmer',
  seller_enabled = true,
  is_verified = true,
  profile_complete = true,
  account_status = 'active',
  updated_at = now();