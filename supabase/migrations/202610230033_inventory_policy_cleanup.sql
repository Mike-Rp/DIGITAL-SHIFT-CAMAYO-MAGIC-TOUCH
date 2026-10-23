-- Inventory reads are RPC-only, so the new table SELECT policies add no access.
-- Retain the earlier POS and Print Jobs policies unchanged.
drop policy inventory_material_read on public.inventory_materials;
drop policy inventory_movement_read on public.inventory_movements;
