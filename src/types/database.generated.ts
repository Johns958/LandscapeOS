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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      billing_report_adjustments: {
        Row: {
          adjustment_amount: number
          billing_report_line_id: string
          created_at: string
          created_by_employee_id: string | null
          id: string
          reason: string
          updated_at: string
        }
        Insert: {
          adjustment_amount?: number
          billing_report_line_id: string
          created_at?: string
          created_by_employee_id?: string | null
          id?: string
          reason: string
          updated_at?: string
        }
        Update: {
          adjustment_amount?: number
          billing_report_line_id?: string
          created_at?: string
          created_by_employee_id?: string | null
          id?: string
          reason?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_report_adjustments_billing_report_line_id_fkey"
            columns: ["billing_report_line_id"]
            isOneToOne: false
            referencedRelation: "billing_report_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_report_adjustments_created_by_employee_id_fkey"
            columns: ["created_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_report_lines: {
        Row: {
          actual_completion_at: string | null
          approved_at: string | null
          approved_by_employee_id: string | null
          billable_amount: number
          created_at: string
          customer_id: string | null
          event_name: string | null
          id: string
          invoice_id: string | null
          invoiced_at: string | null
          is_exception: boolean
          manual_adjustment_amount: number
          manual_adjustment_reason: string | null
          notes: string | null
          occurrence_id: string | null
          pricing_method: string
          property_id: string | null
          quantity: number
          report_id: string
          review_status: string
          round_id: string | null
          round_name: string | null
          route_id: string | null
          route_name: string | null
          service_date: string | null
          service_status: string
          source_id: string
          source_kind: string
          unit_rate: number
          updated_at: string
        }
        Insert: {
          actual_completion_at?: string | null
          approved_at?: string | null
          approved_by_employee_id?: string | null
          billable_amount?: number
          created_at?: string
          customer_id?: string | null
          event_name?: string | null
          id?: string
          invoice_id?: string | null
          invoiced_at?: string | null
          is_exception?: boolean
          manual_adjustment_amount?: number
          manual_adjustment_reason?: string | null
          notes?: string | null
          occurrence_id?: string | null
          pricing_method: string
          property_id?: string | null
          quantity?: number
          report_id: string
          review_status?: string
          round_id?: string | null
          round_name?: string | null
          route_id?: string | null
          route_name?: string | null
          service_date?: string | null
          service_status?: string
          source_id: string
          source_kind: string
          unit_rate?: number
          updated_at?: string
        }
        Update: {
          actual_completion_at?: string | null
          approved_at?: string | null
          approved_by_employee_id?: string | null
          billable_amount?: number
          created_at?: string
          customer_id?: string | null
          event_name?: string | null
          id?: string
          invoice_id?: string | null
          invoiced_at?: string | null
          is_exception?: boolean
          manual_adjustment_amount?: number
          manual_adjustment_reason?: string | null
          notes?: string | null
          occurrence_id?: string | null
          pricing_method?: string
          property_id?: string | null
          quantity?: number
          report_id?: string
          review_status?: string
          round_id?: string | null
          round_name?: string | null
          route_id?: string | null
          route_name?: string | null
          service_date?: string | null
          service_status?: string
          source_id?: string
          source_kind?: string
          unit_rate?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_report_lines_approved_by_employee_id_fkey"
            columns: ["approved_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_report_lines_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_report_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_report_lines_occurrence_id_fkey"
            columns: ["occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_report_lines_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_report_lines_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "billing_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_report_lines_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "snow_event_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_report_lines_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_reports: {
        Row: {
          approved_at: string | null
          billing_window_end: string | null
          billing_window_start: string | null
          company_timezone: string
          created_at: string
          id: string
          invoiced_at: string | null
          notes: string | null
          report_month: string | null
          report_name: string
          report_status: string
          report_type: string
          reviewed_at: string | null
          route_id: string | null
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          billing_window_end?: string | null
          billing_window_start?: string | null
          company_timezone?: string
          created_at?: string
          id?: string
          invoiced_at?: string | null
          notes?: string | null
          report_month?: string | null
          report_name: string
          report_status?: string
          report_type: string
          reviewed_at?: string | null
          route_id?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          billing_window_end?: string | null
          billing_window_start?: string | null
          company_timezone?: string
          created_at?: string
          id?: string
          invoiced_at?: string | null
          notes?: string | null
          report_month?: string | null
          report_name?: string
          report_status?: string
          report_type?: string
          reviewed_at?: string | null
          route_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_reports_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      company_settings: {
        Row: {
          city: string
          company_name: string
          created_at: string
          default_proposal_notes: string
          default_terms_and_conditions: string
          default_warranty: string
          email: string
          id: number
          logo_data_url: string | null
          payment_terms: string
          phone: string
          pricing_require_unique_description_specification: boolean
          primary_brand_color: string
          secondary_brand_color: string
          state: string
          street_address: string
          updated_at: string
          website: string
          zip_code: string
        }
        Insert: {
          city?: string
          company_name?: string
          created_at?: string
          default_proposal_notes?: string
          default_terms_and_conditions?: string
          default_warranty?: string
          email?: string
          id?: number
          logo_data_url?: string | null
          payment_terms?: string
          phone?: string
          pricing_require_unique_description_specification?: boolean
          primary_brand_color?: string
          secondary_brand_color?: string
          state?: string
          street_address?: string
          updated_at?: string
          website?: string
          zip_code?: string
        }
        Update: {
          city?: string
          company_name?: string
          created_at?: string
          default_proposal_notes?: string
          default_terms_and_conditions?: string
          default_warranty?: string
          email?: string
          id?: number
          logo_data_url?: string | null
          payment_terms?: string
          phone?: string
          pricing_require_unique_description_specification?: boolean
          primary_brand_color?: string
          secondary_brand_color?: string
          state?: string
          street_address?: string
          updated_at?: string
          website?: string
          zip_code?: string
        }
        Relationships: []
      }
      crew_members: {
        Row: {
          active: boolean
          created_at: string
          crew_id: string
          employee_id: string
          id: string
          role: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          crew_id: string
          employee_id: string
          id?: string
          role?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          crew_id?: string
          employee_id?: string
          id?: string
          role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crew_members_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      crews: {
        Row: {
          active: boolean
          created_at: string
          crew_name: string
          description: string | null
          foreman_employee_id: string | null
          id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          crew_name: string
          description?: string | null
          foreman_employee_id?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          crew_name?: string
          description?: string | null
          foreman_employee_id?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crews_foreman_employee_id_fkey"
            columns: ["foreman_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          city: string | null
          company_name: string | null
          created_at: string | null
          email: string | null
          first_name: string | null
          id: string
          last_name: string | null
          notes: string | null
          phone: string | null
          state: string | null
          status: string | null
          updated_at: string | null
          zip_code: string | null
        }
        Insert: {
          address?: string | null
          city?: string | null
          company_name?: string | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          notes?: string | null
          phone?: string | null
          state?: string | null
          status?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          company_name?: string | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          notes?: string | null
          phone?: string | null
          state?: string | null
          status?: string | null
          updated_at?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      employee_time_entries: {
        Row: {
          break_end: string | null
          break_start: string | null
          clock_in: string
          clock_out: string | null
          created_at: string
          employee_id: string
          id: string
          job_id: string
          total_hours: number
          updated_at: string
        }
        Insert: {
          break_end?: string | null
          break_start?: string | null
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          employee_id: string
          id?: string
          job_id: string
          total_hours?: number
          updated_at?: string
        }
        Update: {
          break_end?: string | null
          break_start?: string | null
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          job_id?: string
          total_hours?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_time_entries_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          active: boolean | null
          created_at: string | null
          email: string | null
          first_name: string | null
          hourly_rate: number | null
          id: string
          last_name: string | null
          notes: string | null
          phone: string | null
          role: string | null
        }
        Insert: {
          active?: boolean | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          hourly_rate?: number | null
          id?: string
          last_name?: string | null
          notes?: string | null
          phone?: string | null
          role?: string | null
        }
        Update: {
          active?: boolean | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          hourly_rate?: number | null
          id?: string
          last_name?: string | null
          notes?: string | null
          phone?: string | null
          role?: string | null
        }
        Relationships: []
      }
      estimate_assemblies: {
        Row: {
          active: boolean
          archived_at: string | null
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          estimate_type: string
          id: string
          is_archived: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          archived_at?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          estimate_type: string
          id?: string
          is_archived?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          archived_at?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          estimate_type?: string
          id?: string
          is_archived?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estimate_assemblies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_assemblies_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_assembly_items: {
        Row: {
          assembly_id: string
          created_at: string
          id: string
          pricing_library_item_id: string
          quantity: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          assembly_id: string
          created_at?: string
          id?: string
          pricing_library_item_id: string
          quantity?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          assembly_id?: string
          created_at?: string
          id?: string
          pricing_library_item_id?: string
          quantity?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimate_assembly_items_assembly_id_fkey"
            columns: ["assembly_id"]
            isOneToOne: false
            referencedRelation: "estimate_assemblies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_assembly_items_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_assembly_items_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
        ]
      }
      estimate_equipment_rows: {
        Row: {
          created_at: string
          daily_rate: number
          days: number
          equipment_name: string
          estimate_id: string
          id: string
          sort_order: number
          total_cost: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          daily_rate?: number
          days?: number
          equipment_name: string
          estimate_id: string
          id?: string
          sort_order?: number
          total_cost?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          daily_rate?: number
          days?: number
          equipment_name?: string
          estimate_id?: string
          id?: string
          sort_order?: number
          total_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimate_equipment_rows_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_items: {
        Row: {
          assembly_name_snapshot: string | null
          category: string
          created_at: string
          customer_unit_price_visible: boolean
          description: string
          equipment_cost: number
          estimate_id: string
          estimated_line_cost: number
          gross_profit: number
          id: string
          labor_cost: number
          labor_hours: number
          labor_hours_per_unit: number
          labor_rate: number
          labor_value_locked: boolean
          line_revenue: number
          line_total: number
          margin_percent: number
          material_cost: number
          material_cost_per_unit: number
          material_cost_total: number
          pricing_library_item_id: string | null
          production_cleanup_time_minutes: number | null
          production_days: number | null
          production_equipment_hours: number | null
          production_equipment_quantity: number | null
          production_estimated_labor_hours: number | null
          production_labor_hours_per_unit: number | null
          production_material_yield: number | null
          production_notes: string | null
          production_packaging_unit: string | null
          production_primary_equipment: string | null
          production_profile_mode: string | null
          production_quantity: number | null
          production_required_crews: number | null
          production_season: string | null
          production_secondary_equipment: string | null
          production_setup_time_minutes: number | null
          production_template_id: string | null
          production_template_name_snapshot: string | null
          production_unit: string | null
          production_waste_factor_percent: number | null
          production_weather_sensitive: boolean | null
          production_work_environment: string | null
          quantity: number
          section_id: string | null
          section_name_snapshot: string | null
          service: string | null
          service_snapshot: string | null
          sort_order: number
          source_assembly_id: string | null
          source_assembly_item_id: string | null
          specification: string | null
          specification_snapshot: string | null
          total_labor_cost: number
          total_labor_hours: number
          unit: string
          unit_price: number
          updated_at: string
        }
        Insert: {
          assembly_name_snapshot?: string | null
          category?: string
          created_at?: string
          customer_unit_price_visible?: boolean
          description: string
          equipment_cost?: number
          estimate_id: string
          estimated_line_cost?: number
          gross_profit?: number
          id?: string
          labor_cost?: number
          labor_hours?: number
          labor_hours_per_unit?: number
          labor_rate?: number
          labor_value_locked?: boolean
          line_revenue?: number
          line_total?: number
          margin_percent?: number
          material_cost?: number
          material_cost_per_unit?: number
          material_cost_total?: number
          pricing_library_item_id?: string | null
          production_cleanup_time_minutes?: number | null
          production_days?: number | null
          production_equipment_hours?: number | null
          production_equipment_quantity?: number | null
          production_estimated_labor_hours?: number | null
          production_labor_hours_per_unit?: number | null
          production_material_yield?: number | null
          production_notes?: string | null
          production_packaging_unit?: string | null
          production_primary_equipment?: string | null
          production_profile_mode?: string | null
          production_quantity?: number | null
          production_required_crews?: number | null
          production_season?: string | null
          production_secondary_equipment?: string | null
          production_setup_time_minutes?: number | null
          production_template_id?: string | null
          production_template_name_snapshot?: string | null
          production_unit?: string | null
          production_waste_factor_percent?: number | null
          production_weather_sensitive?: boolean | null
          production_work_environment?: string | null
          quantity?: number
          section_id?: string | null
          section_name_snapshot?: string | null
          service?: string | null
          service_snapshot?: string | null
          sort_order?: number
          source_assembly_id?: string | null
          source_assembly_item_id?: string | null
          specification?: string | null
          specification_snapshot?: string | null
          total_labor_cost?: number
          total_labor_hours?: number
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Update: {
          assembly_name_snapshot?: string | null
          category?: string
          created_at?: string
          customer_unit_price_visible?: boolean
          description?: string
          equipment_cost?: number
          estimate_id?: string
          estimated_line_cost?: number
          gross_profit?: number
          id?: string
          labor_cost?: number
          labor_hours?: number
          labor_hours_per_unit?: number
          labor_rate?: number
          labor_value_locked?: boolean
          line_revenue?: number
          line_total?: number
          margin_percent?: number
          material_cost?: number
          material_cost_per_unit?: number
          material_cost_total?: number
          pricing_library_item_id?: string | null
          production_cleanup_time_minutes?: number | null
          production_days?: number | null
          production_equipment_hours?: number | null
          production_equipment_quantity?: number | null
          production_estimated_labor_hours?: number | null
          production_labor_hours_per_unit?: number | null
          production_material_yield?: number | null
          production_notes?: string | null
          production_packaging_unit?: string | null
          production_primary_equipment?: string | null
          production_profile_mode?: string | null
          production_quantity?: number | null
          production_required_crews?: number | null
          production_season?: string | null
          production_secondary_equipment?: string | null
          production_setup_time_minutes?: number | null
          production_template_id?: string | null
          production_template_name_snapshot?: string | null
          production_unit?: string | null
          production_waste_factor_percent?: number | null
          production_weather_sensitive?: boolean | null
          production_work_environment?: string | null
          quantity?: number
          section_id?: string | null
          section_name_snapshot?: string | null
          service?: string | null
          service_snapshot?: string | null
          sort_order?: number
          source_assembly_id?: string | null
          source_assembly_item_id?: string | null
          specification?: string | null
          specification_snapshot?: string | null
          total_labor_cost?: number
          total_labor_hours?: number
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimate_items_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_items_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_items_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "estimate_items_production_template_id_fkey"
            columns: ["production_template_id"]
            isOneToOne: false
            referencedRelation: "production_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_items_section_id_fk"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "estimate_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_items_source_assembly_id_fkey"
            columns: ["source_assembly_id"]
            isOneToOne: false
            referencedRelation: "estimate_assemblies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_items_source_assembly_item_id_fkey"
            columns: ["source_assembly_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_assembly_items"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_labor_unit_defaults: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          description: string | null
          equipment_cost_per_unit: number
          estimate_type: string
          favorite: boolean
          id: string
          is_active: boolean
          item_code: string
          labor_hours_per_unit: number
          labor_rate: number
          last_used_at: string | null
          manufacturer: string | null
          material_cost_per_unit: number
          normalized_description: string | null
          normalized_service: string | null
          normalized_specification: string | null
          normalized_unit: string | null
          pricing_reviewed_at: string | null
          pricing_status: string
          service: string
          specification: string | null
          supplier: string | null
          unit: string
          unit_price: number
          updated_at: string
          updated_by: string | null
          usage_count: number
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          equipment_cost_per_unit?: number
          estimate_type: string
          favorite?: boolean
          id?: string
          is_active?: boolean
          item_code: string
          labor_hours_per_unit: number
          labor_rate?: number
          last_used_at?: string | null
          manufacturer?: string | null
          material_cost_per_unit?: number
          normalized_description?: string | null
          normalized_service?: string | null
          normalized_specification?: string | null
          normalized_unit?: string | null
          pricing_reviewed_at?: string | null
          pricing_status?: string
          service: string
          specification?: string | null
          supplier?: string | null
          unit: string
          unit_price?: number
          updated_at?: string
          updated_by?: string | null
          usage_count?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          equipment_cost_per_unit?: number
          estimate_type?: string
          favorite?: boolean
          id?: string
          is_active?: boolean
          item_code?: string
          labor_hours_per_unit?: number
          labor_rate?: number
          last_used_at?: string | null
          manufacturer?: string | null
          material_cost_per_unit?: number
          normalized_description?: string | null
          normalized_service?: string | null
          normalized_specification?: string | null
          normalized_unit?: string | null
          pricing_reviewed_at?: string | null
          pricing_status?: string
          service?: string
          specification?: string | null
          supplier?: string | null
          unit?: string
          unit_price?: number
          updated_at?: string
          updated_by?: string | null
          usage_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "estimate_labor_unit_defaults_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_labor_unit_defaults_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_number_counters: {
        Row: {
          estimate_year: number
          next_number: number
          updated_at: string
        }
        Insert: {
          estimate_year: number
          next_number?: number
          updated_at?: string
        }
        Update: {
          estimate_year?: number
          next_number?: number
          updated_at?: string
        }
        Relationships: []
      }
      estimate_sections: {
        Row: {
          created_at: string
          estimate_id: string
          id: string
          section_name: string
          section_type: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          estimate_id: string
          id?: string
          section_name: string
          section_type?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          estimate_id?: string
          id?: string
          section_name?: string
          section_type?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimate_sections_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_template_equipment_rows: {
        Row: {
          created_at: string
          daily_rate: number
          days: number
          equipment_name: string
          id: string
          sort_order: number
          template_id: string
          total_cost: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          daily_rate?: number
          days?: number
          equipment_name: string
          id?: string
          sort_order?: number
          template_id: string
          total_cost?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          daily_rate?: number
          days?: number
          equipment_name?: string
          id?: string
          sort_order?: number
          template_id?: string
          total_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimate_template_equipment_rows_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "estimate_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_template_items: {
        Row: {
          created_at: string
          description: string
          id: string
          labor_hours_per_unit: number
          material_cost_per_unit: number
          pricing_library_item_id: string | null
          quantity: number
          section_id: string | null
          service: string
          sort_order: number
          specification: string | null
          template_id: string
          unit: string
          unit_price: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          id?: string
          labor_hours_per_unit?: number
          material_cost_per_unit?: number
          pricing_library_item_id?: string | null
          quantity?: number
          section_id?: string | null
          service?: string
          sort_order?: number
          specification?: string | null
          template_id: string
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          labor_hours_per_unit?: number
          material_cost_per_unit?: number
          pricing_library_item_id?: string | null
          quantity?: number
          section_id?: string | null
          service?: string
          sort_order?: number
          specification?: string | null
          template_id?: string
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimate_template_items_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_template_items_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "estimate_template_items_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "estimate_template_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_template_items_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "estimate_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_template_sections: {
        Row: {
          created_at: string
          id: string
          section_name: string
          sort_order: number
          template_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          section_name: string
          sort_order?: number
          template_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          section_name?: string
          sort_order?: number
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimate_template_sections_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "estimate_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_templates: {
        Row: {
          active: boolean
          adjusted_labor_hours_manual_override: boolean
          adjusted_total_labor_hours: number | null
          archived_at: string | null
          created_at: string
          created_by: string | null
          crew_labor_rate_per_hour: number
          crew_size: number
          customer_notes: string | null
          description: string | null
          estimate_type: string
          id: string
          internal_notes: string | null
          is_archived: boolean
          template_name: string
          terms_and_conditions: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          adjusted_labor_hours_manual_override?: boolean
          adjusted_total_labor_hours?: number | null
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          crew_labor_rate_per_hour?: number
          crew_size?: number
          customer_notes?: string | null
          description?: string | null
          estimate_type: string
          id?: string
          internal_notes?: string | null
          is_archived?: boolean
          template_name: string
          terms_and_conditions?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          adjusted_labor_hours_manual_override?: boolean
          adjusted_total_labor_hours?: number | null
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          crew_labor_rate_per_hour?: number
          crew_size?: number
          customer_notes?: string | null
          description?: string | null
          estimate_type?: string
          id?: string
          internal_notes?: string | null
          is_archived?: boolean
          template_name?: string
          terms_and_conditions?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estimate_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_templates_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      estimates: {
        Row: {
          adjusted_labor_hours_manual_override: boolean | null
          adjusted_total_labor_hours: number | null
          archived_at: string | null
          created_at: string | null
          crew_labor_rate_per_hour: number | null
          crew_size: number | null
          customer_id: string | null
          customer_notes: string | null
          discount_amount: number
          estimate_date: string | null
          estimate_name: string | null
          estimate_number: string | null
          estimate_type: string | null
          estimator_employee_id: string | null
          id: string
          internal_notes: string | null
          is_archived: boolean
          notes: string | null
          overhead_amount: number
          overhead_hourly_rate: number | null
          overhead_hours: number | null
          overhead_method: string | null
          overhead_percent: number
          overhead_percentage: number | null
          profit_amount: number
          profit_percent: number
          project_name: string | null
          project_type: string | null
          property_id: string | null
          source_template_id: string | null
          source_template_name_snapshot: string | null
          status: string | null
          subtotal: number
          tax_amount: number
          tax_percent: number
          terms_and_conditions: string | null
          total_equipment_cost: number | null
          total_labor_cost: number | null
          total_overhead_cost: number | null
          total_price: number | null
          updated_at: string
          valid_until: string | null
        }
        Insert: {
          adjusted_labor_hours_manual_override?: boolean | null
          adjusted_total_labor_hours?: number | null
          archived_at?: string | null
          created_at?: string | null
          crew_labor_rate_per_hour?: number | null
          crew_size?: number | null
          customer_id?: string | null
          customer_notes?: string | null
          discount_amount?: number
          estimate_date?: string | null
          estimate_name?: string | null
          estimate_number?: string | null
          estimate_type?: string | null
          estimator_employee_id?: string | null
          id?: string
          internal_notes?: string | null
          is_archived?: boolean
          notes?: string | null
          overhead_amount?: number
          overhead_hourly_rate?: number | null
          overhead_hours?: number | null
          overhead_method?: string | null
          overhead_percent?: number
          overhead_percentage?: number | null
          profit_amount?: number
          profit_percent?: number
          project_name?: string | null
          project_type?: string | null
          property_id?: string | null
          source_template_id?: string | null
          source_template_name_snapshot?: string | null
          status?: string | null
          subtotal?: number
          tax_amount?: number
          tax_percent?: number
          terms_and_conditions?: string | null
          total_equipment_cost?: number | null
          total_labor_cost?: number | null
          total_overhead_cost?: number | null
          total_price?: number | null
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          adjusted_labor_hours_manual_override?: boolean | null
          adjusted_total_labor_hours?: number | null
          archived_at?: string | null
          created_at?: string | null
          crew_labor_rate_per_hour?: number | null
          crew_size?: number | null
          customer_id?: string | null
          customer_notes?: string | null
          discount_amount?: number
          estimate_date?: string | null
          estimate_name?: string | null
          estimate_number?: string | null
          estimate_type?: string | null
          estimator_employee_id?: string | null
          id?: string
          internal_notes?: string | null
          is_archived?: boolean
          notes?: string | null
          overhead_amount?: number
          overhead_hourly_rate?: number | null
          overhead_hours?: number | null
          overhead_method?: string | null
          overhead_percent?: number
          overhead_percentage?: number | null
          profit_amount?: number
          profit_percent?: number
          project_name?: string | null
          project_type?: string | null
          property_id?: string | null
          source_template_id?: string | null
          source_template_name_snapshot?: string | null
          status?: string | null
          subtotal?: number
          tax_amount?: number
          tax_percent?: number
          terms_and_conditions?: string | null
          total_equipment_cost?: number | null
          total_labor_cost?: number | null
          total_overhead_cost?: number | null
          total_price?: number | null
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estimates_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimates_estimator_employee_id_fkey"
            columns: ["estimator_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimates_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimates_source_template_id_fkey"
            columns: ["source_template_id"]
            isOneToOne: false
            referencedRelation: "estimate_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          category: string
          created_at: string
          description: string
          equipment_cost: number
          id: string
          invoice_id: string
          labor_hours: number
          labor_rate: number
          line_total: number
          material_cost: number
          quantity: number
          sort_order: number
          source_job_item_id: string | null
          unit: string
          unit_price: number
        }
        Insert: {
          category?: string
          created_at?: string
          description: string
          equipment_cost?: number
          id?: string
          invoice_id: string
          labor_hours?: number
          labor_rate?: number
          line_total?: number
          material_cost?: number
          quantity?: number
          sort_order?: number
          source_job_item_id?: string | null
          unit?: string
          unit_price?: number
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          equipment_cost?: number
          id?: string
          invoice_id?: string
          labor_hours?: number
          labor_rate?: number
          line_total?: number
          material_cost?: number
          quantity?: number
          sort_order?: number
          source_job_item_id?: string | null
          unit?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_source_job_item_id_fkey"
            columns: ["source_job_item_id"]
            isOneToOne: false
            referencedRelation: "job_items"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          invoice_id: string
          method: string
          notes: string | null
          payment_date: string
          reference: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          invoice_id: string
          method: string
          notes?: string | null
          payment_date?: string
          reference?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          invoice_id?: string
          method?: string
          notes?: string | null
          payment_date?: string
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_paid: number
          balance_due: number
          billing_address: string | null
          created_at: string
          customer_email: string | null
          customer_id: string | null
          customer_name: string
          due_date: string
          id: string
          invoice_number: string
          issue_date: string
          job_id: string | null
          job_name: string | null
          job_number: string | null
          notes: string | null
          paid_at: string | null
          property_id: string | null
          property_name: string | null
          sent_at: string | null
          service_address: string | null
          status: string
          subtotal: number
          tax_amount: number
          tax_percent: number
          total: number
          updated_at: string
          viewed_at: string | null
        }
        Insert: {
          amount_paid?: number
          balance_due?: number
          billing_address?: string | null
          created_at?: string
          customer_email?: string | null
          customer_id?: string | null
          customer_name: string
          due_date?: string
          id?: string
          invoice_number: string
          issue_date?: string
          job_id?: string | null
          job_name?: string | null
          job_number?: string | null
          notes?: string | null
          paid_at?: string | null
          property_id?: string | null
          property_name?: string | null
          sent_at?: string | null
          service_address?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          tax_percent?: number
          total?: number
          updated_at?: string
          viewed_at?: string | null
        }
        Update: {
          amount_paid?: number
          balance_due?: number
          billing_address?: string | null
          created_at?: string
          customer_email?: string | null
          customer_id?: string | null
          customer_name?: string
          due_date?: string
          id?: string
          invoice_number?: string
          issue_date?: string
          job_id?: string | null
          job_name?: string | null
          job_number?: string | null
          notes?: string | null
          paid_at?: string | null
          property_id?: string | null
          property_name?: string | null
          sent_at?: string | null
          service_address?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          tax_percent?: number
          total?: number
          updated_at?: string
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      job_crew_assignments: {
        Row: {
          assigned_date: string | null
          created_at: string
          crew_id: string
          id: string
          job_id: string
          updated_at: string
        }
        Insert: {
          assigned_date?: string | null
          created_at?: string
          crew_id: string
          id?: string
          job_id: string
          updated_at?: string
        }
        Update: {
          assigned_date?: string | null
          created_at?: string
          crew_id?: string
          id?: string
          job_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_crew_assignments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_crew_assignments_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_items: {
        Row: {
          category: string
          created_at: string
          description: string
          equipment_cost: number
          id: string
          job_id: string
          labor_hours: number
          labor_rate: number
          line_total: number
          material_cost: number
          quantity: number
          sort_order: number
          source_estimate_item_id: string | null
          unit: string
          unit_price: number
        }
        Insert: {
          category?: string
          created_at?: string
          description: string
          equipment_cost?: number
          id?: string
          job_id: string
          labor_hours?: number
          labor_rate?: number
          line_total?: number
          material_cost?: number
          quantity?: number
          sort_order?: number
          source_estimate_item_id?: string | null
          unit?: string
          unit_price?: number
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          equipment_cost?: number
          id?: string
          job_id?: string
          labor_hours?: number
          labor_rate?: number
          line_total?: number
          material_cost?: number
          quantity?: number
          sort_order?: number
          source_estimate_item_id?: string | null
          unit?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "job_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_items_source_estimate_item_id_fkey"
            columns: ["source_estimate_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_items"
            referencedColumns: ["id"]
          },
        ]
      }
      job_notes: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          job_id: string
          note: string
        }
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          job_id: string
          note: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          job_id?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_notes_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_notes_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_photos: {
        Row: {
          caption: string | null
          created_at: string
          employee_id: string
          id: string
          job_id: string
          photo_url: string
        }
        Insert: {
          caption?: string | null
          created_at?: string
          employee_id: string
          id?: string
          job_id: string
          photo_url: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          job_id?: string
          photo_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_photos_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_photos_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          created_at: string | null
          crew: string | null
          customer_id: string | null
          id: string
          job_name: string | null
          job_number: string | null
          notes: string | null
          priority: string
          project_scope: string | null
          property_id: string | null
          scheduled_end: string | null
          scheduled_start: string | null
          source_estimate_id: string | null
          status: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string | null
          crew?: string | null
          customer_id?: string | null
          id?: string
          job_name?: string | null
          job_number?: string | null
          notes?: string | null
          priority?: string
          project_scope?: string | null
          property_id?: string | null
          scheduled_end?: string | null
          scheduled_start?: string | null
          source_estimate_id?: string | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string | null
          crew?: string | null
          customer_id?: string | null
          id?: string
          job_name?: string | null
          job_number?: string | null
          notes?: string | null
          priority?: string
          project_scope?: string | null
          property_id?: string | null
          scheduled_end?: string | null
          scheduled_start?: string | null
          source_estimate_id?: string | null
          status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_source_estimate_id_fkey"
            columns: ["source_estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
        ]
      }
      plant_pricing_library_sync_events: {
        Row: {
          action: string
          actor: string | null
          created_record: boolean
          error: string | null
          fields_synced: Json
          id: number
          linked_record: boolean
          occurred_at: string
          plant_id: string | null
          pricing_library_item_id: string | null
          skipped_duplicate: boolean
          source: string
        }
        Insert: {
          action: string
          actor?: string | null
          created_record?: boolean
          error?: string | null
          fields_synced?: Json
          id?: number
          linked_record?: boolean
          occurred_at?: string
          plant_id?: string | null
          pricing_library_item_id?: string | null
          skipped_duplicate?: boolean
          source?: string
        }
        Update: {
          action?: string
          actor?: string | null
          created_record?: boolean
          error?: string | null
          fields_synced?: Json
          id?: number
          linked_record?: boolean
          occurred_at?: string
          plant_id?: string | null
          pricing_library_item_id?: string | null
          skipped_duplicate?: boolean
          source?: string
        }
        Relationships: []
      }
      plants: {
        Row: {
          botanical_name: string | null
          category: string | null
          common_name: string
          container_size: string | null
          created_at: string | null
          id: string
          notes: string | null
          pricing_library_item_id: string | null
          sell_price: number | null
          unit_cost: number | null
        }
        Insert: {
          botanical_name?: string | null
          category?: string | null
          common_name: string
          container_size?: string | null
          created_at?: string | null
          id?: string
          notes?: string | null
          pricing_library_item_id?: string | null
          sell_price?: number | null
          unit_cost?: number | null
        }
        Update: {
          botanical_name?: string | null
          category?: string | null
          common_name?: string
          container_size?: string | null
          created_at?: string | null
          id?: string
          notes?: string | null
          pricing_library_item_id?: string | null
          sell_price?: number | null
          unit_cost?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "plants_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plants_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
        ]
      }
      pricing_classification_assignment_changes: {
        Row: {
          change_type: string
          created_at: string
          new_primary_discipline_id: string | null
          new_primary_item_type_id: string | null
          new_taxonomy_item_group_id: string | null
          old_primary_discipline_id: string | null
          old_primary_item_type_id: string | null
          old_taxonomy_item_group_id: string | null
          pricing_library_item_id: string
          run_id: string
        }
        Insert: {
          change_type: string
          created_at?: string
          new_primary_discipline_id?: string | null
          new_primary_item_type_id?: string | null
          new_taxonomy_item_group_id?: string | null
          old_primary_discipline_id?: string | null
          old_primary_item_type_id?: string | null
          old_taxonomy_item_group_id?: string | null
          pricing_library_item_id: string
          run_id: string
        }
        Update: {
          change_type?: string
          created_at?: string
          new_primary_discipline_id?: string | null
          new_primary_item_type_id?: string | null
          new_taxonomy_item_group_id?: string | null
          old_primary_discipline_id?: string | null
          old_primary_item_type_id?: string | null
          old_taxonomy_item_group_id?: string | null
          pricing_library_item_id?: string
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_classification_assignment__pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_classification_assignment__pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "pricing_classification_assignment_changes_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "pricing_classification_assignment_runs"
            referencedColumns: ["run_id"]
          },
        ]
      }
      pricing_classification_assignment_runs: {
        Row: {
          candidate_count: number
          confidence_scope: string[]
          conflicted_count: number
          failed_count: number
          finished_at: string | null
          inserted_count: number
          inspected_count: number
          metadata: Json
          notes: string | null
          reused_count: number
          run_id: string
          run_label: string
          run_mode: string
          secondary_inserted_count: number
          skipped_count: number
          source_inserted_count: number
          started_at: string
          started_by: string | null
        }
        Insert: {
          candidate_count?: number
          confidence_scope: string[]
          conflicted_count?: number
          failed_count?: number
          finished_at?: string | null
          inserted_count?: number
          inspected_count?: number
          metadata?: Json
          notes?: string | null
          reused_count?: number
          run_id?: string
          run_label: string
          run_mode: string
          secondary_inserted_count?: number
          skipped_count?: number
          source_inserted_count?: number
          started_at?: string
          started_by?: string | null
        }
        Update: {
          candidate_count?: number
          confidence_scope?: string[]
          conflicted_count?: number
          failed_count?: number
          finished_at?: string | null
          inserted_count?: number
          inspected_count?: number
          metadata?: Json
          notes?: string | null
          reused_count?: number
          run_id?: string
          run_label?: string
          run_mode?: string
          secondary_inserted_count?: number
          skipped_count?: number
          source_inserted_count?: number
          started_at?: string
          started_by?: string | null
        }
        Relationships: []
      }
      pricing_disciplines: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      pricing_item_classification: {
        Row: {
          assignment_run_id: string | null
          assignment_run_label: string
          classification_confidence: string
          classification_method: string
          classified_at: string
          classified_by: string | null
          created_at: string
          pricing_library_item_id: string
          primary_discipline_id: string
          primary_item_type_id: string
          source_of_truth: string
          taxonomy_item_group_id: string | null
          updated_at: string
        }
        Insert: {
          assignment_run_id?: string | null
          assignment_run_label: string
          classification_confidence: string
          classification_method: string
          classified_at?: string
          classified_by?: string | null
          created_at?: string
          pricing_library_item_id: string
          primary_discipline_id: string
          primary_item_type_id: string
          source_of_truth?: string
          taxonomy_item_group_id?: string | null
          updated_at?: string
        }
        Update: {
          assignment_run_id?: string | null
          assignment_run_label?: string
          classification_confidence?: string
          classification_method?: string
          classified_at?: string
          classified_by?: string | null
          created_at?: string
          pricing_library_item_id?: string
          primary_discipline_id?: string
          primary_item_type_id?: string
          source_of_truth?: string
          taxonomy_item_group_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_item_classification_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: true
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_item_classification_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: true
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "pricing_item_classification_primary_discipline_id_fkey"
            columns: ["primary_discipline_id"]
            isOneToOne: false
            referencedRelation: "pricing_disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_item_classification_primary_item_type_id_fkey"
            columns: ["primary_item_type_id"]
            isOneToOne: false
            referencedRelation: "pricing_item_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_item_classification_taxonomy_item_group_id_fkey"
            columns: ["taxonomy_item_group_id"]
            isOneToOne: false
            referencedRelation: "pricing_taxonomy_item_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_item_code_backfill_reports: {
        Row: {
          assigned_codes: number
          created_at: string
          duplicate_conflicts: number
          existing_records: number
          id: number
          notes: string | null
          unresolved_records: number
        }
        Insert: {
          assigned_codes: number
          created_at?: string
          duplicate_conflicts: number
          existing_records: number
          id?: number
          notes?: string | null
          unresolved_records: number
        }
        Update: {
          assigned_codes?: number
          created_at?: string
          duplicate_conflicts?: number
          existing_records?: number
          id?: number
          notes?: string | null
          unresolved_records?: number
        }
        Relationships: []
      }
      pricing_item_code_counters: {
        Row: {
          last_number: number
          prefix: string
          updated_at: string
        }
        Insert: {
          last_number: number
          prefix: string
          updated_at?: string
        }
        Update: {
          last_number?: number
          prefix?: string
          updated_at?: string
        }
        Relationships: []
      }
      pricing_item_code_prefix_map: {
        Row: {
          created_at: string
          prefix: string
          service_normalized: string
        }
        Insert: {
          created_at?: string
          prefix: string
          service_normalized: string
        }
        Update: {
          created_at?: string
          prefix?: string
          service_normalized?: string
        }
        Relationships: []
      }
      pricing_item_secondary_disciplines: {
        Row: {
          assignment_run_id: string
          assignment_run_label: string
          created_at: string
          discipline_id: string
          pricing_library_item_id: string
          source: string
        }
        Insert: {
          assignment_run_id: string
          assignment_run_label: string
          created_at?: string
          discipline_id: string
          pricing_library_item_id: string
          source?: string
        }
        Update: {
          assignment_run_id?: string
          assignment_run_label?: string
          created_at?: string
          discipline_id?: string
          pricing_library_item_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_item_secondary_disciplines_discipline_id_fkey"
            columns: ["discipline_id"]
            isOneToOne: false
            referencedRelation: "pricing_disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_item_secondary_disciplines_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_item_secondary_disciplines_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
        ]
      }
      pricing_item_source_assignments: {
        Row: {
          assignment_run_id: string
          assignment_run_label: string
          confidence: string
          created_at: string
          detected_from: string | null
          import_batch_id: string | null
          pricing_library_item_id: string
          source_reference: string | null
          source_type_id: string
        }
        Insert: {
          assignment_run_id: string
          assignment_run_label: string
          confidence: string
          created_at?: string
          detected_from?: string | null
          import_batch_id?: string | null
          pricing_library_item_id: string
          source_reference?: string | null
          source_type_id: string
        }
        Update: {
          assignment_run_id?: string
          assignment_run_label?: string
          confidence?: string
          created_at?: string
          detected_from?: string | null
          import_batch_id?: string | null
          pricing_library_item_id?: string
          source_reference?: string | null
          source_type_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_item_source_assignments_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_item_source_assignments_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "pricing_item_source_assignments_source_type_id_fkey"
            columns: ["source_type_id"]
            isOneToOne: false
            referencedRelation: "pricing_source_types"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_item_types: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      pricing_library_custom_production_equipment: {
        Row: {
          created_at: string
          equipment_hours: number
          equipment_name: string
          equipment_quantity: number
          id: string
          pricing_library_item_id: string
          role: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          equipment_hours?: number
          equipment_name: string
          equipment_quantity?: number
          id?: string
          pricing_library_item_id: string
          role?: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          equipment_hours?: number
          equipment_name?: string
          equipment_quantity?: number
          id?: string
          pricing_library_item_id?: string
          role?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_library_custom_production_pricing_library_item_id_fkey1"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_custom_production_profiles"
            referencedColumns: ["pricing_library_item_id"]
          },
        ]
      }
      pricing_library_custom_production_profiles: {
        Row: {
          active: boolean
          cleanup_time_minutes: number
          created_at: string
          crew_size: number
          difficulty: number
          estimated_labor_hours: number
          external_record_id: string | null
          imported_at: string | null
          material_yield: number
          notes: string | null
          packaging_unit: string | null
          pricing_library_item_id: string
          production_quantity: number
          production_review_status: string
          production_reviewed_at: string | null
          production_reviewed_by: string | null
          production_unit: string
          profile_name: string | null
          season: string | null
          setup_time_minutes: number
          source_id: string | null
          source_reference: string | null
          source_version_id: string | null
          status: string
          template_source_id: string | null
          updated_at: string
          updated_by: string | null
          waste_factor_percent: number
          weather_sensitive: boolean
          work_environment: string
        }
        Insert: {
          active?: boolean
          cleanup_time_minutes?: number
          created_at?: string
          crew_size?: number
          difficulty?: number
          estimated_labor_hours?: number
          external_record_id?: string | null
          imported_at?: string | null
          material_yield?: number
          notes?: string | null
          packaging_unit?: string | null
          pricing_library_item_id: string
          production_quantity?: number
          production_review_status?: string
          production_reviewed_at?: string | null
          production_reviewed_by?: string | null
          production_unit: string
          profile_name?: string | null
          season?: string | null
          setup_time_minutes?: number
          source_id?: string | null
          source_reference?: string | null
          source_version_id?: string | null
          status?: string
          template_source_id?: string | null
          updated_at?: string
          updated_by?: string | null
          waste_factor_percent?: number
          weather_sensitive?: boolean
          work_environment?: string
        }
        Update: {
          active?: boolean
          cleanup_time_minutes?: number
          created_at?: string
          crew_size?: number
          difficulty?: number
          estimated_labor_hours?: number
          external_record_id?: string | null
          imported_at?: string | null
          material_yield?: number
          notes?: string | null
          packaging_unit?: string | null
          pricing_library_item_id?: string
          production_quantity?: number
          production_review_status?: string
          production_reviewed_at?: string | null
          production_reviewed_by?: string | null
          production_unit?: string
          profile_name?: string | null
          season?: string | null
          setup_time_minutes?: number
          source_id?: string | null
          source_reference?: string | null
          source_version_id?: string | null
          status?: string
          template_source_id?: string | null
          updated_at?: string
          updated_by?: string | null
          waste_factor_percent?: number
          weather_sensitive?: boolean
          work_environment?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_production_profiles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "production_data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_production_profiles_source_version_id_fkey"
            columns: ["source_version_id"]
            isOneToOne: false
            referencedRelation: "production_source_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_production_profiles_source_version_matches_source_fkey"
            columns: ["source_id", "source_version_id"]
            isOneToOne: false
            referencedRelation: "production_source_versions"
            referencedColumns: ["source_id", "id"]
          },
          {
            foreignKeyName: "pricing_library_custom_production__pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: true
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_library_custom_production__pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: true
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "pricing_library_custom_production_p_production_reviewed_by_fkey"
            columns: ["production_reviewed_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_library_custom_production_profi_template_source_id_fkey"
            columns: ["template_source_id"]
            isOneToOne: false
            referencedRelation: "production_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_library_custom_production_profiles_production_unit_fkey"
            columns: ["production_unit"]
            isOneToOne: false
            referencedRelation: "production_units"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "pricing_library_custom_production_profiles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_library_history: {
        Row: {
          batch_id: string | null
          change_reason: string | null
          change_source: string
          changed_at: string
          changed_by: string | null
          id: string
          new_values: Json
          old_values: Json
          pricing_library_item_id: string
        }
        Insert: {
          batch_id?: string | null
          change_reason?: string | null
          change_source?: string
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_values: Json
          old_values: Json
          pricing_library_item_id: string
        }
        Update: {
          batch_id?: string | null
          change_reason?: string | null
          change_source?: string
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_values?: Json
          old_values?: Json
          pricing_library_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_library_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_library_history_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_library_history_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
        ]
      }
      pricing_library_production_assignments: {
        Row: {
          created_at: string
          pricing_library_item_id: string
          production_template_id: string | null
          profile_mode: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          pricing_library_item_id: string
          production_template_id?: string | null
          profile_mode?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          pricing_library_item_id?: string
          production_template_id?: string | null
          profile_mode?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pricing_library_production_assignm_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: true
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_library_production_assignm_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: true
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "pricing_library_production_assignme_production_template_id_fkey"
            columns: ["production_template_id"]
            isOneToOne: false
            referencedRelation: "production_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_library_production_assignments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_source_types: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      pricing_taxonomy_backfill_changes: {
        Row: {
          applied_at: string
          classification_reason: string
          confidence: string
          new_item_group_id: string
          previous_group_source: string
          previous_item_group_id: string | null
          pricing_library_item_id: string
          recommended_category: string | null
          recommended_item_group: string | null
          recommended_subcategory: string | null
          reverted_at: string | null
          run_id: string
        }
        Insert: {
          applied_at?: string
          classification_reason: string
          confidence: string
          new_item_group_id: string
          previous_group_source: string
          previous_item_group_id?: string | null
          pricing_library_item_id: string
          recommended_category?: string | null
          recommended_item_group?: string | null
          recommended_subcategory?: string | null
          reverted_at?: string | null
          run_id: string
        }
        Update: {
          applied_at?: string
          classification_reason?: string
          confidence?: string
          new_item_group_id?: string
          previous_group_source?: string
          previous_item_group_id?: string | null
          pricing_library_item_id?: string
          recommended_category?: string | null
          recommended_item_group?: string | null
          recommended_subcategory?: string | null
          reverted_at?: string | null
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_taxonomy_backfill_changes_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_taxonomy_backfill_changes_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: false
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "pricing_taxonomy_backfill_changes_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "pricing_taxonomy_backfill_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_taxonomy_backfill_runs: {
        Row: {
          applied_count: number
          created_nodes_count: number
          deterministic_count: number
          finished_at: string | null
          high_confidence_count: number
          id: string
          metadata: Json
          run_label: string | null
          started_at: string
        }
        Insert: {
          applied_count?: number
          created_nodes_count?: number
          deterministic_count?: number
          finished_at?: string | null
          high_confidence_count?: number
          id?: string
          metadata?: Json
          run_label?: string | null
          started_at?: string
        }
        Update: {
          applied_count?: number
          created_nodes_count?: number
          deterministic_count?: number
          finished_at?: string | null
          high_confidence_count?: number
          id?: string
          metadata?: Json
          run_label?: string | null
          started_at?: string
        }
        Relationships: []
      }
      pricing_taxonomy_categories: {
        Row: {
          archived: boolean
          created_at: string
          estimate_type: string | null
          id: string
          name: string
          normalized_name: string
          updated_at: string
        }
        Insert: {
          archived?: boolean
          created_at?: string
          estimate_type?: string | null
          id?: string
          name: string
          normalized_name: string
          updated_at?: string
        }
        Update: {
          archived?: boolean
          created_at?: string
          estimate_type?: string | null
          id?: string
          name?: string
          normalized_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      pricing_taxonomy_item_group_assignments: {
        Row: {
          assigned_at: string
          item_group_id: string
          pricing_library_item_id: string
          updated_at: string
        }
        Insert: {
          assigned_at?: string
          item_group_id: string
          pricing_library_item_id: string
          updated_at?: string
        }
        Update: {
          assigned_at?: string
          item_group_id?: string
          pricing_library_item_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_taxonomy_item_group_assign_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: true
            referencedRelation: "estimate_labor_unit_defaults"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_taxonomy_item_group_assign_pricing_library_item_id_fkey"
            columns: ["pricing_library_item_id"]
            isOneToOne: true
            referencedRelation: "pricing_library_classification_overlay_v1"
            referencedColumns: ["pricing_library_item_id"]
          },
          {
            foreignKeyName: "pricing_taxonomy_item_group_assignments_item_group_id_fkey"
            columns: ["item_group_id"]
            isOneToOne: false
            referencedRelation: "pricing_taxonomy_item_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_taxonomy_item_groups: {
        Row: {
          archived: boolean
          created_at: string
          id: string
          name: string
          normalized_name: string
          subcategory_id: string
          updated_at: string
        }
        Insert: {
          archived?: boolean
          created_at?: string
          id?: string
          name: string
          normalized_name: string
          subcategory_id: string
          updated_at?: string
        }
        Update: {
          archived?: boolean
          created_at?: string
          id?: string
          name?: string
          normalized_name?: string
          subcategory_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_taxonomy_item_groups_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "pricing_taxonomy_subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_taxonomy_subcategories: {
        Row: {
          archived: boolean
          category_id: string
          created_at: string
          id: string
          name: string
          normalized_name: string
          updated_at: string
        }
        Insert: {
          archived?: boolean
          category_id: string
          created_at?: string
          id?: string
          name: string
          normalized_name: string
          updated_at?: string
        }
        Update: {
          archived?: boolean
          category_id?: string
          created_at?: string
          id?: string
          name?: string
          normalized_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_taxonomy_subcategories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "pricing_taxonomy_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      production_data_sources: {
        Row: {
          active: boolean
          company_id: string | null
          created_at: string
          description: string | null
          id: string
          is_internal: boolean
          normalized_source_name: string | null
          source_license: string | null
          source_name: string
          source_type: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_internal?: boolean
          normalized_source_name?: string | null
          source_license?: string | null
          source_name: string
          source_type: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_internal?: boolean
          normalized_source_name?: string | null
          source_license?: string | null
          source_name?: string
          source_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      production_source_comparison_history: {
        Row: {
          compared_at: string
          compared_by: string | null
          created_at: string
          id: string
          source_a_id: string
          source_a_version_id: string
          source_b_id: string
          source_b_version_id: string
          template_a_id: string | null
          template_b_id: string | null
        }
        Insert: {
          compared_at?: string
          compared_by?: string | null
          created_at?: string
          id?: string
          source_a_id: string
          source_a_version_id: string
          source_b_id: string
          source_b_version_id: string
          template_a_id?: string | null
          template_b_id?: string | null
        }
        Update: {
          compared_at?: string
          compared_by?: string | null
          created_at?: string
          id?: string
          source_a_id?: string
          source_a_version_id?: string
          source_b_id?: string
          source_b_version_id?: string
          template_a_id?: string | null
          template_b_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "production_source_comparison_history_source_a_id_fkey"
            columns: ["source_a_id"]
            isOneToOne: false
            referencedRelation: "production_data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_source_comparison_history_source_a_match_fkey"
            columns: ["source_a_id", "source_a_version_id"]
            isOneToOne: false
            referencedRelation: "production_source_versions"
            referencedColumns: ["source_id", "id"]
          },
          {
            foreignKeyName: "production_source_comparison_history_source_a_version_id_fkey"
            columns: ["source_a_version_id"]
            isOneToOne: false
            referencedRelation: "production_source_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_source_comparison_history_source_b_id_fkey"
            columns: ["source_b_id"]
            isOneToOne: false
            referencedRelation: "production_data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_source_comparison_history_source_b_match_fkey"
            columns: ["source_b_id", "source_b_version_id"]
            isOneToOne: false
            referencedRelation: "production_source_versions"
            referencedColumns: ["source_id", "id"]
          },
          {
            foreignKeyName: "production_source_comparison_history_source_b_version_id_fkey"
            columns: ["source_b_version_id"]
            isOneToOne: false
            referencedRelation: "production_source_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_source_comparison_history_template_a_id_fkey"
            columns: ["template_a_id"]
            isOneToOne: false
            referencedRelation: "production_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_source_comparison_history_template_b_id_fkey"
            columns: ["template_b_id"]
            isOneToOne: false
            referencedRelation: "production_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      production_source_versions: {
        Row: {
          active: boolean
          created_at: string
          edition_year: number | null
          effective_date: string | null
          expiration_date: string | null
          external_version_reference: string | null
          id: string
          imported_at: string | null
          normalized_version_name: string | null
          source_id: string
          updated_at: string
          version_name: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          edition_year?: number | null
          effective_date?: string | null
          expiration_date?: string | null
          external_version_reference?: string | null
          id?: string
          imported_at?: string | null
          normalized_version_name?: string | null
          source_id: string
          updated_at?: string
          version_name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          edition_year?: number | null
          effective_date?: string | null
          expiration_date?: string | null
          external_version_reference?: string | null
          id?: string
          imported_at?: string | null
          normalized_version_name?: string | null
          source_id?: string
          updated_at?: string
          version_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_source_versions_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "production_data_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      production_template_equipment: {
        Row: {
          created_at: string
          equipment_hours: number
          equipment_name: string
          equipment_quantity: number
          id: string
          role: string
          sort_order: number
          template_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          equipment_hours?: number
          equipment_name: string
          equipment_quantity?: number
          id?: string
          role?: string
          sort_order?: number
          template_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          equipment_hours?: number
          equipment_name?: string
          equipment_quantity?: number
          id?: string
          role?: string
          sort_order?: number
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_template_equipment_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "production_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      production_templates: {
        Row: {
          active: boolean
          category: string
          cleanup_time_minutes: number
          created_at: string
          created_by: string | null
          crew_size: number
          difficulty: number
          estimate_type: string
          estimated_labor_hours: number
          external_record_id: string | null
          favorite: boolean
          id: string
          imported_at: string | null
          material_yield: number
          name: string
          normalized_name: string | null
          notes: string | null
          packaging_unit: string | null
          production_quantity: number
          production_review_status: string
          production_reviewed_at: string | null
          production_reviewed_by: string | null
          production_unit: string
          season: string | null
          setup_time_minutes: number
          source_id: string | null
          source_reference: string | null
          source_version_id: string | null
          status: string
          updated_at: string
          updated_by: string | null
          waste_factor_percent: number
          weather_sensitive: boolean
          work_environment: string
        }
        Insert: {
          active?: boolean
          category: string
          cleanup_time_minutes?: number
          created_at?: string
          created_by?: string | null
          crew_size?: number
          difficulty?: number
          estimate_type: string
          estimated_labor_hours?: number
          external_record_id?: string | null
          favorite?: boolean
          id?: string
          imported_at?: string | null
          material_yield?: number
          name: string
          normalized_name?: string | null
          notes?: string | null
          packaging_unit?: string | null
          production_quantity?: number
          production_review_status?: string
          production_reviewed_at?: string | null
          production_reviewed_by?: string | null
          production_unit: string
          season?: string | null
          setup_time_minutes?: number
          source_id?: string | null
          source_reference?: string | null
          source_version_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          waste_factor_percent?: number
          weather_sensitive?: boolean
          work_environment?: string
        }
        Update: {
          active?: boolean
          category?: string
          cleanup_time_minutes?: number
          created_at?: string
          created_by?: string | null
          crew_size?: number
          difficulty?: number
          estimate_type?: string
          estimated_labor_hours?: number
          external_record_id?: string | null
          favorite?: boolean
          id?: string
          imported_at?: string | null
          material_yield?: number
          name?: string
          normalized_name?: string | null
          notes?: string | null
          packaging_unit?: string | null
          production_quantity?: number
          production_review_status?: string
          production_reviewed_at?: string | null
          production_reviewed_by?: string | null
          production_unit?: string
          season?: string | null
          setup_time_minutes?: number
          source_id?: string | null
          source_reference?: string | null
          source_version_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          waste_factor_percent?: number
          weather_sensitive?: boolean
          work_environment?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_templates_production_reviewed_by_fkey"
            columns: ["production_reviewed_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_templates_production_unit_fkey"
            columns: ["production_unit"]
            isOneToOne: false
            referencedRelation: "production_units"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "production_templates_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "production_data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_templates_source_version_id_fkey"
            columns: ["source_version_id"]
            isOneToOne: false
            referencedRelation: "production_source_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_templates_source_version_matches_source_fkey"
            columns: ["source_id", "source_version_id"]
            isOneToOne: false
            referencedRelation: "production_source_versions"
            referencedColumns: ["source_id", "id"]
          },
          {
            foreignKeyName: "production_templates_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      production_units: {
        Row: {
          active: boolean
          code: string
          created_at: string
          label: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          label: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          label?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          category: string | null
          created_at: string | null
          id: string
          manufacturer: string | null
          notes: string | null
          product_name: string
          product_number: string | null
          sell_price: number | null
          subcategory: string | null
          unit_cost: number | null
          unit_of_measure: string | null
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          id?: string
          manufacturer?: string | null
          notes?: string | null
          product_name: string
          product_number?: string | null
          sell_price?: number | null
          subcategory?: string | null
          unit_cost?: number | null
          unit_of_measure?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          id?: string
          manufacturer?: string | null
          notes?: string | null
          product_name?: string
          product_number?: string | null
          sell_price?: number | null
          subcategory?: string | null
          unit_cost?: number | null
          unit_of_measure?: string | null
        }
        Relationships: []
      }
      properties: {
        Row: {
          address: string | null
          billing_address: string | null
          city: string | null
          created_at: string | null
          customer_id: string | null
          gate_code: string | null
          gps_latitude: number | null
          gps_longitude: number | null
          id: string
          irrigation: boolean
          lot_size: string | null
          notes: string | null
          property_name: string | null
          property_type: string
          service_address: string | null
          state: string | null
          turf_area: string | null
          updated_at: string
          zip_code: string | null
        }
        Insert: {
          address?: string | null
          billing_address?: string | null
          city?: string | null
          created_at?: string | null
          customer_id?: string | null
          gate_code?: string | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string
          irrigation?: boolean
          lot_size?: string | null
          notes?: string | null
          property_name?: string | null
          property_type?: string
          service_address?: string | null
          state?: string | null
          turf_area?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Update: {
          address?: string | null
          billing_address?: string | null
          city?: string | null
          created_at?: string | null
          customer_id?: string | null
          gate_code?: string | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string
          irrigation?: boolean
          lot_size?: string | null
          notes?: string | null
          property_name?: string | null
          property_type?: string
          service_address?: string | null
          state?: string | null
          turf_area?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "properties_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      route_day_employees: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          role: string
          route_day_id: string
        }
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          role?: string
          route_day_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          role?: string
          route_day_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_day_employees_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_day_employees_route_day_id_fkey"
            columns: ["route_day_id"]
            isOneToOne: false
            referencedRelation: "route_days"
            referencedColumns: ["id"]
          },
        ]
      }
      route_day_jobs: {
        Row: {
          created_at: string
          id: string
          job_id: string
          route_day_id: string
          stop_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          job_id: string
          route_day_id: string
          stop_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          job_id?: string
          route_day_id?: string
          stop_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "route_day_jobs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_day_jobs_route_day_id_fkey"
            columns: ["route_day_id"]
            isOneToOne: false
            referencedRelation: "route_days"
            referencedColumns: ["id"]
          },
        ]
      }
      route_days: {
        Row: {
          created_at: string
          day_of_week: string
          id: string
          notes: string | null
          route_id: string
          start_time: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          day_of_week: string
          id?: string
          notes?: string | null
          route_id: string
          start_time?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          day_of_week?: string
          id?: string
          notes?: string | null
          route_id?: string
          start_time?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_days_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      route_occurrence_employees: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          occurrence_id: string
          role: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          occurrence_id: string
          role: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          occurrence_id?: string
          role?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_occurrence_employees_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrence_employees_occurrence_id_fkey"
            columns: ["occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
        ]
      }
      route_occurrence_job_completions: {
        Row: {
          completed: boolean
          completed_at: string | null
          completed_by_employee_id: string | null
          created_at: string
          id: string
          job_id: string
          notes: string | null
          occurrence_id: string
          updated_at: string
        }
        Insert: {
          completed?: boolean
          completed_at?: string | null
          completed_by_employee_id?: string | null
          created_at?: string
          id?: string
          job_id: string
          notes?: string | null
          occurrence_id: string
          updated_at?: string
        }
        Update: {
          completed?: boolean
          completed_at?: string | null
          completed_by_employee_id?: string | null
          created_at?: string
          id?: string
          job_id?: string
          notes?: string | null
          occurrence_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_occurrence_job_completions_completed_by_employee_id_fkey"
            columns: ["completed_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrence_job_completions_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrence_job_completions_occurrence_id_fkey"
            columns: ["occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
        ]
      }
      route_occurrence_jobs: {
        Row: {
          created_at: string
          id: string
          job_id: string
          occurrence_id: string
          stop_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          job_id: string
          occurrence_id: string
          stop_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          job_id?: string
          occurrence_id?: string
          stop_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_occurrence_jobs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrence_jobs_occurrence_id_fkey"
            columns: ["occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
        ]
      }
      route_occurrence_stops: {
        Row: {
          carried_over_from_occurrence_id: string | null
          carried_over_from_stop_id: string | null
          completed_at: string | null
          completed_by_employee_id: string | null
          completion_state: string
          created_at: string
          id: string
          is_carried_over: boolean
          job_id: string
          notes: string | null
          occurrence_id: string
          service_date: string | null
          site_clock_in_at: string | null
          site_clock_out_at: string | null
          status: string
          stop_order: number
          updated_at: string
        }
        Insert: {
          carried_over_from_occurrence_id?: string | null
          carried_over_from_stop_id?: string | null
          completed_at?: string | null
          completed_by_employee_id?: string | null
          completion_state?: string
          created_at?: string
          id?: string
          is_carried_over?: boolean
          job_id: string
          notes?: string | null
          occurrence_id: string
          service_date?: string | null
          site_clock_in_at?: string | null
          site_clock_out_at?: string | null
          status?: string
          stop_order?: number
          updated_at?: string
        }
        Update: {
          carried_over_from_occurrence_id?: string | null
          carried_over_from_stop_id?: string | null
          completed_at?: string | null
          completed_by_employee_id?: string | null
          completion_state?: string
          created_at?: string
          id?: string
          is_carried_over?: boolean
          job_id?: string
          notes?: string | null
          occurrence_id?: string
          service_date?: string | null
          site_clock_in_at?: string | null
          site_clock_out_at?: string | null
          status?: string
          stop_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_occurrence_stops_carried_over_from_occurrence_id_fkey"
            columns: ["carried_over_from_occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrence_stops_carried_over_from_stop_id_fkey"
            columns: ["carried_over_from_stop_id"]
            isOneToOne: false
            referencedRelation: "route_occurrence_stops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrence_stops_completed_by_employee_id_fkey"
            columns: ["completed_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrence_stops_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrence_stops_occurrence_id_fkey"
            columns: ["occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
        ]
      }
      route_occurrences: {
        Row: {
          carryover_source_occurrence_id: string | null
          carryover_source_stop_id: string | null
          created_at: string
          id: string
          is_cancelled: boolean
          is_skipped: boolean
          notes: string | null
          occurrence_date: string | null
          occurrence_label: string | null
          occurrence_type: string
          route_id: string
          route_type: string | null
          route_week_id: string | null
          source_occurrence_id: string | null
          source_stop_id: string | null
          start_time: string | null
          status: string
          template_id: string | null
          updated_at: string
        }
        Insert: {
          carryover_source_occurrence_id?: string | null
          carryover_source_stop_id?: string | null
          created_at?: string
          id?: string
          is_cancelled?: boolean
          is_skipped?: boolean
          notes?: string | null
          occurrence_date?: string | null
          occurrence_label?: string | null
          occurrence_type?: string
          route_id: string
          route_type?: string | null
          route_week_id?: string | null
          source_occurrence_id?: string | null
          source_stop_id?: string | null
          start_time?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          carryover_source_occurrence_id?: string | null
          carryover_source_stop_id?: string | null
          created_at?: string
          id?: string
          is_cancelled?: boolean
          is_skipped?: boolean
          notes?: string | null
          occurrence_date?: string | null
          occurrence_label?: string | null
          occurrence_type?: string
          route_id?: string
          route_type?: string | null
          route_week_id?: string | null
          source_occurrence_id?: string | null
          source_stop_id?: string | null
          start_time?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_occurrences_carryover_source_occurrence_id_fkey"
            columns: ["carryover_source_occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrences_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrences_route_week_id_fkey"
            columns: ["route_week_id"]
            isOneToOne: false
            referencedRelation: "route_weeks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrences_source_occurrence_id_fkey"
            columns: ["source_occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrences_source_stop_id_fkey"
            columns: ["source_stop_id"]
            isOneToOne: false
            referencedRelation: "route_occurrence_stops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_occurrences_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "route_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      route_templates: {
        Row: {
          created_at: string
          default_start_time: string | null
          effective_end_date: string | null
          effective_start_date: string | null
          id: string
          notes: string | null
          recurrence_enabled: boolean
          route_id: string
          route_type: string
          selected_weekdays: string[]
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_start_time?: string | null
          effective_end_date?: string | null
          effective_start_date?: string | null
          id?: string
          notes?: string | null
          recurrence_enabled?: boolean
          route_id: string
          route_type?: string
          selected_weekdays?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_start_time?: string | null
          effective_end_date?: string | null
          effective_start_date?: string | null
          id?: string
          notes?: string | null
          recurrence_enabled?: boolean
          route_id?: string
          route_type?: string
          selected_weekdays?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_templates_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: true
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      route_weeks: {
        Row: {
          carry_unfinished_work_into_next_week: boolean
          closed_at: string | null
          created_at: string
          id: string
          route_id: string
          status: string
          updated_at: string
          week_end_date: string
          week_start_date: string
        }
        Insert: {
          carry_unfinished_work_into_next_week?: boolean
          closed_at?: string | null
          created_at?: string
          id?: string
          route_id: string
          status?: string
          updated_at?: string
          week_end_date: string
          week_start_date: string
        }
        Update: {
          carry_unfinished_work_into_next_week?: boolean
          closed_at?: string | null
          created_at?: string
          id?: string
          route_id?: string
          status?: string
          updated_at?: string
          week_end_date?: string
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_weeks_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      routes: {
        Row: {
          active: boolean
          carry_unfinished_work_into_next_week: boolean
          created_at: string
          description: string | null
          id: string
          route_name: string
          route_type: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          carry_unfinished_work_into_next_week?: boolean
          created_at?: string
          description?: string | null
          id?: string
          route_name: string
          route_type?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          carry_unfinished_work_into_next_week?: boolean
          created_at?: string
          description?: string | null
          id?: string
          route_name?: string
          route_type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      snow_event_billing_windows: {
        Row: {
          created_at: string
          generated_report_id: string | null
          id: string
          snow_event_id: string
          updated_at: string
          window_end: string
          window_start: string
        }
        Insert: {
          created_at?: string
          generated_report_id?: string | null
          id?: string
          snow_event_id: string
          updated_at?: string
          window_end: string
          window_start: string
        }
        Update: {
          created_at?: string
          generated_report_id?: string | null
          id?: string
          snow_event_id?: string
          updated_at?: string
          window_end?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "snow_event_billing_windows_generated_report_id_fkey"
            columns: ["generated_report_id"]
            isOneToOne: false
            referencedRelation: "billing_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_event_billing_windows_snow_event_id_fkey"
            columns: ["snow_event_id"]
            isOneToOne: false
            referencedRelation: "snow_events"
            referencedColumns: ["id"]
          },
        ]
      }
      snow_event_round_employees: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          role: string
          round_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          role: string
          round_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          role?: string
          round_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "snow_event_round_employees_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_event_round_employees_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "snow_event_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      snow_event_round_job_completions: {
        Row: {
          completed: boolean
          completed_at: string | null
          completed_by_employee_id: string | null
          created_at: string
          id: string
          job_id: string
          notes: string | null
          round_id: string
          updated_at: string
        }
        Insert: {
          completed?: boolean
          completed_at?: string | null
          completed_by_employee_id?: string | null
          created_at?: string
          id?: string
          job_id: string
          notes?: string | null
          round_id: string
          updated_at?: string
        }
        Update: {
          completed?: boolean
          completed_at?: string | null
          completed_by_employee_id?: string | null
          created_at?: string
          id?: string
          job_id?: string
          notes?: string | null
          round_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "snow_event_round_job_completions_completed_by_employee_id_fkey"
            columns: ["completed_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_event_round_job_completions_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_event_round_job_completions_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "snow_event_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      snow_event_round_jobs: {
        Row: {
          created_at: string
          id: string
          job_id: string
          round_id: string
          stop_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          job_id: string
          round_id: string
          stop_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          job_id?: string
          round_id?: string
          stop_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "snow_event_round_jobs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_event_round_jobs_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "snow_event_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      snow_event_round_stops: {
        Row: {
          completed_at: string | null
          completed_by_employee_id: string | null
          completion_state: string
          copied_from_round_stop_id: string | null
          created_at: string
          id: string
          is_copied_from_previous_round: boolean
          job_id: string
          notes: string | null
          round_id: string
          service_date: string | null
          site_clock_in_at: string | null
          site_clock_out_at: string | null
          status: string
          stop_order: number
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          completed_by_employee_id?: string | null
          completion_state?: string
          copied_from_round_stop_id?: string | null
          created_at?: string
          id?: string
          is_copied_from_previous_round?: boolean
          job_id: string
          notes?: string | null
          round_id: string
          service_date?: string | null
          site_clock_in_at?: string | null
          site_clock_out_at?: string | null
          status?: string
          stop_order?: number
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          completed_by_employee_id?: string | null
          completion_state?: string
          copied_from_round_stop_id?: string | null
          created_at?: string
          id?: string
          is_copied_from_previous_round?: boolean
          job_id?: string
          notes?: string | null
          round_id?: string
          service_date?: string | null
          site_clock_in_at?: string | null
          site_clock_out_at?: string | null
          status?: string
          stop_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "snow_event_round_stops_completed_by_employee_id_fkey"
            columns: ["completed_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_event_round_stops_copied_from_round_stop_id_fkey"
            columns: ["copied_from_round_stop_id"]
            isOneToOne: false
            referencedRelation: "snow_event_round_stops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_event_round_stops_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_event_round_stops_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "snow_event_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      snow_event_rounds: {
        Row: {
          actual_completion_time: string | null
          actual_start_time: string | null
          created_at: string
          id: string
          notes: string | null
          planned_start_time: string | null
          round_name: string
          round_number: number
          snow_event_id: string
          status: string
          updated_at: string
        }
        Insert: {
          actual_completion_time?: string | null
          actual_start_time?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          planned_start_time?: string | null
          round_name: string
          round_number: number
          snow_event_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          actual_completion_time?: string | null
          actual_start_time?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          planned_start_time?: string | null
          round_name?: string
          round_number?: number
          snow_event_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "snow_event_rounds_snow_event_id_fkey"
            columns: ["snow_event_id"]
            isOneToOne: false
            referencedRelation: "snow_events"
            referencedColumns: ["id"]
          },
        ]
      }
      snow_events: {
        Row: {
          created_at: string
          event_date: string
          event_name: string
          id: string
          notes: string | null
          route_id: string
          status: string
          template_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          event_date: string
          event_name: string
          id?: string
          notes?: string | null
          route_id: string
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          event_date?: string
          event_name?: string
          id?: string
          notes?: string | null
          route_id?: string
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "snow_events_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_events_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "route_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      snow_site_visits: {
        Row: {
          completed_at: string
          created_at: string
          employee_id: string | null
          id: string
          job_id: string
          notes: string | null
          photo_urls: string[]
          round_id: string | null
          round_stop_id: string | null
          route_id: string
          site_clock_in_at: string | null
          site_clock_out_at: string | null
          snow_event_id: string | null
          updated_at: string
          visit_number: number
        }
        Insert: {
          completed_at?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          job_id: string
          notes?: string | null
          photo_urls?: string[]
          round_id?: string | null
          round_stop_id?: string | null
          route_id: string
          site_clock_in_at?: string | null
          site_clock_out_at?: string | null
          snow_event_id?: string | null
          updated_at?: string
          visit_number: number
        }
        Update: {
          completed_at?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          job_id?: string
          notes?: string | null
          photo_urls?: string[]
          round_id?: string | null
          round_stop_id?: string | null
          route_id?: string
          site_clock_in_at?: string | null
          site_clock_out_at?: string | null
          snow_event_id?: string | null
          updated_at?: string
          visit_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "snow_site_visits_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_site_visits_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_site_visits_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "snow_event_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_site_visits_round_stop_id_fkey"
            columns: ["round_stop_id"]
            isOneToOne: false
            referencedRelation: "snow_event_round_stops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_site_visits_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snow_site_visits_snow_event_id_fkey"
            columns: ["snow_event_id"]
            isOneToOne: false
            referencedRelation: "snow_events"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          account_number: string | null
          category: string | null
          contact_name: string | null
          created_at: string | null
          email: string | null
          id: string
          notes: string | null
          phone: string | null
          supplier_name: string
          website: string | null
        }
        Insert: {
          account_number?: string | null
          category?: string | null
          contact_name?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          notes?: string | null
          phone?: string | null
          supplier_name: string
          website?: string | null
        }
        Update: {
          account_number?: string | null
          category?: string | null
          contact_name?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          notes?: string | null
          phone?: string | null
          supplier_name?: string
          website?: string | null
        }
        Relationships: []
      }
      workflow_settings: {
        Row: {
          carry_unfinished_work_into_next_week: boolean
          company_timezone: string
          created_at: string
          id: string
          snow_billing_cycle_start_time: string
          updated_at: string
          weekly_reset_day: string
          weekly_reset_time: string
        }
        Insert: {
          carry_unfinished_work_into_next_week?: boolean
          company_timezone?: string
          created_at?: string
          id?: string
          snow_billing_cycle_start_time?: string
          updated_at?: string
          weekly_reset_day?: string
          weekly_reset_time?: string
        }
        Update: {
          carry_unfinished_work_into_next_week?: boolean
          company_timezone?: string
          created_at?: string
          id?: string
          snow_billing_cycle_start_time?: string
          updated_at?: string
          weekly_reset_day?: string
          weekly_reset_time?: string
        }
        Relationships: []
      }
    }
    Views: {
      pricing_library_classification_overlay_v1: {
        Row: {
          active: boolean | null
          assignment_run_id: string | null
          assignment_run_label: string | null
          classification_confidence: string | null
          classification_method: string | null
          classified_at: string | null
          cost_per_uom: number | null
          description: string | null
          estimate_type: string | null
          existing_taxonomy_item_group_id: string | null
          group_source_derived: string | null
          item_code: string | null
          legacy_service: string | null
          manufacturer: string | null
          price_per_uom: number | null
          pricing_library_item_id: string | null
          pricing_status: string | null
          primary_discipline_code: string | null
          primary_discipline_id: string | null
          primary_discipline_name: string | null
          primary_item_type_code: string | null
          primary_item_type_id: string | null
          primary_item_type_name: string | null
          source_type_summary: string | null
          specification: string | null
          supplier: string | null
          taxonomy_category_name: string | null
          taxonomy_item_group_name: string | null
          taxonomy_subcategory_name: string | null
          unit: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pricing_item_classification_primary_discipline_id_fkey"
            columns: ["primary_discipline_id"]
            isOneToOne: false
            referencedRelation: "pricing_disciplines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_item_classification_primary_item_type_id_fkey"
            columns: ["primary_item_type_id"]
            isOneToOne: false
            referencedRelation: "pricing_item_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_taxonomy_item_group_assignments_item_group_id_fkey"
            columns: ["existing_taxonomy_item_group_id"]
            isOneToOne: false
            referencedRelation: "pricing_taxonomy_item_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      production_template_usage_counts: {
        Row: {
          last_assigned_at: string | null
          template_id: string | null
          usage_count: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pricing_library_production_assignme_production_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "production_templates"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      app_jwt_role: { Args: never; Returns: string }
      apply_phase1_pricing_item_classification: {
        Args: { p_confidence_buckets?: string[]; p_run_label: string }
        Returns: {
          candidate_count: number
          conflicted_count: number
          failed_count: number
          inserted_count: number
          inspected_count: number
          reused_count: number
          run_id: string
          secondary_inserted_count: number
          skipped_count: number
          source_inserted_count: number
        }[]
      }
      apply_pricing_taxonomy_backfill:
        | {
            Args: { p_run_label?: string }
            Returns: {
              ambiguous_count: number
              applied_count: number
              cannot_classify_count: number
              created_nodes_count: number
              deterministic_count: number
              high_confidence_count: number
              inspected_count: number
              run_id: string
            }[]
          }
        | {
            Args: { p_confidence_buckets: string[]; p_run_label: string }
            Returns: {
              ambiguous_count: number
              applied_count: number
              cannot_classify_count: number
              created_nodes_count: number
              deterministic_count: number
              high_confidence_count: number
              inspected_count: number
              run_id: string
            }[]
          }
      apply_template_to_estimate: {
        Args: { p_estimate_id: string; p_mode?: string; p_template_id: string }
        Returns: {
          inserted_items: number
          inserted_sections: number
          skipped_linked_items: number
        }[]
      }
      assign_pricing_item_custom_production_profile: {
        Args: {
          p_cleanup_time_minutes?: number
          p_crew_size?: number
          p_difficulty?: number
          p_equipment_hours?: number
          p_equipment_quantity?: number
          p_estimated_labor_hours?: number
          p_material_yield?: number
          p_notes?: string
          p_packaging_unit?: string
          p_pricing_library_item_id: string
          p_primary_equipment?: string
          p_production_quantity?: number
          p_production_review_status?: string
          p_production_unit?: string
          p_profile_name?: string
          p_season?: string
          p_secondary_equipment?: string
          p_setup_time_minutes?: number
          p_template_source_id?: string
          p_waste_factor_percent?: number
          p_weather_sensitive?: boolean
          p_work_environment?: string
        }
        Returns: undefined
      }
      assign_pricing_item_production_template: {
        Args: {
          p_pricing_library_item_id: string
          p_production_template_id: string
          p_replace_custom_profile?: boolean
        }
        Returns: undefined
      }
      assign_pricing_item_to_taxonomy_group: {
        Args: { p_item_group_id: string; p_pricing_library_item_id: string }
        Returns: undefined
      }
      bulk_update_pricing_labor_hours: {
        Args: {
          p_active_filter?: string
          p_change_reason?: string
          p_confirm_mixed?: boolean
          p_estimate_type?: string
          p_group_keys?: string[]
          p_item_filter?: string
          p_operation?: string
          p_size_filter?: string
          p_unit_filter?: string
          p_value?: number
        }
        Returns: {
          affected_count: number
          batch_id: string
          mixed_group_count: number
          new_max: number
          new_min: number
          previous_max: number
          previous_min: number
        }[]
      }
      bulk_update_pricing_labor_hours_v2: {
        Args: {
          p_active_filter?: string
          p_change_reason?: string
          p_confirm_mixed?: boolean
          p_estimate_type?: string
          p_group_keys?: string[]
          p_item_filter?: string
          p_operation?: string
          p_size_filter?: string
          p_unit_filter?: string
          p_value?: number
        }
        Returns: {
          affected_count: number
          batch_id: string
          mixed_group_count: number
          new_max: number
          new_min: number
          previous_max: number
          previous_min: number
        }[]
      }
      canonical_backfill_taxonomy_name: {
        Args: { role: string; value: string }
        Returns: string
      }
      close_snow_event: {
        Args: { p_snow_event_id: string }
        Returns: {
          closed_round_count: number
          route_id: string
          snow_event_id: string
        }[]
      }
      complete_snow_site_visit: {
        Args: {
          p_completed_at?: string
          p_employee_id: string
          p_notes?: string
          p_photo_urls?: string[]
          p_round_stop_id: string
          p_site_clock_in_at?: string
          p_site_clock_out_at?: string
        }
        Returns: {
          completed_at: string
          employee_id: string
          job_id: string
          round_id: string
          round_stop_id: string
          route_id: string
          snow_event_id: string
          visit_id: string
          visit_number: number
        }[]
      }
      convert_estimate_to_job: {
        Args: { p_estimate_id: string }
        Returns: {
          already_converted: boolean
          job_id: string
        }[]
      }
      create_estimate_from_template: {
        Args: {
          p_customer_id: string
          p_estimate_date?: string
          p_estimate_name?: string
          p_property_id?: string
          p_template_id: string
          p_valid_until?: string
        }
        Returns: {
          new_estimate_id: string
          skipped_linked_items: number
        }[]
      }
      create_estimate_template: {
        Args: {
          p_description?: string
          p_estimate_type: string
          p_template_name: string
        }
        Returns: string
      }
      create_invoice_from_job: {
        Args: { p_job_id: string }
        Returns: {
          already_invoiced: boolean
          invoice_id: string
        }[]
      }
      create_invoices_from_billing_report: {
        Args: { p_report_id: string }
        Returns: {
          invoice_id: string
        }[]
      }
      create_plant_and_sync_pricing_library_item: {
        Args: {
          p_actor?: string
          p_botanical_name: string
          p_category: string
          p_common_name: string
          p_container_size: string
          p_notes: string
          p_sell_price: number
          p_source?: string
          p_unit_cost: number
        }
        Returns: Json
      }
      deactivate_orphaned_plant_pricing_items: { Args: never; Returns: number }
      default_production_provenance_ids: {
        Args: never
        Returns: {
          source_id: string
          source_version_id: string
        }[]
      }
      delete_estimate_protected: {
        Args: { p_archive_if_blocked?: boolean; p_estimate_id: string }
        Returns: {
          action: string
          message: string
        }[]
      }
      duplicate_estimate_template: {
        Args: { p_new_name?: string; p_template_id: string }
        Returns: string
      }
      ensure_backfill_taxonomy_path: {
        Args: {
          p_category: string
          p_estimate_type: string
          p_item_group: string
          p_subcategory: string
        }
        Returns: string
      }
      ensure_plant_taxonomy_item_group: {
        Args: { p_category: string; p_estimate_type: string }
        Returns: string
      }
      estimate_can_manage_dangerous_actions: { Args: never; Returns: boolean }
      estimate_can_view_internal_costs: { Args: never; Returns: boolean }
      estimate_templates_access_allowed: { Args: never; Returns: boolean }
      finalize_route_week: { Args: { p_week_id: string }; Returns: string }
      format_pricing_item_code: {
        Args: { p_number: number; p_prefix: string }
        Returns: string
      }
      generate_monthly_maintenance_billing_report: {
        Args: { p_month: string }
        Returns: string
      }
      generate_route_week: {
        Args: { p_route_id: string; p_week_start_date: string }
        Returns: string
      }
      generate_snow_billing_report: {
        Args: {
          p_route_id: string
          p_window_end: string
          p_window_start: string
        }
        Returns: string
      }
      get_estimate_customer_view: {
        Args: { p_estimate_id: string }
        Returns: {
          customer_name: string
          customer_notes: string
          description: string
          discount_amount: number
          estimate_date: string
          estimate_id: string
          estimate_name: string
          estimate_number: string
          estimate_type: string
          line_total: number
          property_name: string
          quantity: number
          section_name: string
          service: string
          sort_order: number
          specification: string
          status: string
          subtotal: number
          tax_amount: number
          terms_and_conditions: string
          total_price: number
          unit: string
          unit_price: number
          valid_until: string
        }[]
      }
      get_estimate_internal_totals: {
        Args: { p_estimate_id: string }
        Returns: {
          equipment_cost_total: number
          estimate_revenue: number
          estimated_cost_total: number
          gross_profit: number
          labor_cost_total: number
          margin_percent: number
          material_cost_total: number
        }[]
      }
      get_pricing_item_production_projection: {
        Args: { p_pricing_library_item_id: string; p_quantity?: number }
        Returns: {
          cleanup_time_minutes: number
          crew_size: number
          effective_material_quantity: number
          equipment_hours: number
          equipment_quantity: number
          estimated_labor_hours: number
          input_quantity: number
          labor_hours_per_unit: number
          material_yield: number
          notes: string
          packaging_unit: string
          primary_equipment: string
          production_days: number
          production_quantity: number
          production_unit: string
          profile_mode: string
          required_crews: number
          season: string
          secondary_equipment: string
          setup_time_minutes: number
          template_id: string
          template_name: string
          total_equipment_hours: number
          waste_factor_percent: number
          weather_sensitive: boolean
          work_environment: string
        }[]
      }
      get_pricing_labor_hour_groups: {
        Args: {
          p_active_filter?: string
          p_estimate_type?: string
          p_item_filter?: string
          p_limit?: number
          p_size_filter?: string
          p_unit_filter?: string
        }
        Returns: {
          current_labor_hours_per_unit: number
          estimate_type: string
          group_key: string
          item: string
          last_updated: string
          matching_records: number
          max_labor_hours_per_unit: number
          min_labor_hours_per_unit: number
          mixed_values: boolean
          size: string
          unit: string
        }[]
      }
      insert_assembly_into_estimate: {
        Args: {
          p_assembly_id: string
          p_estimate_id: string
          p_section_name?: string
        }
        Returns: undefined
      }
      item_code_matches_query: {
        Args: { p_item_code: string; p_query: string }
        Returns: boolean
      }
      mark_pricing_library_item_used: {
        Args: { p_change_source?: string; p_item_id: string }
        Returns: undefined
      }
      next_invoice_number: { Args: never; Returns: string }
      next_pricing_item_code: { Args: { p_service: string }; Returns: string }
      normalize_pricing_taxonomy_name: {
        Args: { value: string }
        Returns: string
      }
      normalize_text: { Args: { p_value: string }; Returns: string }
      phase1_classification_item_manage_allowed: {
        Args: { p_pricing_library_item_id: string }
        Returns: boolean
      }
      phase1_classification_item_read_allowed: {
        Args: { p_pricing_library_item_id: string }
        Returns: boolean
      }
      phase1_classification_manage_allowed: { Args: never; Returns: boolean }
      phase1_classification_read_allowed: { Args: never; Returns: boolean }
      phase1_map_primary_discipline: {
        Args: {
          p_description: string
          p_estimate_type: string
          p_recommended_category: string
          p_service: string
        }
        Returns: string
      }
      phase1_map_primary_item_type: {
        Args: {
          p_description: string
          p_linked_plant_id: string
          p_linked_product_id: string
          p_recommended_category: string
          p_service: string
        }
        Returns: string
      }
      phase1_map_secondary_discipline: {
        Args: { p_primary_discipline: string; p_recommended_category: string }
        Returns: string
      }
      phase1_map_source_type: {
        Args: {
          p_current_group_source: string
          p_linked_plant_id: string
          p_linked_product_id: string
          p_workbook_import_source: string
        }
        Returns: string
      }
      preview_phase1_pricing_item_classification: {
        Args: never
        Returns: {
          classification_method: string
          classification_reason: string
          confidence_bucket: string
          current_group_source: string
          description: string
          estimate_type: string
          linked_plant_id: string
          linked_product_id: string
          pricing_library_item_id: string
          recommended_item_type: string
          recommended_primary_discipline: string
          recommended_secondary_discipline: string
          recommended_source_type: string
          service: string
          taxonomy_item_group_id: string
          workbook_import_source: string
        }[]
      }
      preview_phase1_pricing_item_classification_runs: {
        Args: never
        Returns: {
          candidate_count: number
          confidence_scope: string[]
          conflicted_count: number
          failed_count: number
          finished_at: string
          inserted_count: number
          inspected_count: number
          reused_count: number
          run_id: string
          run_label: string
          run_mode: string
          secondary_inserted_count: number
          skipped_count: number
          source_inserted_count: number
          started_at: string
        }[]
      }
      preview_phase1_pricing_item_classification_summary: {
        Args: never
        Returns: {
          deterministic_count: number
          inspected_count: number
          manual_review_count: number
          rule_based_review_count: number
          unknown_count: number
        }[]
      }
      preview_pricing_library_classification_overlay_v1: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          assignment_run_label: string
          classification_confidence: string
          description: string
          estimate_type: string
          group_source_derived: string
          legacy_service: string
          pricing_library_item_id: string
          primary_discipline_name: string
          primary_item_type_name: string
          source_type_summary: string
          taxonomy_category_name: string
          taxonomy_item_group_name: string
          taxonomy_subcategory_name: string
        }[]
      }
      preview_pricing_taxonomy_backfill: {
        Args: never
        Returns: {
          classification_bucket: string
          classification_reason: string
          confidence: string
          current_category: string
          current_group_source: string
          current_item_group: string
          current_service: string
          current_subcategory: string
          description: string
          linked_plant_id: string
          linked_product_id: string
          pricing_library_id: string
          recommended_category: string
          recommended_item_group: string
          recommended_subcategory: string
          supplier: string
          taxonomy_id_path: string
          workbook_import_source: string
        }[]
      }
      pricing_library_access_allowed: { Args: never; Returns: boolean }
      production_library_dashboard_summary: {
        Args: never
        Returns: {
          active_templates: number
          custom_profiles_needing_review: number
          favorite_templates: number
          inactive_templates: number
          items_using_custom_profiles: number
          items_using_templates: number
          items_without_production: number
          templates_needing_review: number
          total_templates: number
        }[]
      }
      recalculate_estimate_item_production: {
        Args: { p_estimate_item_id: string; p_quantity_override?: number }
        Returns: {
          estimate_item_id: string
          estimated_labor_hours: number
          labor_hours_per_unit: number
          production_days: number
          profile_mode: string
          required_crews: number
          template_name: string
          total_equipment_hours: number
        }[]
      }
      recalculate_estimate_totals: {
        Args: { p_estimate_id: string }
        Returns: undefined
      }
      record_invoice_payment: {
        Args: {
          p_amount: number
          p_invoice_id: string
          p_method: string
          p_notes?: string
          p_payment_date?: string
          p_reference?: string
        }
        Returns: {
          amount_paid: number
          balance_due: number
          billing_address: string | null
          created_at: string
          customer_email: string | null
          customer_id: string | null
          customer_name: string
          due_date: string
          id: string
          invoice_number: string
          issue_date: string
          job_id: string | null
          job_name: string | null
          job_number: string | null
          notes: string | null
          paid_at: string | null
          property_id: string | null
          property_name: string | null
          sent_at: string | null
          service_address: string | null
          status: string
          subtotal: number
          tax_amount: number
          tax_percent: number
          total: number
          updated_at: string
          viewed_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_plant_pricing_library_sync_event: {
        Args: {
          p_action: string
          p_actor: string
          p_created_record: boolean
          p_error?: string
          p_fields_synced: Json
          p_linked_record: boolean
          p_plant_id: string
          p_pricing_library_item_id: string
          p_skipped_duplicate: boolean
          p_source: string
        }
        Returns: undefined
      }
      record_snow_site_visit: {
        Args: {
          p_completed_at?: string
          p_employee_id?: string
          p_job_id: string
          p_notes?: string
          p_photo_urls?: string[]
          p_route_id: string
          p_site_clock_in_at?: string
          p_site_clock_out_at?: string
        }
        Returns: {
          completed_at: string
          employee_id: string
          job_id: string
          route_id: string
          visit_id: string
          visit_number: number
        }[]
      }
      repair_plant_pricing_library_links: {
        Args: { p_deactivate_orphans?: boolean }
        Returns: Json
      }
      resolve_plant_taxonomy_labels: {
        Args: { p_category: string }
        Returns: {
          category_name: string
          item_group_name: string
          subcategory_name: string
        }[]
      }
      resolve_pricing_item_code_prefix: {
        Args: { p_service: string }
        Returns: string
      }
      resolve_pricing_item_production_profile: {
        Args: { p_pricing_library_item_id: string }
        Returns: {
          cleanup_time_minutes: number
          crew_size: number
          difficulty: number
          equipment_hours: number
          equipment_quantity: number
          estimated_labor_hours: number
          material_yield: number
          notes: string
          packaging_unit: string
          primary_equipment: string
          production_quantity: number
          production_unit: string
          profile_mode: string
          season: string
          secondary_equipment: string
          setup_time_minutes: number
          template_id: string
          template_name: string
          waste_factor_percent: number
          weather_sensitive: boolean
          work_environment: string
        }[]
      }
      rollback_phase1_pricing_item_classification: {
        Args: { p_run_id: string }
        Returns: {
          deleted_change_count: number
          deleted_primary_count: number
          deleted_secondary_count: number
          deleted_source_count: number
          run_id: string
          run_label: string
        }[]
      }
      rollback_pricing_taxonomy_backfill: {
        Args: { p_run_id: string }
        Returns: {
          reverted_count: number
          run_id: string
        }[]
      }
      save_estimate_as_template: {
        Args: {
          p_description?: string
          p_estimate_id: string
          p_estimate_type: string
          p_include_customer_notes?: boolean
          p_include_equipment_rows?: boolean
          p_include_internal_notes?: boolean
          p_include_production_defaults?: boolean
          p_include_quantities?: boolean
          p_include_sections_items?: boolean
          p_include_terms?: boolean
          p_template_name: string
        }
        Returns: string
      }
      search_pricing_library: {
        Args: {
          p_active_filter?: string
          p_category_filter?: string
          p_estimate_type: string
          p_include_needs_review?: boolean
          p_limit?: number
          p_manufacturer_filter?: string
          p_query?: string
          p_quick_filter?: string
          p_service_filter?: string
          p_supplier_filter?: string
        }
        Returns: {
          active: boolean
          description: string
          equipment_cost_per_unit: number
          estimate_type: string
          favorite: boolean
          id: string
          item_code: string
          labor_hours_per_unit: number
          labor_rate: number
          last_used_at: string
          manufacturer: string
          material_cost_per_unit: number
          pricing_reviewed_at: string
          pricing_status: string
          service: string
          specification: string
          supplier: string
          unit: string
          unit_price: number
          updated_at: string
          usage_count: number
        }[]
      }
      search_pricing_library_enterprise: {
        Args: {
          p_active_filter?: string
          p_category_id?: string
          p_estimate_type?: string
          p_favorite_filter?: string
          p_item_group_id?: string
          p_manufacturer_filter?: string
          p_page?: number
          p_page_size?: number
          p_production_mode_filter?: string
          p_query?: string
          p_review_status_filter?: string
          p_sort_by?: string
          p_sort_dir?: string
          p_subcategory_id?: string
          p_supplier_filter?: string
          p_unassigned_only?: boolean
        }
        Returns: {
          active: boolean
          description: string
          equipment_cost_per_unit: number
          estimate_type: string
          favorite: boolean
          group_source: string
          id: string
          item_code: string
          labor_hours_per_unit: number
          labor_rate: number
          last_used_at: string
          legacy_group_name: string
          manufacturer: string
          match_rank: number
          material_cost_per_unit: number
          pricing_reviewed_at: string
          pricing_status: string
          production_assignment_mode: string
          service: string
          specification: string
          supplier: string
          taxonomy_category_id: string
          taxonomy_category_name: string
          taxonomy_item_group_id: string
          taxonomy_item_group_name: string
          taxonomy_subcategory_id: string
          taxonomy_subcategory_name: string
          total_count: number
          unit: string
          unit_price: number
          updated_at: string
          usage_count: number
        }[]
      }
      set_estimate_template_archived: {
        Args: { p_archived: boolean; p_template_id: string }
        Returns: undefined
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      start_snow_event: {
        Args: {
          p_event_date?: string
          p_event_name?: string
          p_route_id: string
        }
        Returns: {
          employees_synced: number
          round_id: string
          route_id: string
          sites_synced: number
          snow_event_id: string
        }[]
      }
      sync_plant_pricing_library_item:
        | {
            Args: {
              p_botanical_name: string
              p_common_name: string
              p_container_size: string
              p_existing_item_id?: string
            }
            Returns: string
          }
        | {
            Args: {
              p_actor?: string
              p_botanical_name: string
              p_category?: string
              p_common_name: string
              p_container_size: string
              p_existing_item_id?: string
              p_plant_id: string
              p_source?: string
            }
            Returns: string
          }
      sync_route_occurrence_for_date: {
        Args: { p_route_id: string; p_service_date: string }
        Returns: {
          employees_synced: number
          had_route_day: boolean
          occurrence_id: string
          sites_removed: number
          sites_synced: number
        }[]
      }
      sync_route_occurrences_for_week: {
        Args: { p_route_id: string; p_week_start_date: string }
        Returns: {
          employees_synced: number
          had_route_day: boolean
          occurrence_id: string
          service_date: string
          sites_removed: number
          sites_synced: number
        }[]
      }
      update_plant_and_sync_pricing_library_item: {
        Args: {
          p_actor?: string
          p_botanical_name: string
          p_category: string
          p_common_name: string
          p_container_size: string
          p_notes: string
          p_plant_id: string
          p_sell_price: number
          p_source?: string
          p_unit_cost: number
        }
        Returns: Json
      }
      upsert_labor_unit_default: {
        Args: {
          p_confirm_update?: boolean
          p_description: string
          p_estimate_type: string
          p_labor_hours_per_unit: number
          p_labor_rate: number
          p_service: string
          p_specification: string
          p_unit: string
        }
        Returns: string
      }
      upsert_pricing_library_item: {
        Args: {
          p_active: boolean
          p_change_reason?: string
          p_confirm_update?: boolean
          p_description: string
          p_equipment_cost_per_unit: number
          p_estimate_type: string
          p_favorite: boolean
          p_item_id: string
          p_labor_hours_per_unit: number
          p_labor_rate: number
          p_material_cost_per_unit: number
          p_resolution?: string
          p_service: string
          p_specification: string
          p_unit: string
          p_unit_price: number
        }
        Returns: {
          item_code: string
          item_id: string
          resolution: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
