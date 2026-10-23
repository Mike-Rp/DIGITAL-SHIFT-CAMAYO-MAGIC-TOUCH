-- Cover foreign keys used by POS lookups and parent-row checks.
create index inventory_movements_order_idx on public.inventory_movements (order_id) where order_id is not null;
create index inventory_movements_job_idx on public.inventory_movements (print_job_id) where print_job_id is not null;
create index inventory_movements_actor_idx on public.inventory_movements (recorded_by);
create index material_requirements_material_idx on public.material_requirements (material_id);
create index order_items_service_idx on public.order_items (service_id);
create index order_items_variant_idx on public.order_items (variant_id);
create index orders_customer_idx on public.orders (customer_id) where customer_id is not null;
create index payments_actor_idx on public.payments (recorded_by);
create index payments_verifier_idx on public.payments (verified_by) where verified_by is not null;
create index pos_audit_actor_idx on public.pos_audit_events (actor_id);
create index print_jobs_order_idx on public.print_jobs (order_id);
create index services_category_idx on public.services (category_id);
