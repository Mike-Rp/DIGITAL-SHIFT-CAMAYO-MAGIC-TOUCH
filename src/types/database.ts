export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      customers: {
        Row: {
          created_at: string
          email: string | null
          id: string
          name: string
          phone: string | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          name: string
          phone?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          phone?: string | null
        }
        Relationships: []
      }
      employee_permissions: {
        Row: {
          allowed: boolean
          permission: Database["public"]["Enums"]["permission_key"]
          updated_at: string
          user_id: string
        }
        Insert: {
          allowed: boolean
          permission: Database["public"]["Enums"]["permission_key"]
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed?: boolean
          permission?: Database["public"]["Enums"]["permission_key"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_permissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_materials: {
        Row: {
          active: boolean
          category_id: string | null
          code: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          notes: string | null
          on_hand: number
          reorder_threshold: number
          reserved: number
          specification: string | null
          supplier_id: string | null
          unit: string
          unit_cost: number | null
          updated_at: string
          width_ft: number | null
        }
        Insert: {
          active?: boolean
          category_id?: string | null
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          notes?: string | null
          on_hand?: number
          reorder_threshold?: number
          reserved?: number
          specification?: string | null
          supplier_id?: string | null
          unit: string
          unit_cost?: number | null
          updated_at?: string
          width_ft?: number | null
        }
        Update: {
          active?: boolean
          category_id?: string | null
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          notes?: string | null
          on_hand?: number
          reorder_threshold?: number
          reserved?: number
          specification?: string | null
          supplier_id?: string | null
          unit?: string
          unit_cost?: number | null
          updated_at?: string
          width_ft?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_materials_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "material_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_materials_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "inventory_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          created_at: string
          id: string
          input_quantity: number | null
          input_unit: string | null
          material_id: string
          movement: Database["public"]["Enums"]["pos_stock_movement"]
          order_id: string | null
          order_item_id: string | null
          print_job_id: string | null
          production_cycle: number | null
          quantity: number
          reason: string | null
          receipt_id: string | null
          recorded_by: string
          reference: string | null
          request_hash: string | null
          request_id: string | null
          supplier_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          input_quantity?: number | null
          input_unit?: string | null
          material_id: string
          movement: Database["public"]["Enums"]["pos_stock_movement"]
          order_id?: string | null
          order_item_id?: string | null
          print_job_id?: string | null
          production_cycle?: number | null
          quantity: number
          reason?: string | null
          receipt_id?: string | null
          recorded_by: string
          reference?: string | null
          request_hash?: string | null
          request_id?: string | null
          supplier_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          input_quantity?: number | null
          input_unit?: string | null
          material_id?: string
          movement?: Database["public"]["Enums"]["pos_stock_movement"]
          order_id?: string | null
          order_item_id?: string | null
          print_job_id?: string | null
          production_cycle?: number | null
          quantity?: number
          reason?: string | null
          receipt_id?: string | null
          recorded_by?: string
          reference?: string | null
          request_hash?: string | null
          request_id?: string | null
          supplier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_print_job_id_fkey"
            columns: ["print_job_id"]
            isOneToOne: false
            referencedRelation: "print_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: true
            referencedRelation: "stock_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "inventory_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_suppliers: {
        Row: {
          active: boolean
          contact: string | null
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          contact?: string | null
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          contact?: string | null
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      material_categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      material_requirements: {
        Row: {
          formula_kind: string
          id: string
          material_id: string
          per_item: number
          per_sq_ft: number
          variant_id: string
          waste_percent: number
        }
        Insert: {
          formula_kind?: string
          id?: string
          material_id: string
          per_item?: number
          per_sq_ft?: number
          variant_id: string
          waste_percent?: number
        }
        Update: {
          formula_kind?: string
          id?: string
          material_id?: string
          per_item?: number
          per_sq_ft?: number
          variant_id?: string
          waste_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "material_requirements_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_requirements_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "service_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          area_sq_ft: number | null
          artwork_path: string | null
          created_at: string
          dimension_unit: string | null
          finishing_name: string | null
          finishing_rate: number
          height: number | null
          id: string
          line_total: number
          order_id: string
          quantity: number
          rate: number
          rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          requested_for: string | null
          service_id: string
          service_kind: Database["public"]["Enums"]["pos_service_kind"]
          service_name: string
          specifications: Json
          variant_id: string
          variant_name: string
          width: number | null
        }
        Insert: {
          area_sq_ft?: number | null
          artwork_path?: string | null
          created_at?: string
          dimension_unit?: string | null
          finishing_name?: string | null
          finishing_rate?: number
          height?: number | null
          id?: string
          line_total: number
          order_id: string
          quantity: number
          rate: number
          rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          requested_for?: string | null
          service_id: string
          service_kind: Database["public"]["Enums"]["pos_service_kind"]
          service_name: string
          specifications?: Json
          variant_id: string
          variant_name: string
          width?: number | null
        }
        Update: {
          area_sq_ft?: number | null
          artwork_path?: string | null
          created_at?: string
          dimension_unit?: string | null
          finishing_name?: string | null
          finishing_rate?: number
          height?: number | null
          id?: string
          line_total?: number
          order_id?: string
          quantity?: number
          rate?: number
          rate_unit?: Database["public"]["Enums"]["pos_rate_unit"]
          requested_for?: string | null
          service_id?: string
          service_kind?: Database["public"]["Enums"]["pos_service_kind"]
          service_name?: string
          specifications?: Json
          variant_id?: string
          variant_name?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "service_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          confirmed_paid: number
          created_at: string
          created_by: string
          customer_email: string | null
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          discount: number
          id: string
          instructions: string | null
          payment_status: Database["public"]["Enums"]["pos_payment_status"]
          reference: string
          request_fingerprint: string
          request_id: string
          source: Database["public"]["Enums"]["pos_source"]
          source_draft_id: string | null
          status: Database["public"]["Enums"]["pos_order_status"]
          subtotal: number
          superseded_by: string | null
          total: number
          updated_at: string
        }
        Insert: {
          confirmed_paid?: number
          created_at?: string
          created_by: string
          customer_email?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount?: number
          id?: string
          instructions?: string | null
          payment_status?: Database["public"]["Enums"]["pos_payment_status"]
          reference: string
          request_fingerprint: string
          request_id: string
          source?: Database["public"]["Enums"]["pos_source"]
          source_draft_id?: string | null
          status: Database["public"]["Enums"]["pos_order_status"]
          subtotal: number
          superseded_by?: string | null
          total: number
          updated_at?: string
        }
        Update: {
          confirmed_paid?: number
          created_at?: string
          created_by?: string
          customer_email?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount?: number
          id?: string
          instructions?: string | null
          payment_status?: Database["public"]["Enums"]["pos_payment_status"]
          reference?: string
          request_fingerprint?: string
          request_id?: string
          source?: Database["public"]["Enums"]["pos_source"]
          source_draft_id?: string | null
          status?: Database["public"]["Enums"]["pos_order_status"]
          subtotal?: number
          superseded_by?: string | null
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_source_draft_id_fkey"
            columns: ["source_draft_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          change_amount: number | null
          created_at: string
          id: string
          method: Database["public"]["Enums"]["pos_payment_method"]
          order_id: string
          payment_date: string | null
          proof_path: string | null
          received: number | null
          recorded_by: string
          status: Database["public"]["Enums"]["pos_verification_status"]
          transfer_reference: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          amount: number
          change_amount?: number | null
          created_at?: string
          id?: string
          method: Database["public"]["Enums"]["pos_payment_method"]
          order_id: string
          payment_date?: string | null
          proof_path?: string | null
          received?: number | null
          recorded_by: string
          status: Database["public"]["Enums"]["pos_verification_status"]
          transfer_reference?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount?: number
          change_amount?: number | null
          created_at?: string
          id?: string
          method?: Database["public"]["Enums"]["pos_payment_method"]
          order_id?: string
          payment_date?: string | null
          proof_path?: string | null
          received?: number | null
          recorded_by?: string
          status?: Database["public"]["Enums"]["pos_verification_status"]
          transfer_reference?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_audit_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          details: Json
          entity_id: string
          entity_type: string
          id: number
        }
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          details?: Json
          entity_id: string
          entity_type: string
          id?: never
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          details?: Json
          entity_id?: string
          entity_type?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "pos_audit_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      print_job_artworks: {
        Row: {
          approval_status: string
          file_name: string
          file_size: number
          id: string
          mime_type: string
          print_job_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          storage_path: string
          uploaded_at: string
          uploaded_by: string
        }
        Insert: {
          approval_status?: string
          file_name: string
          file_size: number
          id?: string
          mime_type: string
          print_job_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          storage_path: string
          uploaded_at?: string
          uploaded_by: string
        }
        Update: {
          approval_status?: string
          file_name?: string
          file_size?: number
          id?: string
          mime_type?: string
          print_job_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_job_artworks_print_job_id_fkey"
            columns: ["print_job_id"]
            isOneToOne: false
            referencedRelation: "print_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_job_artworks_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_job_artworks_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      print_job_quality_checks: {
        Row: {
          checked_at: string
          checked_by: string
          id: string
          print_job_id: string
          production_cycle: number
          reason: string | null
          result: string
        }
        Insert: {
          checked_at?: string
          checked_by: string
          id?: string
          print_job_id: string
          production_cycle: number
          reason?: string | null
          result: string
        }
        Update: {
          checked_at?: string
          checked_by?: string
          id?: string
          print_job_id?: string
          production_cycle?: number
          reason?: string | null
          result?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_job_quality_checks_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_job_quality_checks_print_job_id_fkey"
            columns: ["print_job_id"]
            isOneToOne: false
            referencedRelation: "print_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      print_job_reprints: {
        Row: {
          created_at: string
          id: string
          print_job_id: string
          production_cycle: number
          reason: string
          requested_by: string
        }
        Insert: {
          created_at?: string
          id?: string
          print_job_id: string
          production_cycle: number
          reason: string
          requested_by: string
        }
        Update: {
          created_at?: string
          id?: string
          print_job_id?: string
          production_cycle?: number
          reason?: string
          requested_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_job_reprints_print_job_id_fkey"
            columns: ["print_job_id"]
            isOneToOne: false
            referencedRelation: "print_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_job_reprints_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      print_jobs: {
        Row: {
          artwork_required: boolean
          assigned_at: string | null
          assigned_to: string | null
          created_at: string
          equipment_id: string | null
          hold_from_status: Database["public"]["Enums"]["pos_job_status"] | null
          id: string
          notes: string | null
          order_id: string
          order_item_id: string
          priority: string
          production_cycle: number
          quality_passed_at: string | null
          quality_required: boolean
          recipient_name: string | null
          reference: string
          release_notes: string | null
          released_at: string | null
          released_by: string | null
          requested_for: string | null
          status: Database["public"]["Enums"]["pos_job_status"]
          updated_at: string
        }
        Insert: {
          artwork_required?: boolean
          assigned_at?: string | null
          assigned_to?: string | null
          created_at?: string
          equipment_id?: string | null
          hold_from_status?:
            | Database["public"]["Enums"]["pos_job_status"]
            | null
          id?: string
          notes?: string | null
          order_id: string
          order_item_id: string
          priority?: string
          production_cycle?: number
          quality_passed_at?: string | null
          quality_required?: boolean
          recipient_name?: string | null
          reference?: string
          release_notes?: string | null
          released_at?: string | null
          released_by?: string | null
          requested_for?: string | null
          status?: Database["public"]["Enums"]["pos_job_status"]
          updated_at?: string
        }
        Update: {
          artwork_required?: boolean
          assigned_at?: string | null
          assigned_to?: string | null
          created_at?: string
          equipment_id?: string | null
          hold_from_status?:
            | Database["public"]["Enums"]["pos_job_status"]
            | null
          id?: string
          notes?: string | null
          order_id?: string
          order_item_id?: string
          priority?: string
          production_cycle?: number
          quality_passed_at?: string | null
          quality_required?: boolean
          recipient_name?: string | null
          reference?: string
          release_notes?: string | null
          released_at?: string | null
          released_by?: string | null
          requested_for?: string | null
          status?: Database["public"]["Enums"]["pos_job_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_jobs_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_jobs_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "production_equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_jobs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_jobs_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: true
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_jobs_released_by_fkey"
            columns: ["released_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      production_equipment: {
        Row: {
          created_at: string
          id: string
          name: string
          notes: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          account_status: Database["public"]["Enums"]["account_status"]
          created_at: string
          display_name: string
          id: string
          updated_at: string
        }
        Insert: {
          account_status?: Database["public"]["Enums"]["account_status"]
          created_at?: string
          display_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          account_status?: Database["public"]["Enums"]["account_status"]
          created_at?: string
          display_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      service_categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          sort_order: number
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      service_finishings: {
        Row: {
          active: boolean
          id: string
          name: string
          rate: number
          rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          service_id: string
        }
        Insert: {
          active?: boolean
          id?: string
          name: string
          rate: number
          rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          service_id: string
        }
        Update: {
          active?: boolean
          id?: string
          name?: string
          rate?: number
          rate_unit?: Database["public"]["Enums"]["pos_rate_unit"]
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_finishings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      service_variants: {
        Row: {
          active: boolean
          id: string
          max_area_sq_ft: number | null
          min_area_sq_ft: number | null
          name: string
          rate: number
          rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          service_id: string
        }
        Insert: {
          active?: boolean
          id?: string
          max_area_sq_ft?: number | null
          min_area_sq_ft?: number | null
          name: string
          rate: number
          rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          service_id: string
        }
        Update: {
          active?: boolean
          id?: string
          max_area_sq_ft?: number | null
          min_area_sq_ft?: number | null
          name?: string
          rate?: number
          rate_unit?: Database["public"]["Enums"]["pos_rate_unit"]
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_variants_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          active: boolean
          category_id: string
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["pos_service_kind"]
          max_quantity: number
          min_quantity: number
          name: string
          requires_artwork: boolean
          requires_inventory: boolean
          requires_print_job: boolean
          requires_quality_check: boolean
          updated_at: string
        }
        Insert: {
          active?: boolean
          category_id: string
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["pos_service_kind"]
          max_quantity?: number
          min_quantity?: number
          name: string
          requires_artwork?: boolean
          requires_inventory?: boolean
          requires_print_job?: boolean
          requires_quality_check?: boolean
          updated_at?: string
        }
        Update: {
          active?: boolean
          category_id?: string
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["pos_service_kind"]
          max_quantity?: number
          min_quantity?: number
          name?: string
          requires_artwork?: boolean
          requires_inventory?: boolean
          requires_print_job?: boolean
          requires_quality_check?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_adjustment_requests: {
        Row: {
          counted_on_hand: number
          created_at: string
          expected_on_hand: number
          id: string
          material_id: string
          movement_id: string | null
          reason: string
          request_id: string
          requested_by: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        Insert: {
          counted_on_hand: number
          created_at?: string
          expected_on_hand: number
          id?: string
          material_id: string
          movement_id?: string | null
          reason: string
          request_id: string
          requested_by: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          counted_on_hand?: number
          created_at?: string
          expected_on_hand?: number
          id?: string
          material_id?: string
          movement_id?: string | null
          reason?: string
          request_id?: string
          requested_by?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustment_requests_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustment_requests_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "inventory_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustment_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustment_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_receipts: {
        Row: {
          accepted: number
          base_unit_cost: number | null
          created_at: string
          id: string
          input_accepted: number
          input_rejected: number
          input_unit: string
          material_id: string
          notes: string | null
          receiving_date: string
          recorded_by: string
          reference: string | null
          rejected: number
          request_hash: string
          request_id: string
          supplier_id: string | null
          unit_cost: number | null
        }
        Insert: {
          accepted: number
          base_unit_cost?: number | null
          created_at?: string
          id?: string
          input_accepted: number
          input_rejected: number
          input_unit: string
          material_id: string
          notes?: string | null
          receiving_date: string
          recorded_by: string
          reference?: string | null
          rejected: number
          request_hash: string
          request_id: string
          supplier_id?: string | null
          unit_cost?: number | null
        }
        Update: {
          accepted?: number
          base_unit_cost?: number | null
          created_at?: string
          id?: string
          input_accepted?: number
          input_rejected?: number
          input_unit?: string
          material_id?: string
          notes?: string | null
          receiving_date?: string
          recorded_by?: string
          reference?: string | null
          rejected?: number
          request_hash?: string
          request_id?: string
          supplier_id?: string | null
          unit_cost?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_receipts_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_receipts_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_receipts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "inventory_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_pos_catalog_option: {
        Args: {
          p_name: string
          p_option_type: string
          p_rate: number
          p_rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          p_service_id: string
        }
        Returns: string
      }
      add_pos_payment: {
        Args: { p_order_id: string; p_payment: Json }
        Returns: Json
      }
      advance_pos_print_job: {
        Args: {
          p_job_id: string
          p_status: Database["public"]["Enums"]["pos_job_status"]
        }
        Returns: undefined
      }
      configure_pos_material: {
        Args: {
          p_name: string
          p_opening_stock: number
          p_per_item: number
          p_per_sq_ft: number
          p_unit: string
          p_variant_id: string
          p_waste_percent: number
        }
        Returns: string
      }
      configure_print_equipment: {
        Args: {
          p_id: string
          p_name: string
          p_notes: string
          p_status: string
        }
        Returns: string
      }
      create_pos_service: {
        Args: {
          p_category: string
          p_kind: Database["public"]["Enums"]["pos_service_kind"]
          p_name: string
          p_rate: number
          p_rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          p_requires_inventory: boolean
          p_requires_print_job: boolean
          p_variant: string
        }
        Returns: string
      }
      create_pos_service_with_rules: {
        Args: {
          p_category: string
          p_kind: Database["public"]["Enums"]["pos_service_kind"]
          p_name: string
          p_rate: number
          p_rate_unit: Database["public"]["Enums"]["pos_rate_unit"]
          p_requires_artwork: boolean
          p_requires_inventory: boolean
          p_requires_print_job: boolean
          p_requires_quality_check: boolean
          p_variant: string
        }
        Returns: string
      }
      finish_pos_print_job: {
        Args: { p_job_id: string; p_usage: Json }
        Returns: undefined
      }
      get_inventory_material: { Args: { p_material_id: string }; Returns: Json }
      get_print_job_details: { Args: { p_job_id: string }; Returns: Json }
      inventory_options: { Args: never; Returns: Json }
      list_inventory_adjustments: {
        Args: { p_limit?: number; p_material_id: string }
        Returns: Json
      }
      list_inventory_materials: {
        Args: { p_filters?: Json; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      list_inventory_movements: {
        Args: { p_filters?: Json; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      list_print_job_services: { Args: never; Returns: Json }
      list_print_job_staff: { Args: never; Returns: Json }
      list_print_jobs: {
        Args: { p_filters?: Json; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      list_stock_receipts: {
        Args: { p_filters?: Json; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      manage_inventory_lookup: {
        Args: { p_data: Json; p_id: string; p_kind: string }
        Returns: string
      }
      manage_print_job: {
        Args: { p_action: string; p_data?: Json; p_job_id: string }
        Returns: Json
      }
      quote_pos_cart: {
        Args: { p_discount?: number; p_items: Json }
        Returns: Json
      }
      record_inventory_stock: {
        Args: {
          p_action: string
          p_data: Json
          p_material_id: string
          p_request_id: string
        }
        Returns: Json
      }
      reject_pos_bank_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: undefined
      }
      request_inventory_adjustment: {
        Args: {
          p_counted: number
          p_material_id: string
          p_reason: string
          p_request_id: string
          p_unit: string
        }
        Returns: string
      }
      review_inventory_adjustment: {
        Args: { p_decision: string; p_id: string; p_note: string }
        Returns: Json
      }
      save_inventory_material: {
        Args: { p_data: Json; p_id: string }
        Returns: string
      }
      set_employee_permission: {
        Args: {
          is_allowed: boolean
          permission_name: Database["public"]["Enums"]["permission_key"]
          target_user_id: string
        }
        Returns: undefined
      }
      set_employee_status: {
        Args: {
          new_status: Database["public"]["Enums"]["account_status"]
          target_user_id: string
        }
        Returns: undefined
      }
      set_inventory_requirement: {
        Args: { p_data: Json; p_material_id: string; p_variant_id: string }
        Returns: string
      }
      set_service_production_rules: {
        Args: {
          p_requires_artwork: boolean
          p_requires_quality_check: boolean
          p_service_id: string
        }
        Returns: undefined
      }
      start_pos_print_job: { Args: { p_job_id: string }; Returns: undefined }
      submit_pos_draft: {
        Args: {
          p_action: string
          p_customer: Json
          p_discount: number
          p_draft_id: string
          p_expected_total: number
          p_items: Json
          p_payment: Json
          p_request_id: string
        }
        Returns: Json
      }
      submit_pos_order: {
        Args: {
          p_action: string
          p_customer: Json
          p_discount: number
          p_expected_total: number
          p_items: Json
          p_payment: Json
          p_request_id: string
        }
        Returns: Json
      }
      verify_pos_bank_payment: {
        Args: { p_payment_id: string }
        Returns: undefined
      }
    }
    Enums: {
      account_status: "active" | "suspended"
      app_role: "manager" | "employee"
      permission_key: "pos" | "print_jobs" | "inventory" | "transactions"
      pos_job_status:
        | "awaiting_approval"
        | "queued"
        | "in_production"
        | "ready_for_pickup"
        | "completed"
        | "cancelled"
        | "awaiting_artwork"
        | "on_hold"
        | "needs_revision"
        | "quality_check"
        | "released"
      pos_order_status: "draft" | "awaiting_payment" | "confirmed" | "completed"
      pos_payment_method: "cash" | "bank_transfer"
      pos_payment_status:
        | "unpaid"
        | "partially_paid"
        | "paid"
        | "partially_refunded"
        | "refunded"
      pos_rate_unit: "each" | "sq_ft"
      pos_service_kind: "quick" | "area" | "custom"
      pos_source: "walk_in" | "messenger" | "viber" | "phone" | "other"
      pos_stock_movement:
        | "reserve"
        | "release"
        | "consume"
        | "waste"
        | "replenish"
        | "reprint_consume"
        | "opening"
        | "adjustment_in"
        | "adjustment_out"
      pos_verification_status: "pending" | "confirmed" | "rejected"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_status: ["active", "suspended"],
      app_role: ["manager", "employee"],
      permission_key: ["pos", "print_jobs", "inventory", "transactions"],
      pos_job_status: [
        "awaiting_approval",
        "queued",
        "in_production",
        "ready_for_pickup",
        "completed",
        "cancelled",
        "awaiting_artwork",
        "on_hold",
        "needs_revision",
        "quality_check",
        "released",
      ],
      pos_order_status: ["draft", "awaiting_payment", "confirmed", "completed"],
      pos_payment_method: ["cash", "bank_transfer"],
      pos_payment_status: [
        "unpaid",
        "partially_paid",
        "paid",
        "partially_refunded",
        "refunded",
      ],
      pos_rate_unit: ["each", "sq_ft"],
      pos_service_kind: ["quick", "area", "custom"],
      pos_source: ["walk_in", "messenger", "viber", "phone", "other"],
      pos_stock_movement: [
        "reserve",
        "release",
        "consume",
        "waste",
        "replenish",
        "reprint_consume",
        "opening",
        "adjustment_in",
        "adjustment_out",
      ],
      pos_verification_status: ["pending", "confirmed", "rejected"],
    },
  },
} as const

export type AppRole = Database['public']['Enums']['app_role']
export type AccountStatus = Database['public']['Enums']['account_status']
export type PermissionKey = Database['public']['Enums']['permission_key']
export type Profile = Database['public']['Tables']['profiles']['Row']

