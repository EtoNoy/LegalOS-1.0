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
      ask_actions: {
        Row: {
          actor: string
          approved: boolean
          decided_at: string
          firm_id: string
          matter_id: string
          request_id: string
          steps: NonNullable<Json>
          task_ids: string[]
        }
        ComputedFields: never
        Insert: {
          actor: string
          approved: boolean
          decided_at?: string
          firm_id: string
          matter_id: string
          request_id: string
          steps: NonNullable<Json>
          task_ids: string[]
        }
        Update: {
          actor?: string
          approved?: boolean
          decided_at?: string
          firm_id?: string
          matter_id?: string
          request_id?: string
          steps?: NonNullable<Json>
          task_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "ask_actions_matter_id_firm_id_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      ask_history: {
        Row: {
          actor_id: string
          created_at: string
          firm_id: string
          id: string
          questions: string[]
        }
        ComputedFields: never
        Insert: {
          actor_id?: string
          created_at?: string
          firm_id: string
          id: string
          questions: string[]
        }
        Update: {
          actor_id?: string
          created_at?: string
          firm_id?: string
          id?: string
          questions?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "ask_history_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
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
        Relationships: [
          {
            foreignKeyName: "calendar_feed_tokens_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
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
      cost_revisions: {
        Row: {
          billed_cents: number
          budget_cents: number
          client_id: string
          currency: string
          extra_cents: number
          firm_id: string
          id: string
          matter_id: string
          phases: NonNullable<Json>
          projected_cents: number
          rationale: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          revision: number
          status: string
          submitted_at: string
          submitted_by: string
        }
        ComputedFields: never
        Insert: {
          billed_cents: number
          budget_cents: number
          client_id: string
          currency: string
          extra_cents: number
          firm_id: string
          id?: string
          matter_id: string
          phases: NonNullable<Json>
          projected_cents: number
          rationale: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision: number
          status?: string
          submitted_at?: string
          submitted_by: string
        }
        Update: {
          billed_cents?: number
          budget_cents?: number
          client_id?: string
          currency?: string
          extra_cents?: number
          firm_id?: string
          id?: string
          matter_id?: string
          phases?: NonNullable<Json>
          projected_cents?: number
          rationale?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
          status?: string
          submitted_at?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_revisions_matter_id_firm_id_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      crm_client_contacts: {
        Row: {
          archived_at: string | null
          client_id: string
          created_at: string
          created_by: string | null
          email: string | null
          firm_id: string
          id: string
          is_primary: boolean
          name: string
          notes: string | null
          phone: string | null
          relationship: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          firm_id: string
          id?: string
          is_primary?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          relationship: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          firm_id?: string
          id?: string
          is_primary?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          relationship?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_client_contacts_client_id_firm_id_fkey"
            columns: ["client_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      crm_enquiry_notes: {
        Row: {
          author_id: string
          body: string
          channel: string
          created_at: string
          direction: string
          enquiry_id: string
          firm_id: string
          id: string
          occurred_at: string | null
          outcome: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          channel?: string
          created_at?: string
          direction?: string
          enquiry_id: string
          firm_id: string
          id?: string
          occurred_at?: string | null
          outcome?: string
        }
        Update: {
          author_id?: string
          body?: string
          channel?: string
          created_at?: string
          direction?: string
          enquiry_id?: string
          firm_id?: string
          id?: string
          occurred_at?: string | null
          outcome?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_enquiry_notes_enquiry_firm_fkey"
            columns: ["enquiry_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "crm_enquiry_notes_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_enquiry_stage_history: {
        Row: {
          actor_id: string | null
          enquiry_id: string
          entered_at: string
          firm_id: string
          follow_up_task_id: string | null
          from_stage_id: string | null
          from_stage_name: string | null
          id: string
          pipeline_id: string
          previous_entered_at: string | null
          to_stage_id: string
          to_stage_name: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          enquiry_id: string
          entered_at: string
          firm_id: string
          follow_up_task_id?: string | null
          from_stage_id?: string | null
          from_stage_name?: string | null
          id?: string
          pipeline_id: string
          previous_entered_at?: string | null
          to_stage_id: string
          to_stage_name: string
        }
        Update: {
          actor_id?: string | null
          enquiry_id?: string
          entered_at?: string
          firm_id?: string
          follow_up_task_id?: string | null
          from_stage_id?: string | null
          from_stage_name?: string | null
          id?: string
          pipeline_id?: string
          previous_entered_at?: string | null
          to_stage_id?: string
          to_stage_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_enquiry_stage_history_enquiry_id_firm_id_fkey"
            columns: ["enquiry_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "crm_enquiry_stage_history_follow_up_task_id_fkey"
            columns: ["follow_up_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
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
          required_fields: string[]
          sort_order: number
          stage_type: string
          target_days: number | null
          updated_at: string
        }
        ComputedFields: never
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
          required_fields?: string[]
          sort_order?: number
          stage_type?: string
          target_days?: number | null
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
          required_fields?: string[]
          sort_order?: number
          stage_type?: string
          target_days?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_pipeline_stages_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_pipeline_stages_pipeline_id_firm_id_fkey"
            columns: ["pipeline_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "crm_pipelines"
            referencedColumns: ["id", "firm_id"]
          },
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
        ComputedFields: never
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
      crm_saved_views: {
        Row: {
          created_at: string
          filters: NonNullable<Json>
          firm_id: string
          id: string
          kind: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filters: NonNullable<Json>
          firm_id: string
          id?: string
          kind: string
          name: string
          user_id: string
        }
        Update: {
          created_at?: string
          filters?: NonNullable<Json>
          firm_id?: string
          id?: string
          kind?: string
          name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_saved_views_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_stage_follow_up_rules: {
        Row: {
          delay_hours: number
          enabled: boolean
          firm_id: string
          pipeline_id: string
          stage_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          delay_hours: number
          enabled?: boolean
          firm_id: string
          pipeline_id: string
          stage_id: string
          title: string
          updated_at?: string
        }
        Update: {
          delay_hours?: number
          enabled?: boolean
          firm_id?: string
          pipeline_id?: string
          stage_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_stage_follow_up_rules_stage_id_pipeline_id_firm_id_fkey"
            columns: ["stage_id", "pipeline_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "crm_pipeline_stages"
            referencedColumns: ["id", "pipeline_id", "firm_id"]
          },
        ]
      }
      document_activity: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          document_id: string
          firm_id: string
          id: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          document_id: string
          firm_id: string
          id?: string
          version_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          document_id?: string
          firm_id?: string
          id?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_activity_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      document_folders: {
        Row: {
          client_id: string | null
          created_at: string
          firm_id: string
          id: string
          matter_id: string | null
          name: string
          parent_id: string | null
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          firm_id: string
          id?: string
          matter_id?: string | null
          name: string
          parent_id?: string | null
          scope?: string
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          firm_id?: string
          id?: string
          matter_id?: string | null
          name?: string
          parent_id?: string | null
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_folders_client_firm_fkey"
            columns: ["client_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "document_folders_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_folders_matter_firm_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "document_folders_parent_firm_fkey"
            columns: ["parent_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "document_folders"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      document_saved_views: {
        Row: {
          created_at: string
          filters: NonNullable<Json>
          firm_id: string
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filters: NonNullable<Json>
          firm_id: string
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          filters?: NonNullable<Json>
          firm_id?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_saved_views_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      document_versions: {
        Row: {
          content_sha256: string | null
          document_id: string
          file_size: number | null
          firm_id: string
          id: string
          mime_type: string | null
          original_filename: string
          status: string
          storage_cleaned_at: string | null
          storage_path: string
          uploaded_at: string
          uploaded_by: string
          version_note: string | null
          version_number: number
        }
        ComputedFields: never
        Insert: {
          content_sha256?: string | null
          document_id: string
          file_size?: number | null
          firm_id: string
          id?: string
          mime_type?: string | null
          original_filename: string
          status?: string
          storage_cleaned_at?: string | null
          storage_path: string
          uploaded_at?: string
          uploaded_by: string
          version_note?: string | null
          version_number: number
        }
        Update: {
          content_sha256?: string | null
          document_id?: string
          file_size?: number | null
          firm_id?: string
          id?: string
          mime_type?: string | null
          original_filename?: string
          status?: string
          storage_cleaned_at?: string | null
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string
          version_note?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_document_firm_fk"
            columns: ["document_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "document_versions_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          category: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          current_version_id: string | null
          description: string | null
          file_size: number | null
          firm_id: string
          folder_id: string | null
          id: string
          matter_id: string | null
          mime_type: string | null
          name: string
          status: string
          storage_path: string | null
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          current_version_id?: string | null
          description?: string | null
          file_size?: number | null
          firm_id: string
          folder_id?: string | null
          id?: string
          matter_id?: string | null
          mime_type?: string | null
          name: string
          status?: string
          storage_path?: string | null
          tags?: string[]
          updated_at?: string
        }
        Update: {
          category?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          current_version_id?: string | null
          description?: string | null
          file_size?: number | null
          firm_id?: string
          folder_id?: string | null
          id?: string
          matter_id?: string | null
          mime_type?: string | null
          name?: string
          status?: string
          storage_path?: string | null
          tags?: string[]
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
            foreignKeyName: "documents_current_version_firm_fk"
            columns: ["current_version_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "document_versions"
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
            foreignKeyName: "documents_folder_id_firm_id_fkey"
            columns: ["folder_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "document_folders"
            referencedColumns: ["id", "firm_id"]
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
      enquiries: {
        Row: {
          assigned_to: string | null
          client_id: string | null
          closed_reason: string | null
          conflict_check_status: string
          consultation_at: string | null
          created_at: string
          email: string | null
          firm_id: string
          hold_reason: string | null
          id: string
          jurisdiction: string | null
          key_date: string | null
          lead_source: string
          message: string | null
          name: string
          phone: string | null
          pipeline_id: string
          pipeline_stage_id: string
          practice_area: string | null
          preferred_contact: string
          qualification_notes: string | null
          qualification_status: string
          referral_details: string | null
          review_at: string | null
          stage_entered_at: string | null
          status: string
          updated_at: string
          urgency: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          client_id?: string | null
          closed_reason?: string | null
          conflict_check_status?: string
          consultation_at?: string | null
          created_at?: string
          email?: string | null
          firm_id: string
          hold_reason?: string | null
          id?: string
          jurisdiction?: string | null
          key_date?: string | null
          lead_source?: string
          message?: string | null
          name: string
          phone?: string | null
          pipeline_id: string
          pipeline_stage_id: string
          practice_area?: string | null
          preferred_contact?: string
          qualification_notes?: string | null
          qualification_status?: string
          referral_details?: string | null
          review_at?: string | null
          stage_entered_at?: string | null
          status?: string
          updated_at?: string
          urgency?: string
        }
        Update: {
          assigned_to?: string | null
          client_id?: string | null
          closed_reason?: string | null
          conflict_check_status?: string
          consultation_at?: string | null
          created_at?: string
          email?: string | null
          firm_id?: string
          hold_reason?: string | null
          id?: string
          jurisdiction?: string | null
          key_date?: string | null
          lead_source?: string
          message?: string | null
          name?: string
          phone?: string | null
          pipeline_id?: string
          pipeline_stage_id?: string
          practice_area?: string | null
          preferred_contact?: string
          qualification_notes?: string | null
          qualification_status?: string
          referral_details?: string | null
          review_at?: string | null
          stage_entered_at?: string | null
          status?: string
          updated_at?: string
          urgency?: string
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
            foreignKeyName: "enquiries_client_id_firm_id_fkey"
            columns: ["client_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "firm_id"]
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
      firm_invoice_counters: {
        Row: {
          firm_id: string
          next_number: number
        }
        ComputedFields: never
        Insert: {
          firm_id: string
          next_number: number
        }
        Update: {
          firm_id?: string
          next_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "firm_invoice_counters_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: true
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      firm_member_preferences: {
        Row: {
          firm_id: string
          section: string
          updated_at: string
          user_id: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          firm_id: string
          section: string
          updated_at?: string
          user_id: string
          value: NonNullable<Json>
        }
        Update: {
          firm_id?: string
          section?: string
          updated_at?: string
          user_id?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "firm_member_preferences_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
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
      firm_requirement_template_applications: {
        Row: {
          applied_at: string
          applied_by: string | null
          firm_id: string
          id: string
          matter_event_id: string
          matter_id: string
          result_summary: NonNullable<Json>
          template_id: string
          template_version: number
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          applied_by?: string | null
          firm_id: string
          id?: string
          matter_event_id: string
          matter_id: string
          result_summary?: NonNullable<Json>
          template_id: string
          template_version: number
        }
        Update: {
          applied_at?: string
          applied_by?: string | null
          firm_id?: string
          id?: string
          matter_event_id?: string
          matter_id?: string
          result_summary?: NonNullable<Json>
          template_id?: string
          template_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "firm_requirement_template_applications_event_fk"
            columns: ["matter_event_id", "matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matter_events"
            referencedColumns: ["id", "matter_id", "firm_id"]
          },
          {
            foreignKeyName: "firm_requirement_template_applications_matter_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "firm_requirement_template_applications_version_fk"
            columns: ["template_id", "firm_id", "template_version"]
            isOneToOne: false
            referencedRelation: "firm_requirement_template_versions"
            referencedColumns: ["template_id", "firm_id", "version"]
          },
        ]
      }
      firm_requirement_template_versions: {
        Row: {
          created_at: string
          created_by: string | null
          firm_id: string
          id: string
          items: NonNullable<Json>
          published_at: string | null
          published_by: string | null
          status: string
          template_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          firm_id: string
          id?: string
          items: NonNullable<Json>
          published_at?: string | null
          published_by?: string | null
          status?: string
          template_id: string
          updated_at?: string
          version: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          firm_id?: string
          id?: string
          items?: NonNullable<Json>
          published_at?: string | null
          published_by?: string | null
          status?: string
          template_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "firm_requirement_template_versions_template_fk"
            columns: ["template_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "firm_requirement_templates"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      firm_requirement_templates: {
        Row: {
          appearance_type: string
          court: string | null
          created_at: string
          created_by: string | null
          current_version: number | null
          description: string | null
          firm_id: string
          id: string
          jurisdiction: string
          matter_type: string | null
          name: string
          procedural_stage: string | null
          status: string
          template_key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          appearance_type: string
          court?: string | null
          created_at?: string
          created_by?: string | null
          current_version?: number | null
          description?: string | null
          firm_id: string
          id?: string
          jurisdiction?: string
          matter_type?: string | null
          name: string
          procedural_stage?: string | null
          status?: string
          template_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          appearance_type?: string
          court?: string | null
          created_at?: string
          created_by?: string | null
          current_version?: number | null
          description?: string | null
          firm_id?: string
          id?: string
          jurisdiction?: string
          matter_type?: string | null
          name?: string
          procedural_stage?: string | null
          status?: string
          template_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "firm_requirement_templates_current_version_fk"
            columns: ["id", "firm_id", "current_version"]
            isOneToOne: false
            referencedRelation: "firm_requirement_template_versions"
            referencedColumns: ["template_id", "firm_id", "version"]
          },
          {
            foreignKeyName: "firm_requirement_templates_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      firm_settings: {
        Row: {
          billing: NonNullable<Json>
          branding: NonNullable<Json>
          client_experience: NonNullable<Json>
          documents: NonNullable<Json>
          firm_id: string
          practice: NonNullable<Json>
          security: NonNullable<Json>
          updated_at: string
          updated_by: string | null
          workflows: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          billing?: NonNullable<Json>
          branding?: NonNullable<Json>
          client_experience?: NonNullable<Json>
          documents?: NonNullable<Json>
          firm_id: string
          practice?: NonNullable<Json>
          security?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          workflows?: NonNullable<Json>
        }
        Update: {
          billing?: NonNullable<Json>
          branding?: NonNullable<Json>
          client_experience?: NonNullable<Json>
          documents?: NonNullable<Json>
          firm_id?: string
          practice?: NonNullable<Json>
          security?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          workflows?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "firm_settings_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: true
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      firm_settings_history: {
        Row: {
          actor_id: string | null
          actor_name: string
          created_at: string
          firm_id: string
          id: number
          new_value: NonNullable<Json>
          previous_value: NonNullable<Json>
          section: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          firm_id: string
          id?: never
          new_value?: NonNullable<Json>
          previous_value?: NonNullable<Json>
          section: string
        }
        Update: {
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          firm_id?: string
          id?: never
          new_value?: NonNullable<Json>
          previous_value?: NonNullable<Json>
          section?: string
        }
        Relationships: [
          {
            foreignKeyName: "firm_settings_history_firm_id_fkey"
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
      invoice_items: {
        Row: {
          created_at: string
          description: string
          firm_id: string
          id: string
          invoice_id: string
          line_total_cents: number
          position: number
          quantity: number
          unit_price_cents: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          firm_id: string
          id?: string
          invoice_id: string
          line_total_cents: number
          position: number
          quantity: number
          unit_price_cents: number
        }
        Update: {
          created_at?: string
          description?: string
          firm_id?: string
          id?: string
          invoice_id?: string
          line_total_cents?: number
          position?: number
          quantity?: number
          unit_price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_invoice_id_firm_id_fkey"
            columns: ["invoice_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_cents: number
          client_id: string | null
          created_at: string
          creation_key: string | null
          currency: string
          due_on: string | null
          firm_id: string
          id: string
          issued_at: string | null
          issued_on: string
          matter_id: string | null
          notes: string | null
          number: string
          status: string
          subtotal_cents: number
          tax_cents: number
          tax_label: string
          tax_rate: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          client_id?: string | null
          created_at?: string
          creation_key?: string | null
          currency?: string
          due_on?: string | null
          firm_id: string
          id?: string
          issued_at?: string | null
          issued_on?: string
          matter_id?: string | null
          notes?: string | null
          number: string
          status?: string
          subtotal_cents?: number
          tax_cents?: number
          tax_label?: string
          tax_rate?: number
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          client_id?: string | null
          created_at?: string
          creation_key?: string | null
          currency?: string
          due_on?: string | null
          firm_id?: string
          id?: string
          issued_at?: string | null
          issued_on?: string
          matter_id?: string | null
          notes?: string | null
          number?: string
          status?: string
          subtotal_cents?: number
          tax_cents?: number
          tax_label?: string
          tax_rate?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_client_id_firm_id_fkey"
            columns: ["client_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "firm_id"]
          },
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
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          firm_id: string
          id: string
          matter_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          firm_id: string
          id?: string
          matter_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          firm_id?: string
          id?: string
          matter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_access_activity_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_access_activity_matter_id_firm_id_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      matter_access_grants: {
        Row: {
          created_at: string
          firm_id: string
          granted_by: string | null
          id: string
          matter_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          firm_id: string
          granted_by?: string | null
          id?: string
          matter_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          firm_id?: string
          granted_by?: string | null
          id?: string
          matter_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_access_grants_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_access_grants_matter_firm_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      matter_ai_access: {
        Row: {
          actor_id: string
          created_at: string
          firm_id: string
          id: string
          matter_id: string
          phase: string
          version_ids: string[]
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          firm_id: string
          id?: string
          matter_id: string
          phase: string
          version_ids: string[]
        }
        Update: {
          actor_id?: string
          created_at?: string
          firm_id?: string
          id?: string
          matter_id?: string
          phase?: string
          version_ids?: string[]
        }
        Relationships: []
      }
      matter_ai_turns: {
        Row: {
          actor_id: string
          answer: string | null
          created_at: string
          firm_id: string
          matter_id: string
          question: string
          sources: NonNullable<Json>
          thread_id: string
          turn_id: string
          versions: string[]
        }
        ComputedFields: never
        Insert: {
          actor_id?: string
          answer?: string | null
          created_at?: string
          firm_id: string
          matter_id: string
          question: string
          sources: NonNullable<Json>
          thread_id: string
          turn_id: string
          versions: string[]
        }
        Update: {
          actor_id?: string
          answer?: string | null
          created_at?: string
          firm_id?: string
          matter_id?: string
          question?: string
          sources?: NonNullable<Json>
          thread_id?: string
          turn_id?: string
          versions?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "matter_ai_turns_matter_id_fkey"
            columns: ["matter_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id"]
          },
        ]
      }
      matter_disclosure_items: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          document_id: string | null
          due_on: string | null
          firm_id: string
          id: string
          matter_id: string
          notes: string | null
          received_on: string | null
          requested_on: string
          source: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          document_id?: string | null
          due_on?: string | null
          firm_id: string
          id?: string
          matter_id: string
          notes?: string | null
          received_on?: string | null
          requested_on?: string
          source?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          document_id?: string | null
          due_on?: string | null
          firm_id?: string
          id?: string
          matter_id?: string
          notes?: string | null
          received_on?: string | null
          requested_on?: string
          source?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_disclosure_document_firm_fk"
            columns: ["document_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "matter_disclosure_items_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_disclosure_matter_firm_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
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
            foreignKeyName: "matter_events_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_events_matter_firm_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      matter_evidence_custody_events: {
        Row: {
          created_at: string
          event_type: string
          evidence_id: string
          firm_id: string
          from_person: string | null
          id: string
          location: string | null
          matter_id: string
          notes: string | null
          occurred_at: string
          recorded_by: string | null
          to_person: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          evidence_id: string
          firm_id: string
          from_person?: string | null
          id?: string
          location?: string | null
          matter_id: string
          notes?: string | null
          occurred_at?: string
          recorded_by?: string | null
          to_person?: string | null
        }
        Update: {
          created_at?: string
          event_type?: string
          evidence_id?: string
          firm_id?: string
          from_person?: string | null
          id?: string
          location?: string | null
          matter_id?: string
          notes?: string | null
          occurred_at?: string
          recorded_by?: string | null
          to_person?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evidence_custody_item_fk"
            columns: ["evidence_id", "matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matter_evidence_items"
            referencedColumns: ["id", "matter_id", "firm_id"]
          },
          {
            foreignKeyName: "matter_evidence_custody_events_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
        ]
      }
      matter_evidence_items: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          document_id: string | null
          evidence_type: string
          exhibit_reference: string | null
          firm_id: string
          id: string
          matter_id: string
          obtained_on: string | null
          received_by: string | null
          source_name: string | null
          source_reference: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          document_id?: string | null
          evidence_type?: string
          exhibit_reference?: string | null
          firm_id: string
          id?: string
          matter_id: string
          obtained_on?: string | null
          received_by?: string | null
          source_name?: string | null
          source_reference?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          document_id?: string | null
          evidence_type?: string
          exhibit_reference?: string | null
          firm_id?: string
          id?: string
          matter_id?: string
          obtained_on?: string | null
          received_by?: string | null
          source_name?: string | null
          source_reference?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "evidence_document_firm_fk"
            columns: ["document_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "evidence_matter_firm_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "matter_evidence_items_firm_id_fkey"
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
          email: string | null
          firm_id: string
          id: string
          matter_id: string
          name: string
          notes: string | null
          phone: string | null
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          firm_id: string
          id?: string
          matter_id: string
          name: string
          notes?: string | null
          phone?: string | null
          role?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          firm_id?: string
          id?: string
          matter_id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          role?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_parties_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_parties_matter_firm_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      matter_requirement_history: {
        Row: {
          actor_id: string | null
          after_state: NonNullable<Json>
          before_state: Json | null
          created_at: string
          event_type: string
          firm_id: string
          id: string
          matter_id: string
          requirement_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after_state: NonNullable<Json>
          before_state?: Json | null
          created_at?: string
          event_type: string
          firm_id: string
          id?: string
          matter_id: string
          requirement_id: string
        }
        Update: {
          actor_id?: string | null
          after_state?: NonNullable<Json>
          before_state?: Json | null
          created_at?: string
          event_type?: string
          firm_id?: string
          id?: string
          matter_id?: string
          requirement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_requirement_history_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_requirement_history_requirement_fk"
            columns: ["requirement_id", "matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matter_requirements"
            referencedColumns: ["id", "matter_id", "firm_id"]
          },
        ]
      }
      matter_requirement_sources: {
        Row: {
          created_at: string
          detached_at: string | null
          detached_by: string | null
          firm_id: string
          id: string
          linked_by: string | null
          matter_id: string
          requirement_id: string
          source_label: string
          source_record_id: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detached_at?: string | null
          detached_by?: string | null
          firm_id: string
          id?: string
          linked_by?: string | null
          matter_id: string
          requirement_id: string
          source_label: string
          source_record_id: string
          source_type: string
        }
        Update: {
          created_at?: string
          detached_at?: string | null
          detached_by?: string | null
          firm_id?: string
          id?: string
          linked_by?: string | null
          matter_id?: string
          requirement_id?: string
          source_label?: string
          source_record_id?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_requirement_sources_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_requirement_sources_matter_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "matter_requirement_sources_requirement_fk"
            columns: ["requirement_id", "matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matter_requirements"
            referencedColumns: ["id", "matter_id", "firm_id"]
          },
        ]
      }
      matter_requirements: {
        Row: {
          activation_state: string
          applicability_state: string
          assigned_to: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_at: string | null
          expected_at: string | null
          firm_id: string
          follow_up_at: string | null
          id: string
          matter_event_id: string | null
          matter_id: string
          origin: string
          progress_state: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          review_at: string | null
          template_id: string | null
          template_key: string | null
          template_review_decision: string | null
          template_reviewed_at: string | null
          template_reviewed_by: string | null
          template_reviewed_version: number | null
          template_version: number | null
          time_zone: string | null
          timing_sources: NonNullable<Json>
          title: string
          updated_at: string
          waiting_on: string | null
        }
        ComputedFields: never
        Insert: {
          activation_state?: string
          applicability_state?: string
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_at?: string | null
          expected_at?: string | null
          firm_id: string
          follow_up_at?: string | null
          id?: string
          matter_event_id?: string | null
          matter_id: string
          origin?: string
          progress_state?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          review_at?: string | null
          template_id?: string | null
          template_key?: string | null
          template_review_decision?: string | null
          template_reviewed_at?: string | null
          template_reviewed_by?: string | null
          template_reviewed_version?: number | null
          template_version?: number | null
          time_zone?: string | null
          timing_sources?: NonNullable<Json>
          title: string
          updated_at?: string
          waiting_on?: string | null
        }
        Update: {
          activation_state?: string
          applicability_state?: string
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_at?: string | null
          expected_at?: string | null
          firm_id?: string
          follow_up_at?: string | null
          id?: string
          matter_event_id?: string | null
          matter_id?: string
          origin?: string
          progress_state?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          review_at?: string | null
          template_id?: string | null
          template_key?: string | null
          template_review_decision?: string | null
          template_reviewed_at?: string | null
          template_reviewed_by?: string | null
          template_reviewed_version?: number | null
          template_version?: number | null
          time_zone?: string | null
          timing_sources?: NonNullable<Json>
          title?: string
          updated_at?: string
          waiting_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matter_requirements_event_fk"
            columns: ["matter_event_id", "matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matter_events"
            referencedColumns: ["id", "matter_id", "firm_id"]
          },
          {
            foreignKeyName: "matter_requirements_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_requirements_matter_firm_fk"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "matter_requirements_template_identity_fk"
            columns: ["template_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "firm_requirement_templates"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      matter_time_entries: {
        Row: {
          billable: boolean
          created_at: string
          description: string
          duration_minutes: number
          firm_id: string
          id: string
          matter_id: string
          updated_at: string
          user_id: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          billable?: boolean
          created_at?: string
          description: string
          duration_minutes: number
          firm_id: string
          id?: string
          matter_id: string
          updated_at?: string
          user_id: string
          work_date?: string
        }
        Update: {
          billable?: boolean
          created_at?: string
          description?: string
          duration_minutes?: number
          firm_id?: string
          id?: string
          matter_id?: string
          updated_at?: string
          user_id?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "matter_time_entries_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matter_time_entries_matter_firm_fk"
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
          idempotency_key: string | null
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
          idempotency_key?: string | null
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
          idempotency_key?: string | null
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
          client_id: string | null
          completed: boolean
          completed_at: string | null
          created_at: string
          created_by: string | null
          due_at: string | null
          enquiry_id: string | null
          firm_id: string
          id: string
          matter_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          client_id?: string | null
          completed?: boolean
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          enquiry_id?: string | null
          firm_id: string
          id?: string
          matter_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          client_id?: string | null
          completed?: boolean
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          enquiry_id?: string | null
          firm_id?: string
          id?: string
          matter_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_client_firm_fkey"
            columns: ["client_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "tasks_enquiry_id_firm_id_fkey"
            columns: ["enquiry_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "tasks_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "firms"
            referencedColumns: ["id"]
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
      time_invoice_links: {
        Row: {
          created_at: string
          firm_id: string
          hourly_cents: number
          invoice_id: string
          matter_id: string
          minutes: number
          position: number
          source_updated_at: string
          time_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          firm_id: string
          hourly_cents: number
          invoice_id: string
          matter_id: string
          minutes: number
          position: number
          source_updated_at: string
          time_id: string
        }
        Update: {
          created_at?: string
          firm_id?: string
          hourly_cents?: number
          invoice_id?: string
          matter_id?: string
          minutes?: number
          position?: number
          source_updated_at?: string
          time_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_invoice_links_invoice_id_firm_id_fkey"
            columns: ["invoice_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "firm_id"]
          },
          {
            foreignKeyName: "time_invoice_links_matter_id_firm_id_fkey"
            columns: ["matter_id", "firm_id"]
            isOneToOne: false
            referencedRelation: "matters"
            referencedColumns: ["id", "firm_id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          preferences: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          preferences: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          preferences?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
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
          _court?: string
          _ends_at?: string
          _event_id: string
          _firm_id: string
          _kind: string
          _location?: string
          _notes?: string
          _starts_at: string
          _title: string
        }
        Returns: string
      }
      ai_claim: { Args: { _ticket: string }; Returns: Json }
      ai_coverage: { Args: { _firm: string; _matter: string }; Returns: Json }
      ai_decide: {
        Args: {
          _correction: string
          _edge: string
          _expected: number
          _firm: string
          _matter: string
          _verdict: string
        }
        Returns: number
      }
      ai_finish: {
        Args: { _chunks: Json; _failure: string; _lease: string }
        Returns: boolean
      }
      ai_firm_evidence: {
        Args: { _firm: string; _query: number[]; _terms: string }
        Returns: Json
      }
      ai_graph: {
        Args: {
          _filter: string
          _firm: string
          _history: boolean
          _matter: string
          _offset: number
        }
        Returns: Json
      }
      ai_match: {
        Args: {
          _firm: string
          _matter: string
          _query: number[]
          _terms: string
        }
        Returns: Json
      }
      ai_matter_snapshot: {
        Args: { _firm: string; _matter: string }
        Returns: Json
      }
      apply_firm_requirement_template_version: {
        Args: {
          _firm_id: string
          _matter_event_id: string
          _matter_id: string
          _template_id: string
          _version: number
        }
        Returns: Json
      }
      calendar_feed_events: {
        Args: { _token: string }
        Returns: {
          client_name: string
          court: string
          ends_at: string
          id: string
          kind: string
          location: string
          matter_reference: string
          matter_title: string
          starts_at: string
          title: string
          updated_at: string
        }[]
      }
      can_access_document: {
        Args: { _document_id: string; _firm_id: string }
        Returns: boolean
      }
      can_access_matter: { Args: { _matter_id: string }; Returns: boolean }
      can_write_document_storage_object: {
        Args: { _path: string }
        Returns: boolean
      }
      client_fee_balances: {
        Args: {
          _as_of: string
          _client: string
          _firm: string
          _matter?: string
        }
        Returns: {
          currency: string
          open_invoices: number
          outstanding_cents: string
          overdue_cents: string
          overdue_invoices: number
        }[]
      }
      complete_failed_document_version_cleanup: {
        Args: { _firm_id: string; _version_id: string }
        Returns: boolean
      }
      consume_matter_ai_generation_slot: {
        Args: { _firm: string; _matter: string }
        Returns: boolean
      }
      convert_enquiry_to_client: {
        Args: {
          _client_email?: string
          _client_id?: string
          _client_mode: string
          _client_name?: string
          _client_phone?: string
          _client_type?: string
          _enquiry_id: string
          _firm_id: string
          _matter_practice_area?: string
          _matter_title?: string
        }
        Returns: Json
      }
      create_calendar_feed_token: { Args: { _firm: string }; Returns: string }
      create_document_version: {
        Args: {
          _document_id: string
          _file_size: number
          _filename: string
          _firm_id: string
          _mime_type: string
          _version_note?: string
        }
        Returns: {
          content_sha256: string | null
          document_id: string
          file_size: number | null
          firm_id: string
          id: string
          mime_type: string | null
          original_filename: string
          status: string
          storage_cleaned_at: string | null
          storage_path: string
          uploaded_at: string
          uploaded_by: string
          version_note: string | null
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "document_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_document_with_initial_version: {
        Args: {
          _category: string
          _client_id: string
          _description: string
          _file_size: number
          _filename: string
          _firm_id: string
          _folder_id: string
          _matter_id: string
          _mime_type: string
          _name: string
          _status: string
          _tags: string[]
        }
        Returns: Json
      }
      create_firm: {
        Args: { _contact_email?: string; _name: string; _phone?: string }
        Returns: string
      }
      create_firm_invoice: {
        Args: {
          _client: string
          _due_on: string
          _firm: string
          _idempotency_key: string
          _issued_on: string
          _items: Json
          _matter: string
          _notes: string
        }
        Returns: string
      }
      create_firm_requirement_template: {
        Args: {
          _appearance_type: string
          _court: string
          _description: string
          _firm_id: string
          _items: Json
          _jurisdiction: string
          _matter_type: string
          _name: string
          _procedural_stage: string
          _template_key: string
        }
        Returns: string
      }
      create_firm_requirement_template_version: {
        Args: { _firm_id: string; _items: Json; _template_id: string }
        Returns: number
      }
      create_firm_tasks_batch: {
        Args: {
          _assignee_id: string
          _firm_id: string
          _matter_id: string
          _tasks: Json
        }
        Returns: {
          assignee_id: string | null
          client_id: string | null
          completed: boolean
          completed_at: string | null
          created_at: string
          created_by: string | null
          due_at: string | null
          enquiry_id: string | null
          firm_id: string
          id: string
          matter_id: string | null
          title: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_matter_evidence_with_receipt: {
        Args: {
          _description: string
          _document_id: string
          _evidence_type: string
          _exhibit_reference: string
          _firm_id: string
          _matter_id: string
          _obtained_on: string
          _source_name: string
          _source_reference: string
          _title: string
        }
        Returns: string
      }
      crm_client_duplicate_groups: {
        Args: { _firm_id: string; _limit: number; _offset: number }
        Returns: Json
      }
      crm_client_followups_page: {
        Args: {
          _client_id: string
          _firm_id: string
          _limit: number
          _offset: number
        }
        Returns: Json
      }
      crm_pipeline_insights: {
        Args: { _days: number; _firm_id: string; _pipeline_id: string }
        Returns: Json
      }
      decide_ask_plan: {
        Args: {
          _approve: boolean
          _firm: string
          _matter: string
          _request: string
          _steps: Json
        }
        Returns: string[]
      }
      delete_matter_time_entry: {
        Args: { _entry_id: string; _firm_id: string; _matter_id: string }
        Returns: string
      }
      discovery_draft_heads: {
        Args: { _firm: string }
        Returns: {
          draft_id: string
          draft_title: string
          matter_id: string
        }[]
      }
      document_register_page: {
        Args: {
          _before_created_at?: string
          _before_id?: string
          _filters?: Json
          _firm_id: string
          _limit?: number
          _search?: string
        }
        Returns: Json
      }
      draft_time_invoice: {
        Args: {
          _client: string
          _currency: string
          _firm: string
          _issued: string
          _lines: Json
          _matter: string
          _notes: string
          _tax: number
        }
        Returns: string
      }
      drafting_read: {
        Args: {
          _draft: string
          _firm: string
          _matter: string
          _revision: number
        }
        Returns: Json
      }
      drafting_save: {
        Args: {
          _body: Json
          _draft: string
          _expected: number
          _firm: string
          _matter: string
          _title: string
        }
        Returns: number
      }
      evidence_task_create: {
        Args: {
          _assignee: string
          _due: string
          _firm: string
          _generation: string
          _matter: string
          _ordinal: number
          _task: string
          _title: string
          _version: string
        }
        Returns: string
      }
      evidence_task_links: {
        Args: { _firm: string; _tasks: string[] }
        Returns: Json
      }
      export_document_register: {
        Args: { _filters: Json; _firm_id: string; _search: string }
        Returns: Json
      }
      fail_document_version: {
        Args: { _firm_id: string; _version_id: string }
        Returns: undefined
      }
      finalize_document_version: {
        Args: { _firm_id: string; _version_id: string }
        Returns: {
          content_sha256: string | null
          document_id: string
          file_size: number | null
          firm_id: string
          id: string
          mime_type: string | null
          original_filename: string
          status: string
          storage_cleaned_at: string | null
          storage_path: string
          uploaded_at: string
          uploaded_by: string
          version_note: string | null
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "document_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      find_accessible_document_duplicates: {
        Args: {
          _content_sha256: string
          _exclude_document_id?: string
          _firm_id: string
        }
        Returns: {
          client_id: string
          created_at: string
          document_id: string
          document_name: string
          matter_id: string
        }[]
      }
      get_firm_analytics: {
        Args: { _firm_id: string; _from: string; _to: string }
        Returns: Json
      }
      get_firm_billing_defaults: { Args: { _firm: string }; Returns: Json }
      get_firm_billing_summary: {
        Args: { _firm_id: string }
        Returns: {
          outstanding_cents: number
          outstanding_invoices: number
          overdue_cents: number
          overdue_invoices: number
        }[]
      }
      get_firm_billing_summary_by_currency: {
        Args: { _firm_id: string }
        Returns: {
          currency: string
          outstanding_cents: number
          outstanding_invoices: number
          overdue_cents: number
          overdue_invoices: number
        }[]
      }
      get_firm_document_defaults: { Args: { _firm: string }; Returns: Json }
      get_firm_invoice_items: {
        Args: { _firm: string; _invoice: string }
        Returns: {
          description: string
          id: string
          line_total_cents: number
          position: number
          quantity: number
          unit_price_cents: number
        }[]
      }
      get_firm_member_directory: {
        Args: { _firm_id: string }
        Returns: {
          created_at: string
          email: string
          full_name: string
          id: string
          role: Database["public"]["Enums"]["firm_role"]
          status: Database["public"]["Enums"]["membership_status"]
          user_id: string
        }[]
      }
      get_firm_settings: { Args: { _firm: string }; Returns: Json }
      get_firm_settings_history: { Args: { _firm: string }; Returns: Json }
      get_invoice_payment_totals: {
        Args: { _firm_id: string; _invoice_ids: string[] }
        Returns: {
          invoice_id: string
          paid_cents: number
        }[]
      }
      get_matter_time_entries: {
        Args: { _firm_id: string; _matter_ids: string[] }
        Returns: Json
      }
      get_matters_without_future_date: {
        Args: { _firm_id: string }
        Returns: {
          id: string
          reference: string
          status: string
          title: string
        }[]
      }
      has_firm_role: {
        Args: {
          _firm: string
          _roles: Database["public"]["Enums"]["firm_role"][]
        }
        Returns: boolean
      }
      intake_claim: { Args: Record<PropertyKey, never>; Returns: Json }
      intake_finish: {
        Args: { _lease: string; _verdict: string }
        Returns: boolean
      }
      intake_prepare: {
        Args: {
          _digest: string
          _filename: string
          _firm: string
          _item: string
          _matter: string
          _size: number
        }
        Returns: Json
      }
      is_firm_member: { Args: { _firm: string }; Returns: boolean }
      issue_firm_invoice: {
        Args: { _firm: string; _invoice: string }
        Returns: string
      }
      mark_failed_document_version_cleaned: {
        Args: { _firm_id: string; _version_id: string }
        Returns: boolean
      }
      public_intake_firm: {
        Args: { _firm: string }
        Returns: {
          name: string
          phone: string
        }[]
      }
      publish_firm_requirement_template_version: {
        Args: { _firm_id: string; _template_id: string; _version: number }
        Returns: number
      }
      record_cost_revision: {
        Args: {
          _action: string
          _client: string
          _currency: string
          _expected: number
          _firm: string
          _matter: string
          _note: string
          _plan: Json
        }
        Returns: string
      }
      record_document_download_link: {
        Args: { _document_id: string; _firm_id: string; _version_id: string }
        Returns: undefined
      }
      record_document_preview_link: {
        Args: { _document_id: string; _firm_id: string; _version_id: string }
        Returns: undefined
      }
      record_document_version_checksum: {
        Args: { _content_sha256: string; _firm_id: string; _version_id: string }
        Returns: undefined
      }
      record_failed_document_file_removal: {
        Args: { _firm_id: string; _version_id: string }
        Returns: undefined
      }
      record_invoice_payment:
        | {
            Args: {
              _amount_cents: number
              _firm_id: string
              _invoice_id: string
              _method: string
              _paid_on: string
            }
            Returns: string
          }
        | {
            Args: {
              _amount_cents: number
              _firm_id: string
              _idempotency_key: string
              _invoice_id: string
              _method: string
              _paid_on: string
            }
            Returns: string
          }
      record_matter_ai_access: {
        Args: {
          _firm: string
          _matter: string
          _phase: string
          _versions: string[]
        }
        Returns: string
      }
      record_matter_time_entry: {
        Args: {
          _billable?: boolean
          _description: string
          _duration_minutes: number
          _firm_id: string
          _matter_id: string
          _work_date: string
        }
        Returns: Json
      }
      record_sign_in: { Args: Record<PropertyKey, never>; Returns: undefined }
      review_matter_requirement_template_item: {
        Args: {
          _decision: string
          _firm_id: string
          _matter_id: string
          _requirement_id: string
          _version: number
        }
        Returns: Json
      }
      revoke_calendar_feed_token: {
        Args: { _firm: string }
        Returns: undefined
      }
      save_crm_client_contact: {
        Args: {
          _archived: boolean
          _client_id: string
          _email: string
          _expected_updated_at: string
          _firm_id: string
          _id: string
          _is_primary: boolean
          _name: string
          _notes: string
          _phone: string
          _relationship: string
        }
        Returns: string
      }
      save_crm_pipeline_configuration: {
        Args: {
          _description: string
          _expected_updated_at: string
          _firm_id: string
          _is_active: boolean
          _is_default: boolean
          _name: string
          _pipeline_id: string
          _practice_areas: string[]
          _stages: Json
        }
        Returns: string
      }
      save_firm_settings: {
        Args: { _firm: string; _section: string; _value: Json }
        Returns: Json
      }
      search_ask_history: {
        Args: {
          _firm: string
          _matters: boolean
          _offset: number
          _term: string
        }
        Returns: {
          at_time: string
          id: string
          matter: string
          questions: string[]
          title: string
        }[]
      }
      search_firm_documents: {
        Args: {
          _before_created_at?: string
          _before_id?: string
          _firm_id: string
          _limit?: number
          _search?: string
        }
        Returns: Json
      }
      set_matter_access: {
        Args: {
          _firm_id: string
          _matter_id: string
          _restricted: boolean
          _user_ids?: string[]
        }
        Returns: undefined
      }
      submit_public_enquiry: {
        Args: {
          _email: string
          _firm: string
          _message: string
          _name: string
          _phone: string
          _urgent?: boolean
          _website?: string
        }
        Returns: boolean
      }
      update_firm_requirement_template_draft: {
        Args: {
          _firm_id: string
          _items: Json
          _template_id: string
          _version: number
        }
        Returns: number
      }
      update_matter_time_entry: {
        Args: {
          _billable: boolean
          _description: string
          _duration_minutes: number
          _entry_id: string
          _firm_id: string
          _matter_id: string
          _work_date: string
        }
        Returns: Json
      }
      valid_document_tags: { Args: { _tags: string[] }; Returns: boolean }
      workspace_discovery: {
        Args: { _firm: string; _terms: string }
        Returns: Json
      }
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
