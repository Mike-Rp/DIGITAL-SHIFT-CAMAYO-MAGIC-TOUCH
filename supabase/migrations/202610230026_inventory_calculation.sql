-- Exact conversion and stock classifications shared by Inventory and POS.
create function digitalshift_private.inventory_convert_quantity(p_quantity numeric, p_from text, p_to text)
returns numeric language plpgsql immutable set search_path = ''
as $$
declare source_unit text := lower(trim(p_from)); target_unit text := lower(trim(p_to)); result numeric;
begin
  if p_quantity is null or p_quantity < 0 or p_quantity > 100000000 then
    raise exception 'Invalid stock quantity' using errcode = '22023';
  end if;
  if source_unit = target_unit then result := p_quantity;
  elsif source_unit in ('ft', 'feet') and target_unit in ('m', 'meter', 'meters') then result := p_quantity / 3.280839895;
  elsif source_unit in ('m', 'meter', 'meters') and target_unit in ('ft', 'feet') then result := p_quantity * 3.280839895;
  elsif source_unit in ('in', 'inch', 'inches') and target_unit in ('ft', 'feet') then result := p_quantity / 12;
  elsif source_unit in ('in', 'inch', 'inches') and target_unit in ('m', 'meter', 'meters') then result := p_quantity * 0.0254;
  elsif source_unit in ('cm', 'centimeter', 'centimeters') and target_unit in ('ft', 'feet') then result := p_quantity / 30.48;
  elsif source_unit in ('cm', 'centimeter', 'centimeters') and target_unit in ('m', 'meter', 'meters') then result := p_quantity / 100;
  elsif source_unit in ('ml', 'milliliter', 'milliliters') and target_unit in ('l', 'liter', 'liters') then result := p_quantity / 1000;
  elsif source_unit in ('l', 'liter', 'liters') and target_unit in ('ml', 'milliliter', 'milliliters') then result := p_quantity * 1000;
  elsif source_unit in ('g', 'gram', 'grams') and target_unit in ('kg', 'kilogram', 'kilograms') then result := p_quantity / 1000;
  elsif source_unit in ('kg', 'kilogram', 'kilograms') and target_unit in ('g', 'gram', 'grams') then result := p_quantity * 1000;
  elsif source_unit in ('piece', 'pieces', 'pc', 'pcs') and target_unit in ('piece', 'pieces', 'pc', 'pcs') then result := p_quantity;
  elsif source_unit in ('sheet', 'sheets') and target_unit in ('sheet', 'sheets') then result := p_quantity;
  else raise exception 'Unit % cannot be converted to %', p_from, p_to using errcode = '22023';
  end if;
  result := round(result, 4);
  if p_quantity > 0 and result = 0 then
    raise exception 'Quantity is below the material precision' using errcode = '22023';
  end if;
  return result;
end;
$$;

create function digitalshift_private.inventory_stock_status(p_on_hand numeric, p_reserved numeric, p_threshold numeric)
returns text language sql immutable set search_path = ''
as $$ select case when p_on_hand - p_reserved <= 0 then 'out'
  when p_on_hand - p_reserved <= p_threshold then 'low' else 'available' end; $$;

-- Single-lane roll estimate: choose the shorter feasible cut orientation.
-- Multi-up nesting remains a separate, manager-configured production rule.
create function digitalshift_private.inventory_roll_estimate(
  p_width numeric, p_height numeric, p_unit text, p_roll_width_ft numeric,
  p_quantity integer, p_waste_percent numeric, p_stock_unit text
)
returns numeric language plpgsql immutable set search_path = ''
as $$
declare width_ft numeric; height_ft numeric; cut_ft numeric;
begin
  if p_width is null or p_width <= 0 or p_height is null or p_height <= 0
    or p_roll_width_ft is null or p_roll_width_ft <= 0 or p_quantity is null or p_quantity <= 0
    or p_waste_percent is null or p_waste_percent not between 0 and 100
    or lower(trim(p_stock_unit)) not in ('ft', 'feet', 'm', 'meter', 'meters') then
    raise exception 'Invalid roll material or printed dimensions' using errcode = '22023';
  end if;
  width_ft := digitalshift_private.inventory_convert_quantity(p_width, p_unit, 'ft');
  height_ft := digitalshift_private.inventory_convert_quantity(p_height, p_unit, 'ft');
  if width_ft <= p_roll_width_ft and height_ft <= p_roll_width_ft then
    cut_ft := least(width_ft, height_ft);
  elsif width_ft <= p_roll_width_ft then cut_ft := height_ft;
  elsif height_ft <= p_roll_width_ft then cut_ft := width_ft;
  else raise exception 'Artwork is wider than the configured roll in both orientations' using errcode = '22023';
  end if;
  return digitalshift_private.inventory_convert_quantity(
    cut_ft * p_quantity * (1 + p_waste_percent / 100), 'ft', p_stock_unit);
end;
$$;
revoke all on function digitalshift_private.inventory_convert_quantity(numeric,text,text),
  digitalshift_private.inventory_stock_status(numeric,numeric,numeric),
  digitalshift_private.inventory_roll_estimate(numeric,numeric,text,numeric,integer,numeric,text)
  from public, anon, authenticated;
