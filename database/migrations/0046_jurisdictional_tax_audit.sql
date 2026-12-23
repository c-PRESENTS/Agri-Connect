ALTER TABLE commerce_orders
  ADD COLUMN IF NOT EXISTS tax_jurisdiction varchar(8),
  ADD COLUMN IF NOT EXISTS tax_rule_version varchar(80),
  ADD COLUMN IF NOT EXISTS tax_basis text,
  ADD COLUMN IF NOT EXISTS tax_rate numeric,
  ADD COLUMN IF NOT EXISTS tax_currency varchar(3),
  ADD COLUMN IF NOT EXISTS tax_status varchar(40);
