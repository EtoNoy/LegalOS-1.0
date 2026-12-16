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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      audit_events: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          firm_id: string | null
          id: number
          new_data: Json | null
          old_data: Json | null
          record_id: string | null
          table_name: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          firm_id?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          firm_id?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_enquiry_notes: {
        Row: { id: string; firm_id: string; enquiry_id: string; author_id: string; body: string; created_at: string }
        Insert: { id?: string; firm_id: string; enquiry_id: string; author_id: string; body: string; created_at?: string }
        Update: { id?: string; firm_id?: string; enquiry_id?: string; author_id?: string; body?: string; created_at?: string }
        Relationships: [
          { foreignKeyName: "crm_enquiry_notes_enquiry_firm_fkey"; columns: ["enquiry_id", "firm_id"]; isOneToOne: false; referencedRelation: "enquiries"; referencedColumns: ["id", "firm_id"] },
        ]
      }
      crm_pipelines: {
        Row: {
          applies_to_practice_areas: string[]
          created_at: string
          created_by: string | null
          description: string | null
          firm_id: string
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          updated_at: string
        }
        Insert: {
          applies_to_practice_areas?: string[]
          created_at?: string
          created_by?: string | null
          description?: string | null
          firm_id: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          applies_to_practice_areas?: string[]
          created_at?: string
          created_by?: string | null
          description?: string | null
          firm_id?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_pipelines_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_pipeline_stages: {
        Row: {
          colour: string
          created_at: string
          description: string | null
          firm_id: string
          id: string
          is_entry_stage: boolean
          is_terminal: boolean
          name: string
          pipeline_id: string
          sort_order: number
          stage_type: string
          updated_at: string
        }
        Insert: {
          colour?: string
          created_at?: string
          description?: string | null
          firm_id: string
          id?: string
          is_entry_stage?: boolean
          is_terminal?: boolean
          name: string
          pipeline_id: string
          sort_order?: number
          stage_type?: string
          updated_at?: string
        }
        Update: {
          colour?: string
          created_at?: string
          description?: string | null
          firm_id?: string
          id?: string
          is_entry_stage?: boolean
          is_terminal?: boolean
          name?: string
          pipeline_id?: string
          sort_order?: number
          stage_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_pipeline_stages_pipeline_id_firm_id_fkey"
            columns: ["pipeline_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "crm_pipelines"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      calendar_feed_tokens: {
        Row: {
          created_at: string
          firm_id: string
          id: string
          revoked_at: string | null
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          firm_id: string
          id?: string
          revoked_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          firm_id?: string
          id?: string
          revoked_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      clients: {
        Row: {
          client_type: string
          created_at: string
          created_by: string | null
          email: string | null
          firm_id: string
          id: string
          name: string
          phone: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_type?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          firm_id: string
          id?: string
          name: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          client_type?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          firm_id?: string
          id?: string
          name?: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      communications: {
        Row: {
          body: string | null
          channel: string
          client_id: string | null
          created_at: string
          direction: string
          firm_id: string
          id: string
          matter_id: string | null
          occurred_at: string
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          channel?: string
          client_id?: string | null
          created_at?: string
          direction?: string
          firm_id: string
          id?: string
          matter_id?: string | null
          occurred_at?: string
          subject?: string | null
          updated_at?: string
        }
        Update: {
          body?: string | null
          channel?: string
          client_id?: string | null
          created_at?: string
          direction?: string
          firm_id?: string
          id?: string
          matter_id?: string | null
          occurred_at?: string
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "communications_client_id_firm_id_fkey"
            columns: ["client_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "communications_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communications_matter_id_firm_id_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      document_versions: {
        Row: {
          id: string
          firm_id: string
          document_id: string
          version_number: number
          storage_path: string
          original_filename: string
          mime_type: string | null
          file_size: number | null
          uploaded_by: string
          uploaded_at: string
          version_note: string | null
          status: string
          storage_cleaned_at: string | null
        }
        Insert: {
          id?: string
          firm_id: string
          document_id: string
          version_number: number
          storage_path: string
          original_filename: string
          mime_type?: string | null
          file_size?: number | null
          uploaded_by: string
          uploaded_at?: string
          version_note?: string | null
          status?: string
          storage_cleaned_at?: string | null
        }
        Update: {
          id?: string
          firm_id?: string
          document_id?: string
          version_number?: number
          storage_path?: string
          original_filename?: string
          mime_type?: string | null
          file_size?: number | null
          uploaded_by?: string
          uploaded_at?: string
          version_note?: string | null
          status?: string
        }
        Relationships: [
          { foreignKeyName: "document_versions_document_firm_fk"; columns: ["document_id", "firm_id"]; isOneToOne: false; referencedRelation: "documents"; referencedColumns: ["id", "firm_id"] },
          { foreignKeyName: "document_versions_firm_id_fkey"; columns: ["firm_id"]; isOneToOne: false; referencedRelation: "firms"; referencedColumns: ["id"] },
        ]
      }
      document_activity: {
        Row: {
          id: string
          firm_id: string
          document_id: string
          version_id: string | null
          actor_id: string | null
          action: string
          details: Json
          created_at: string
        }
        Insert: {
          id?: string
          firm_id: string
          document_id: string
          version_id?: string | null
          actor_id?: string | null
          action: string
          details?: Json
          created_at?: string
        }
        Update: {
          id?: string
          firm_id?: string
          document_id?: string
          version_id?: string | null
          actor_id?: string | null
          action?: string
          details?: Json
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "document_activity_firm_id_fkey"; columns: ["firm_id"]; isOneToOne: false; referencedRelation: "firms"; referencedColumns: ["id"] },
        ]
      }
      documents: {
        Row: {
          category: string | null
          description: string | null
          tags: string[]
          current_version_id: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          file_size: number | null
          firm_id: string
          folder_id: string | null
          id: string
          matter_id: string | null
          mime_type: string | null
          name: string
          status: string
          storage_path: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          description?: string | null
          tags?: string[]
          current_version_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          file_size?: number | null
          firm_id: string
          folder_id?: string | null
          id?: string
          matter_id?: string | null
          mime_type?: string | null
          name: string
          status?: string
          storage_path?: string | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          description?: string | null
          tags?: string[]
          current_version_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          file_size?: number | null
          firm_id?: string
          folder_id?: string | null
          id?: string
          matter_id?: string | null
          mime_type?: string | null
          name?: string
          status?: string
          storage_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_client_id_firm_id_fkey"
            columns: ["client_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "documents_folder_id_firm_id_fkey"
            columns: ["folder_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "document_folders"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "documents_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_matter_id_firm_id_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      document_folders: {
        Row: { client_id: string | null; created_at: string; firm_id: string; id: string; matter_id: string | null; name: string; parent_id: string | null; scope: string; updated_at: string }
        Insert: { client_id?: string | null; created_at?: string; firm_id: string; id?: string; matter_id?: string | null; name: string; parent_id?: string | null; scope?: string; updated_at?: string }
        Update: { client_id?: string | null; created_at?: string; firm_id?: string; id?: string; matter_id?: string | null; name?: string; parent_id?: string | null; scope?: string; updated_at?: string }
        Relationships: [
          { foreignKeyName: "document_folders_client_firm_fkey"; columns: ["client_id", "firm_id"]; isOneToOne: false; referencedRelation: "clients"; referencedColumns: ["id", "firm_id"] },
          { foreignKeyName: "document_folders_matter_firm_fkey"; columns: ["matter_id", "firm_id"]; isOneToOne: false; referencedRelation: "matters"; referencedColumns: ["id", "firm_id"] },
          { foreignKeyName: "document_folders_parent_firm_fkey"; columns: ["parent_id", "firm_id"]; isOneToOne: false; referencedRelation: "document_folders"; referencedColumns: ["id", "firm_id"] },
        ]
      }
      enquiries: {
        Row: {
          assigned_to: string | null
          consultation_at: string | null
          conflict_check_status: string
          created_at: string
          email: string | null
          firm_id: string
          id: string
          lead_source: string
          message: string | null
          name: string
          phone: string | null
          pipeline_id: string
          pipeline_stage_id: string
          practice_area: string | null
          referral_details: string | null
          status: string
          urgency: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          consultation_at?: string | null
          conflict_check_status?: string
          created_at?: string
          email?: string | null
          firm_id: string
          id?: string
          lead_source?: string
          message?: string | null
          name: string
          phone?: string | null
          pipeline_id: string
          pipeline_stage_id: string
          practice_area?: string | null
          referral_details?: string | null
          status?: string
          urgency?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          consultation_at?: string | null
          conflict_check_status?: string
          created_at?: string
          email?: string | null
          firm_id?: string
          id?: string
          lead_source?: string
          message?: string | null
          name?: string
          phone?: string | null
          pipeline_id?: string
          pipeline_stage_id?: string
          practice_area?: string | null
          referral_details?: string | null
          status?: string
          urgency?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enquiries_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enquiries_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enquiries_pipeline_firm_fkey"
            columns: ["pipeline_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "crm_pipelines"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "enquiries_pipeline_stage_firm_fkey"
            columns: ["pipeline_stage_id", "pipeline_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "crm_pipeline_stages"
            referencedColumns: ["id", "pipeline_id", "firm_id"]
          },
        ]
      }
      firm_memberships: {
        Row: {
          created_at: string
          firm_id: string
          id: string
          role: Database["public"]["Enums"]["firm_role"]
          status: Database["public"]["Enums"]["membership_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          firm_id: string
          id?: string
          role?: Database["public"]["Enums"]["firm_role"]
          status?: Database["public"]["Enums"]["membership_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          firm_id?: string
          id?: string
          role?: Database["public"]["Enums"]["firm_role"]
          status?: Database["public"]["Enums"]["membership_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "firm_memberships_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      firms: {
        Row: {
          address: string | null
          contact_email: string | null
          created_at: string
          id: string
          name: string
          phone: string | null
          public_intake_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contact_email?: string | null
          created_at?: string
          id?: string
          name: string
          phone?: string | null
          public_intake_enabled?: boolean
          updated_at?: string
        }
        Update: {
          address?: string | null
          contact_email?: string | null
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          public_intake_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      invoices: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          due_on: string | null
          firm_id: string
          id: string
          matter_id: string | null
          number: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          created_at?: string
          currency?: string
          due_on?: string | null
          firm_id: string
          id?: string
          matter_id?: string | null
          number: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          due_on?: string | null
          firm_id?: string
          id?: string
          matter_id?: string | null
          number?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_matter_id_firm_id_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      matter_access_activity: {
        Row: { id: string; firm_id: string; matter_id: string; actor_id: string | null; action: string; details: Json; created_at: string }
        Insert: { id?: string; firm_id: string; matter_id: string; actor_id?: string | null; action: string; details?: Json; created_at?: string }
        Update: { id?: string; firm_id?: string; matter_id?: string; actor_id?: string | null; action?: string; details?: Json; created_at?: string }
        Relationships: [
          { foreignKeyName: "matter_access_activity_firm_id_fkey"; columns: ["firm_id"]; isOneToOne: false; referencedRelation: "firms"; referencedColumns: ["id"] },
          { foreignKeyName: "matter_access_activity_matter_id_firm_id_fkey"; columns: ["matter_id", "firm_id"]; isOneToOne: false; referencedRelation: "matters"; referencedColumns: ["id", "firm_id"] },
        ]
      }
      matter_access_grants: {
        Row: { id: string; firm_id: string; matter_id: string; user_id: string; granted_by: string | null; created_at: string }
        Insert: { id?: string; firm_id: string; matter_id: string; user_id: string; granted_by?: string | null; created_at?: string }
        Update: { id?: string; firm_id?: string; matter_id?: string; user_id?: string; granted_by?: string | null; created_at?: string }
        Relationships: [
          { foreignKeyName: "matter_access_grants_firm_id_fkey"; columns: ["firm_id"]; isOneToOne: false; referencedRelation: "firms"; referencedColumns: ["id"] },
          { foreignKeyName: "matter_access_grants_matter_firm_fk"; columns: ["matter_id", "firm_id"]; isOneToOne: false; referencedRelation: "matters"; referencedColumns: ["id", "firm_id"] },
        ]
      }
      matter_events: {
        Row: {
          court: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          firm_id: string
          id: string
          kind: string
          location: string | null
          matter_id: string
          notes: string | null
          outcome: string | null
          starts_at: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          court?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          firm_id: string
          id?: string
          kind?: string
          location?: string | null
          matter_id: string
          notes?: string | null
          outcome?: string | null
          starts_at: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          court?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          firm_id?: string
          id?: string
          kind?: string
          location?: string | null
          matter_id?: string
          notes?: string | null
          outcome?: string | null
          starts_at?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_events_matter_firm_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "matter_events_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      matter_parties: {
        Row: {
          created_at: string
          created_by: string | null
          firm_id: string
          id: string
          matter_id: string
          name: string
          notes: string | null
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          firm_id: string
          id?: string
          matter_id: string
          name: string
          notes?: string | null
          role?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          firm_id?: string
          id?: string
          matter_id?: string
          name?: string
          notes?: string | null
          role?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_parties_matter_firm_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      matters: {
        Row: {
          bail_status: string
          charges: string | null
          client_id: string | null
          court: string | null
          created_at: string
          created_by: string | null
          disclosure_status: string
          firm_id: string
          id: string
          is_restricted: boolean
          legal_aid_reference: string | null
          legal_aid_status: string
          opened_on: string | null
          practice_area: string | null
          reference: string | null
          responsible_user_id: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bail_status?: string
          charges?: string | null
          client_id?: string | null
          court?: string | null
          created_at?: string
          created_by?: string | null
          disclosure_status?: string
          firm_id: string
          id?: string
          is_restricted?: boolean
          legal_aid_reference?: string | null
          legal_aid_status?: string
          opened_on?: string | null
          practice_area?: string | null
          reference?: string | null
          responsible_user_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          bail_status?: string
          charges?: string | null
          client_id?: string | null
          court?: string | null
          created_at?: string
          created_by?: string | null
          disclosure_status?: string
          firm_id?: string
          id?: string
          is_restricted?: boolean
          legal_aid_reference?: string | null
          legal_aid_status?: string
          opened_on?: string | null
          practice_area?: string | null
          reference?: string | null
          responsible_user_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matters_client_id_firm_id_fkey"
            columns: ["client_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "matters_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_cents: number
          created_at: string
          firm_id: string
          id: string
          invoice_id: string
          method: string | null
          paid_on: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          firm_id: string
          id?: string
          invoice_id: string
          method?: string | null
          paid_on?: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          firm_id?: string
          id?: string
          invoice_id?: string
          method?: string | null
          paid_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_invoice_id_firm_id_fkey"
            columns: ["invoice_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          full_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assignee_id: string | null
          completed: boolean
          created_at: string
          created_by: string | null
          due_at: string | null
          firm_id: string
          id: string
          matter_id: string | null
          enquiry_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          completed?: boolean
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          firm_id: string
          id?: string
          matter_id?: string | null
          enquiry_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          completed?: boolean
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          firm_id?: string
          id?: string
          matter_id?: string | null
          enquiry_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_enquiry_id_firm_id_fkey"
            columns: ["enquiry_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "tasks_matter_id_firm_id_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_matters_without_future_date: {
        Args: { _firm_id: string }
        Returns: { id: string; title: string; reference: string | null; status: string }[]
      }
      get_invoice_payment_totals: {
        Args: { _firm_id: string; _invoice_ids: string[] }
        Returns: { invoice_id: string; paid_cents: number }[]
      }
      record_invoice_payment: {
        Args: { _firm_id: string; _invoice_id: string; _amount_cents: number; _method: string; _paid_on: string }
        Returns: string
      }
      add_firm_member: {
        Args: {
          _email: string
          _firm: string
          _role: Database["public"]["Enums"]["firm_role"]
        }
        Returns: string
      }
      adjourn_matter_event: {
        Args: {
          _firm_id: string
          _event_id: string
          _kind: string
          _title: string
          _starts_at: string
          _ends_at?: string | null
          _court?: string | null
          _location?: string | null
          _notes?: string | null
        }
        Returns: string
      }
      create_calendar_feed_token: {
        Args: { _firm: string }
        Returns: string
      }
      revoke_calendar_feed_token: {
        Args: { _firm: string }
        Returns: undefined
      }
      calendar_feed_events: {
        Args: { _token: string }
        Returns: {
          id: string
          kind: string
          title: string
          starts_at: string
          ends_at: string | null
          court: string | null
          location: string | null
          updated_at: string
          matter_title: string | null
          matter_reference: string | null
          client_name: string | null
        }[]
      }
      public_intake_firm: {
        Args: { _firm: string }
        Returns: { name: string; phone: string | null }[]
      }
      submit_public_enquiry: {
        Args: { _firm: string; _name: string; _email: string; _phone: string; _message: string; _urgent?: boolean; _website?: string }
        Returns: boolean
      }
      create_firm: {
        Args: { _contact_email?: string; _name: string; _phone?: string }
        Returns: string
      }
      mark_failed_document_version_cleaned: {
        Args: { _firm_id: string; _version_id: string }
        Returns: boolean
      }
      create_document_version: {
        Args: { _file_size: number; _filename: string; _firm_id: string; _document_id: string; _mime_type: string; _version_note?: string | null }
        Returns: Database["public"]["Tables"]["document_versions"]["Row"]
      }
      create_document_upload: {
        Args: {
          _category: string | null
          _client_id: string | null
          _description: string | null
          _file_size: number
          _filename: string
          _firm_id: string
          _folder_id: string | null
          _mime_type: string
          _matter_id: string | null
          _name: string
          _status: string
          _tags: string[]
        }
        Returns: {
          document_id: string
          document_name: string
          storage_path: string
          file_size: number
          mime_type: string
          version_id: string
        }[]
      }
      finalize_document_version: {
        Args: { _firm_id: string; _version_id: string }
        Returns: Database["public"]["Tables"]["document_versions"]["Row"]
      }
      fail_document_version: {
        Args: { _firm_id: string; _version_id: string }
        Returns: undefined
      }
      record_document_download_link: {
        Args: { _document_id: string; _firm_id: string; _version_id: string }
        Returns: undefined
      }
      record_document_preview_link: {
        Args: { _document_id: string; _firm_id: string; _version_id: string }
        Returns: undefined
      }
      record_failed_document_file_removal: {
        Args: { _firm_id: string; _version_id: string }
        Returns: undefined
      }
      has_firm_role: {
        Args: {
          _firm: string
          _roles: Database["public"]["Enums"]["firm_role"][]
        }
        Returns: boolean
      }
      can_access_matter: { Args: { _matter_id: string }; Returns: boolean }
      can_access_document: { Args: { _document_id: string; _firm_id: string }; Returns: boolean }
      set_matter_access: { Args: { _firm_id: string; _matter_id: string; _restricted: boolean; _user_ids?: string[] }; Returns: undefined }
      is_firm_member: { Args: { _firm: string }; Returns: boolean }
      record_sign_in: { Args: Record<PropertyKey, never>; Returns: undefined }
    }
    Enums: {
      firm_role: "owner" | "solicitor" | "staff"
      membership_status: "active" | "suspended" | "revoked"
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
      firm_role: ["owner", "solicitor", "staff"],
      membership_status: ["active", "suspended", "revoked"],
    },
  },
} as const
