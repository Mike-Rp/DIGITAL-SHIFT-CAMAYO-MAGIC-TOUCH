-- A distinct movement preserves the original quick-sale uniqueness guard while
-- recording later production cycles without treating them as first-run consumption.
alter type public.pos_stock_movement add value if not exists 'reprint_consume';
