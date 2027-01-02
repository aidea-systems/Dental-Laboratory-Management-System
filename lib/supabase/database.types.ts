export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2";
  };
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          after: Json | null;
          before: Json | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: string;
          laboratory_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: string;
          laboratory_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: string;
          laboratory_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_log_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      backup_runs: {
        Row: {
          byte_count: number | null;
          destination: string | null;
          error: string | null;
          file_count: number | null;
          finished_at: string;
          id: string;
          row_count: number | null;
          started_at: string;
          status: string;
          table_count: number | null;
        };
        ComputedFields: never;
        Insert: {
          byte_count?: number | null;
          destination?: string | null;
          error?: string | null;
          file_count?: number | null;
          finished_at?: string;
          id?: string;
          row_count?: number | null;
          started_at: string;
          status: string;
          table_count?: number | null;
        };
        Update: {
          byte_count?: number | null;
          destination?: string | null;
          error?: string | null;
          file_count?: number | null;
          finished_at?: string;
          id?: string;
          row_count?: number | null;
          started_at?: string;
          status?: string;
          table_count?: number | null;
        };
        Relationships: [];
      };
      clinic_prices: {
        Row: {
          clinic_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          laboratory_id: string;
          price: number | null;
          updated_at: string;
          updated_by: string | null;
          work_type_id: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          laboratory_id?: string;
          price?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          work_type_id: string;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          laboratory_id?: string;
          price?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          work_type_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clinic_prices_clinic_connected";
            columns: ["laboratory_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "laboratory_clinics";
            referencedColumns: ["laboratory_id", "clinic_id"];
          },
          {
            foreignKeyName: "clinic_prices_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clinic_prices_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clinic_prices_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clinic_prices_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clinic_prices_work_type_id_fkey";
            columns: ["work_type_id"];
            isOneToOne: false;
            referencedRelation: "work_types";
            referencedColumns: ["id"];
          },
        ];
      };
      clinics: {
        Row: {
          address: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          id: string;
          independent_since: string | null;
          is_active: boolean;
          kind: string;
          name: string;
          oib: string | null;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          independent_since?: string | null;
          is_active?: boolean;
          kind?: string;
          name: string;
          oib?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          independent_since?: string | null;
          is_active?: boolean;
          kind?: string;
          name?: string;
          oib?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clinics_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      comment_reads: {
        Row: {
          channel: Database["public"]["Enums"]["comment_channel"];
          job_id: string;
          last_seq: number;
          profile_id: string;
          read_at: string;
        };
        ComputedFields: never;
        Insert: {
          channel: Database["public"]["Enums"]["comment_channel"];
          job_id: string;
          last_seq?: number;
          profile_id: string;
          read_at?: string;
        };
        Update: {
          channel?: Database["public"]["Enums"]["comment_channel"];
          job_id?: string;
          last_seq?: number;
          profile_id?: string;
          read_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comment_reads_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comment_reads_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      connection_attempts: {
        Row: {
          attempted_at: string;
          id: string;
          profile_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempted_at?: string;
          id?: string;
          profile_id: string;
        };
        Update: {
          attempted_at?: string;
          id?: string;
          profile_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "connection_attempts_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      connection_codes: {
        Row: {
          changed_at: string;
          changed_by: string | null;
          clinic_id: string | null;
          code: string;
          id: string;
          laboratory_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          changed_at?: string;
          changed_by?: string | null;
          clinic_id?: string | null;
          code: string;
          id?: string;
          laboratory_id?: string | null;
        };
        Update: {
          changed_at?: string;
          changed_by?: string | null;
          clinic_id?: string | null;
          code?: string;
          id?: string;
          laboratory_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "connection_codes_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connection_codes_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: true;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connection_codes_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: true;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      correction_instructions: {
        Row: {
          correction_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          instruction: string;
          job_id: string;
          laboratory_id: string;
          stage_id: string;
        };
        ComputedFields: never;
        Insert: {
          correction_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instruction: string;
          job_id: string;
          laboratory_id?: string;
          stage_id: string;
        };
        Update: {
          correction_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instruction?: string;
          job_id?: string;
          laboratory_id?: string;
          stage_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "correction_instructions_correction_id_fkey";
            columns: ["correction_id"];
            isOneToOne: true;
            referencedRelation: "correction_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_instructions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_instructions_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_instructions_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_instructions_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "job_stages";
            referencedColumns: ["id"];
          },
        ];
      };
      correction_requests: {
        Row: {
          clinic_id: string;
          created_at: string;
          decline_reason: string | null;
          dentist_id: string;
          description: string;
          id: string;
          job_id: string;
          laboratory_id: string;
          request_key: string;
          requested_by: string;
          resolved_at: string | null;
          resolved_by: string | null;
          source: Database["public"]["Enums"]["decision_source"];
          status: Database["public"]["Enums"]["correction_status"];
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          decline_reason?: string | null;
          dentist_id: string;
          description: string;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          request_key: string;
          requested_by: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          source: Database["public"]["Enums"]["decision_source"];
          status?: Database["public"]["Enums"]["correction_status"];
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          decline_reason?: string | null;
          dentist_id?: string;
          description?: string;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          request_key?: string;
          requested_by?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          source?: Database["public"]["Enums"]["decision_source"];
          status?: Database["public"]["Enums"]["correction_status"];
        };
        Relationships: [
          {
            foreignKeyName: "correction_requests_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_requests_dentist_id_fkey";
            columns: ["dentist_id"];
            isOneToOne: false;
            referencedRelation: "dentists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_requests_job_in_clinic";
            columns: ["job_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id", "clinic_id"];
          },
          {
            foreignKeyName: "correction_requests_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_requests_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "correction_requests_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      counters: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          key: string;
          laboratory_id: string | null;
          updated_at: string;
          value: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key: string;
          laboratory_id?: string | null;
          updated_at?: string;
          value?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key?: string;
          laboratory_id?: string | null;
          updated_at?: string;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "counters_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "counters_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      deadline_notices: {
        Row: {
          created_at: string;
          deadline: string;
          id: string;
          job_id: string;
          kind: string;
          laboratory_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deadline: string;
          id?: string;
          job_id: string;
          kind: string;
          laboratory_id?: string;
        };
        Update: {
          created_at?: string;
          deadline?: string;
          id?: string;
          job_id?: string;
          kind?: string;
          laboratory_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deadline_notices_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deadline_notices_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      declarations: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          invoice_id: string;
          issued_on: string | null;
          laboratory_id: string;
          number: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          invoice_id: string;
          issued_on?: string | null;
          laboratory_id?: string;
          number: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          invoice_id?: string;
          issued_on?: string | null;
          laboratory_id?: string;
          number?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "declarations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "declarations_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: true;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "declarations_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "declarations_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      deliveries: {
        Row: {
          clinic_id: string;
          confirmed_by: string | null;
          created_at: string;
          created_by: string | null;
          delivered_at: string | null;
          id: string;
          is_current: boolean;
          job_id: string;
          laboratory_id: string;
          method: Database["public"]["Enums"]["delivery_method"] | null;
          status: Database["public"]["Enums"]["delivery_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          confirmed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          delivered_at?: string | null;
          id?: string;
          is_current?: boolean;
          job_id: string;
          laboratory_id?: string;
          method?: Database["public"]["Enums"]["delivery_method"] | null;
          status?: Database["public"]["Enums"]["delivery_status"];
          updated_at?: string;
        };
        Update: {
          clinic_id?: string;
          confirmed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          delivered_at?: string | null;
          id?: string;
          is_current?: boolean;
          job_id?: string;
          laboratory_id?: string;
          method?: Database["public"]["Enums"]["delivery_method"] | null;
          status?: Database["public"]["Enums"]["delivery_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deliveries_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deliveries_confirmed_by_fkey";
            columns: ["confirmed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deliveries_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deliveries_job_in_clinic";
            columns: ["job_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id", "clinic_id"];
          },
          {
            foreignKeyName: "deliveries_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      dentists: {
        Row: {
          clinic_id: string;
          created_at: string;
          created_by: string | null;
          email: string | null;
          full_name: string;
          id: string;
          is_active: boolean;
          phone: string | null;
          profile_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          full_name: string;
          id?: string;
          is_active?: boolean;
          phone?: string | null;
          profile_id?: string | null;
          updated_at?: string;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          full_name?: string;
          id?: string;
          is_active?: boolean;
          phone?: string | null;
          profile_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dentists_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dentists_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dentists_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      external_comments: {
        Row: {
          author_id: string;
          body: string;
          clinic_id: string;
          created_at: string;
          from_laboratory: boolean;
          id: string;
          job_id: string;
          laboratory_id: string;
          seq: number;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          body: string;
          clinic_id: string;
          created_at?: string;
          from_laboratory: boolean;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          seq?: never;
        };
        Update: {
          author_id?: string;
          body?: string;
          clinic_id?: string;
          created_at?: string;
          from_laboratory?: boolean;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          seq?: never;
        };
        Relationships: [
          {
            foreignKeyName: "external_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "external_comments_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "external_comments_job_in_clinic";
            columns: ["job_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id", "clinic_id"];
          },
          {
            foreignKeyName: "external_comments_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      external_costs: {
        Row: {
          amount: number;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          cost_date: string;
          created_at: string;
          created_by: string | null;
          description: string;
          id: string;
          job_id: string;
          laboratory_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cost_date: string;
          created_at?: string;
          created_by?: string | null;
          description: string;
          id?: string;
          job_id: string;
          laboratory_id?: string;
        };
        Update: {
          amount?: number;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cost_date?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "external_costs_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "external_costs_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "external_costs_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "external_costs_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      internal_comments: {
        Row: {
          author_id: string;
          body: string;
          created_at: string;
          id: string;
          job_id: string;
          laboratory_id: string;
          seq: number;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          body: string;
          created_at?: string;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          seq?: never;
        };
        Update: {
          author_id?: string;
          body?: string;
          created_at?: string;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          seq?: never;
        };
        Relationships: [
          {
            foreignKeyName: "internal_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "internal_comments_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "internal_comments_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      internal_files: {
        Row: {
          bucket: string;
          completed_at: string | null;
          created_at: string;
          extension: string;
          id: string;
          job_id: string;
          laboratory_id: string;
          mime_type: string | null;
          original_name: string;
          purged_at: string | null;
          size_bytes: number;
          status: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          bucket?: string;
          completed_at?: string | null;
          created_at?: string;
          extension: string;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          mime_type?: string | null;
          original_name: string;
          purged_at?: string | null;
          size_bytes: number;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          uploaded_by: string;
        };
        Update: {
          bucket?: string;
          completed_at?: string | null;
          created_at?: string;
          extension?: string;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          mime_type?: string | null;
          original_name?: string;
          purged_at?: string | null;
          size_bytes?: number;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "internal_files_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "internal_files_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "internal_files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_transactions: {
        Row: {
          created_at: string;
          created_by: string | null;
          employee_id: string | null;
          id: string;
          job_id: string | null;
          laboratory_id: string;
          lot_id: string;
          material_id: string;
          quantity_change: number;
          reason: string | null;
          reverses_id: string | null;
          stage_id: string | null;
          type: Database["public"]["Enums"]["inventory_transaction_type"];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          employee_id?: string | null;
          id?: string;
          job_id?: string | null;
          laboratory_id?: string;
          lot_id: string;
          material_id: string;
          quantity_change: number;
          reason?: string | null;
          reverses_id?: string | null;
          stage_id?: string | null;
          type: Database["public"]["Enums"]["inventory_transaction_type"];
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          employee_id?: string | null;
          id?: string;
          job_id?: string | null;
          laboratory_id?: string;
          lot_id?: string;
          material_id?: string;
          quantity_change?: number;
          reason?: string | null;
          reverses_id?: string | null;
          stage_id?: string | null;
          type?: Database["public"]["Enums"]["inventory_transaction_type"];
        };
        Relationships: [
          {
            foreignKeyName: "inventory_transactions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_employee_id_fkey";
            columns: ["employee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_lot_id_fkey";
            columns: ["lot_id"];
            isOneToOne: false;
            referencedRelation: "material_lots";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_reverses_id_fkey";
            columns: ["reverses_id"];
            isOneToOne: true;
            referencedRelation: "inventory_transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_transactions_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "job_stages";
            referencedColumns: ["id"];
          },
        ];
      };
      invitations: {
        Row: {
          can_create_jobs: boolean;
          clinic_id: string | null;
          created_at: string;
          created_by: string | null;
          dentist_id: string | null;
          email: string;
          expires_at: string;
          full_name: string;
          id: string;
          laboratory_id: string | null;
          phone: string | null;
          revoked_at: string | null;
          role: Database["public"]["Enums"]["user_role"];
          token_hash: string;
          used_at: string | null;
          used_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          can_create_jobs?: boolean;
          clinic_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          dentist_id?: string | null;
          email: string;
          expires_at: string;
          full_name: string;
          id?: string;
          laboratory_id?: string | null;
          phone?: string | null;
          revoked_at?: string | null;
          role: Database["public"]["Enums"]["user_role"];
          token_hash: string;
          used_at?: string | null;
          used_by?: string | null;
        };
        Update: {
          can_create_jobs?: boolean;
          clinic_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          dentist_id?: string | null;
          email?: string;
          expires_at?: string;
          full_name?: string;
          id?: string;
          laboratory_id?: string | null;
          phone?: string | null;
          revoked_at?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          token_hash?: string;
          used_at?: string | null;
          used_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "invitations_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_dentist_id_fkey";
            columns: ["dentist_id"];
            isOneToOne: false;
            referencedRelation: "dentists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_used_by_fkey";
            columns: ["used_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_email_addresses: {
        Row: {
          created_at: string;
          created_by: string | null;
          email: string;
          id: string;
          laboratory_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          email: string;
          id?: string;
          laboratory_id?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          email?: string;
          id?: string;
          laboratory_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_email_addresses_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_email_addresses_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_email_items: {
        Row: {
          email_id: string;
          id: string;
          invoice_id: string;
          laboratory_id: string;
        };
        ComputedFields: never;
        Insert: {
          email_id: string;
          id?: string;
          invoice_id: string;
          laboratory_id?: string;
        };
        Update: {
          email_id?: string;
          id?: string;
          invoice_id?: string;
          laboratory_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_email_items_email_id_fkey";
            columns: ["email_id"];
            isOneToOne: false;
            referencedRelation: "invoice_emails";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_email_items_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_email_items_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_emails: {
        Row: {
          created_at: string;
          created_by: string | null;
          failure: string | null;
          finished_at: string | null;
          id: string;
          laboratory_id: string;
          note: string | null;
          provider_id: string | null;
          recipient: string;
          request_key: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          failure?: string | null;
          finished_at?: string | null;
          id?: string;
          laboratory_id?: string;
          note?: string | null;
          provider_id?: string | null;
          recipient: string;
          request_key: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          failure?: string | null;
          finished_at?: string | null;
          id?: string;
          laboratory_id?: string;
          note?: string | null;
          provider_id?: string | null;
          recipient?: string;
          request_key?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_emails_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_emails_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_items: {
        Row: {
          amount: number;
          created_at: string;
          created_by: string | null;
          dentist_name: string | null;
          description: string;
          id: string;
          invoice_id: string;
          job_id: string;
          job_number: string;
          laboratory_id: string;
          lines: Json | null;
          position: number;
          voided: boolean;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          created_by?: string | null;
          dentist_name?: string | null;
          description: string;
          id?: string;
          invoice_id: string;
          job_id: string;
          job_number: string;
          laboratory_id?: string;
          lines?: Json | null;
          position: number;
          voided?: boolean;
        };
        Update: {
          amount?: number;
          created_at?: string;
          created_by?: string | null;
          dentist_name?: string | null;
          description?: string;
          id?: string;
          invoice_id?: string;
          job_id?: string;
          job_number?: string;
          laboratory_id?: string;
          lines?: Json | null;
          position?: number;
          voided?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_items_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_items_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_items_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_settings: {
        Row: {
          footer_note: string | null;
          id: string;
          issuer_address: string | null;
          issuer_contact: string | null;
          issuer_iban: string | null;
          issuer_name: string | null;
          issuer_oib: string | null;
          laboratory_id: string;
          number_format: string;
          payment_days: number | null;
          singleton: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          footer_note?: string | null;
          id?: string;
          issuer_address?: string | null;
          issuer_contact?: string | null;
          issuer_iban?: string | null;
          issuer_name?: string | null;
          issuer_oib?: string | null;
          laboratory_id?: string;
          number_format?: string;
          payment_days?: number | null;
          singleton?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          footer_note?: string | null;
          id?: string;
          issuer_address?: string | null;
          issuer_contact?: string | null;
          issuer_iban?: string | null;
          issuer_name?: string | null;
          issuer_oib?: string | null;
          laboratory_id?: string;
          number_format?: string;
          payment_days?: number | null;
          singleton?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_settings_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: true;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          amount: number;
          bucket: string;
          clinic_id: string;
          clinic_name: string;
          completed_at: string | null;
          created_at: string;
          customer_address: string | null;
          customer_oib: string | null;
          delivery_date: string | null;
          due_date: string | null;
          footer_note: string | null;
          id: string;
          issue_date: string;
          issuer_address: string | null;
          issuer_contact: string | null;
          issuer_iban: string | null;
          issuer_name: string | null;
          issuer_oib: string | null;
          kind: string;
          laboratory_id: string;
          mime_type: string | null;
          note: string | null;
          number: string;
          original_name: string;
          request_key: string | null;
          size_bytes: number;
          source: string;
          statement_id: string | null;
          status: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          updated_at: string;
          uploaded_by: string | null;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bucket?: string;
          clinic_id: string;
          clinic_name: string;
          completed_at?: string | null;
          created_at?: string;
          customer_address?: string | null;
          customer_oib?: string | null;
          delivery_date?: string | null;
          due_date?: string | null;
          footer_note?: string | null;
          id?: string;
          issue_date: string;
          issuer_address?: string | null;
          issuer_contact?: string | null;
          issuer_iban?: string | null;
          issuer_name?: string | null;
          issuer_oib?: string | null;
          kind?: string;
          laboratory_id?: string;
          mime_type?: string | null;
          note?: string | null;
          number: string;
          original_name: string;
          request_key?: string | null;
          size_bytes: number;
          source?: string;
          statement_id?: string | null;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          updated_at?: string;
          uploaded_by?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          amount?: number;
          bucket?: string;
          clinic_id?: string;
          clinic_name?: string;
          completed_at?: string | null;
          created_at?: string;
          customer_address?: string | null;
          customer_oib?: string | null;
          delivery_date?: string | null;
          due_date?: string | null;
          footer_note?: string | null;
          id?: string;
          issue_date?: string;
          issuer_address?: string | null;
          issuer_contact?: string | null;
          issuer_iban?: string | null;
          issuer_name?: string | null;
          issuer_oib?: string | null;
          kind?: string;
          laboratory_id?: string;
          mime_type?: string | null;
          note?: string | null;
          number?: string;
          original_name?: string;
          request_key?: string | null;
          size_bytes?: number;
          source?: string;
          statement_id?: string | null;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path?: string;
          updated_at?: string;
          uploaded_by?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_clinic_connected";
            columns: ["laboratory_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "laboratory_clinics";
            referencedColumns: ["laboratory_id", "clinic_id"];
          },
          {
            foreignKeyName: "invoices_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_statement_id_fkey";
            columns: ["statement_id"];
            isOneToOne: false;
            referencedRelation: "statements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_voided_by_fkey";
            columns: ["voided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      job_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          details: NonNullable<Json>;
          id: string;
          job_id: string;
          laboratory_id: string;
          type: string;
          visible_to_dentist: boolean;
          visible_to_employees: boolean;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          type: string;
          visible_to_dentist?: boolean;
          visible_to_employees?: boolean;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          type?: string;
          visible_to_dentist?: boolean;
          visible_to_employees?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "job_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_events_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_events_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      job_file_versions: {
        Row: {
          bucket: string;
          completed_at: string | null;
          created_at: string;
          description: string | null;
          extension: string;
          file_id: string;
          id: string;
          is_final: boolean;
          laboratory_id: string;
          mime_type: string | null;
          original_name: string;
          purged_at: string | null;
          size_bytes: number;
          status: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          uploaded_by: string;
          version: number | null;
        };
        ComputedFields: never;
        Insert: {
          bucket?: string;
          completed_at?: string | null;
          created_at?: string;
          description?: string | null;
          extension: string;
          file_id: string;
          id?: string;
          is_final?: boolean;
          laboratory_id?: string;
          mime_type?: string | null;
          original_name: string;
          purged_at?: string | null;
          size_bytes: number;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          uploaded_by: string;
          version?: number | null;
        };
        Update: {
          bucket?: string;
          completed_at?: string | null;
          created_at?: string;
          description?: string | null;
          extension?: string;
          file_id?: string;
          id?: string;
          is_final?: boolean;
          laboratory_id?: string;
          mime_type?: string | null;
          original_name?: string;
          purged_at?: string | null;
          size_bytes?: number;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path?: string;
          uploaded_by?: string;
          version?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "job_file_versions_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "job_files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_file_versions_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_file_versions_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      job_files: {
        Row: {
          category: Database["public"]["Enums"]["file_category"];
          clinic_id: string;
          created_at: string;
          created_by: string | null;
          from_clinic: boolean;
          id: string;
          job_id: string;
          laboratory_id: string;
          name: string;
          purged_at: string | null;
          updated_at: string;
          visibility: Database["public"]["Enums"]["file_visibility"];
        };
        ComputedFields: never;
        Insert: {
          category: Database["public"]["Enums"]["file_category"];
          clinic_id: string;
          created_at?: string;
          created_by?: string | null;
          from_clinic?: boolean;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          name: string;
          purged_at?: string | null;
          updated_at?: string;
          visibility?: Database["public"]["Enums"]["file_visibility"];
        };
        Update: {
          category?: Database["public"]["Enums"]["file_category"];
          clinic_id?: string;
          created_at?: string;
          created_by?: string | null;
          from_clinic?: boolean;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          name?: string;
          purged_at?: string | null;
          updated_at?: string;
          visibility?: Database["public"]["Enums"]["file_visibility"];
        };
        Relationships: [
          {
            foreignKeyName: "job_files_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_files_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_files_job_in_clinic";
            columns: ["job_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id", "clinic_id"];
          },
          {
            foreignKeyName: "job_files_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      job_financials: {
        Row: {
          clinic_id: string;
          created_at: string;
          created_by: string | null;
          due_date: string | null;
          id: string;
          job_id: string;
          laboratory_id: string;
          price: number | null;
          price_lines: Json | null;
          price_source: Database["public"]["Enums"]["price_source"] | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          created_by?: string | null;
          due_date?: string | null;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          price?: number | null;
          price_lines?: Json | null;
          price_source?: Database["public"]["Enums"]["price_source"] | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          created_by?: string | null;
          due_date?: string | null;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          price?: number | null;
          price_lines?: Json | null;
          price_source?: Database["public"]["Enums"]["price_source"] | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "job_financials_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_financials_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_financials_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: true;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_financials_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_financials_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      job_inquiry_messages: {
        Row: {
          body: string;
          created_at: string;
          created_by: string | null;
          id: string;
          job_id: string;
          kind: Database["public"]["Enums"]["inquiry_message_kind"];
          laboratory_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id: string;
          kind: Database["public"]["Enums"]["inquiry_message_kind"];
          laboratory_id?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id?: string;
          kind?: Database["public"]["Enums"]["inquiry_message_kind"];
          laboratory_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "job_inquiry_messages_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_inquiry_messages_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_inquiry_messages_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      job_lab_instructions: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          instruction: string | null;
          job_id: string;
          laboratory_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instruction?: string | null;
          job_id: string;
          laboratory_id?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instruction?: string | null;
          job_id?: string;
          laboratory_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "job_lab_instructions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_lab_instructions_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: true;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_lab_instructions_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      job_patient_data: {
        Row: {
          case_description: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          job_id: string;
          laboratory_id: string;
          patient_name: string | null;
          patient_reference: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          case_description?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          patient_name?: string | null;
          patient_reference?: string | null;
          updated_at?: string;
        };
        Update: {
          case_description?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          patient_name?: string | null;
          patient_reference?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "job_patient_data_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_patient_data_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: true;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_patient_data_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      job_stages: {
        Row: {
          assignee_id: string | null;
          completed_at: string | null;
          completed_by: string | null;
          completion_key: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          job_id: string;
          kind: Database["public"]["Enums"]["stage_kind"];
          laboratory_id: string;
          name: string;
          note: string | null;
          paused_from: Database["public"]["Enums"]["stage_status"] | null;
          round: number;
          sequence: number;
          started_at: string | null;
          status: Database["public"]["Enums"]["stage_status"];
          updated_at: string;
          work_type_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          assignee_id?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          completion_key?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          job_id: string;
          kind?: Database["public"]["Enums"]["stage_kind"];
          laboratory_id?: string;
          name: string;
          note?: string | null;
          paused_from?: Database["public"]["Enums"]["stage_status"] | null;
          round?: number;
          sequence: number;
          started_at?: string | null;
          status?: Database["public"]["Enums"]["stage_status"];
          updated_at?: string;
          work_type_id?: string | null;
        };
        Update: {
          assignee_id?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          completion_key?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          job_id?: string;
          kind?: Database["public"]["Enums"]["stage_kind"];
          laboratory_id?: string;
          name?: string;
          note?: string | null;
          paused_from?: Database["public"]["Enums"]["stage_status"] | null;
          round?: number;
          sequence?: number;
          started_at?: string | null;
          status?: Database["public"]["Enums"]["stage_status"];
          updated_at?: string;
          work_type_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "job_stages_assignee_id_fkey";
            columns: ["assignee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_stages_completed_by_fkey";
            columns: ["completed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_stages_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_stages_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_stages_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_stages_work_type_id_fkey";
            columns: ["work_type_id"];
            isOneToOne: false;
            referencedRelation: "work_types";
            referencedColumns: ["id"];
          },
        ];
      };
      job_work_types: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          job_id: string;
          laboratory_id: string;
          position: number;
          quantity: number;
          work_type_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          position: number;
          quantity?: number;
          work_type_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          position?: number;
          quantity?: number;
          work_type_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "job_work_types_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_work_types_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_work_types_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_work_types_work_type_id_fkey";
            columns: ["work_type_id"];
            isOneToOne: false;
            referencedRelation: "work_types";
            referencedColumns: ["id"];
          },
        ];
      };
      jobs: {
        Row: {
          archived_at: string | null;
          clinic_id: string;
          closed_at: string | null;
          closed_reason: Database["public"]["Enums"]["job_closed_reason"] | null;
          completed_at: string | null;
          correction_from: Database["public"]["Enums"]["job_status"] | null;
          created_at: string;
          created_by: string | null;
          current_stage_name: string | null;
          deadline: string | null;
          dentist_id: string;
          description: string | null;
          expected_date: string | null;
          id: string;
          laboratory_id: string;
          needs_info: boolean;
          number: string;
          priority: Database["public"]["Enums"]["job_priority"];
          received_date: string;
          requested_date: string | null;
          status: Database["public"]["Enums"]["job_status"];
          template_id: string | null;
          updated_at: string;
          work_type_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          clinic_id: string;
          closed_at?: string | null;
          closed_reason?: Database["public"]["Enums"]["job_closed_reason"] | null;
          completed_at?: string | null;
          correction_from?: Database["public"]["Enums"]["job_status"] | null;
          created_at?: string;
          created_by?: string | null;
          current_stage_name?: string | null;
          deadline?: never;
          dentist_id: string;
          description?: string | null;
          expected_date?: string | null;
          id?: string;
          laboratory_id?: string;
          needs_info?: boolean;
          number: string;
          priority?: Database["public"]["Enums"]["job_priority"];
          received_date?: string;
          requested_date?: string | null;
          status: Database["public"]["Enums"]["job_status"];
          template_id?: string | null;
          updated_at?: string;
          work_type_id: string;
        };
        Update: {
          archived_at?: string | null;
          clinic_id?: string;
          closed_at?: string | null;
          closed_reason?: Database["public"]["Enums"]["job_closed_reason"] | null;
          completed_at?: string | null;
          correction_from?: Database["public"]["Enums"]["job_status"] | null;
          created_at?: string;
          created_by?: string | null;
          current_stage_name?: string | null;
          deadline?: never;
          dentist_id?: string;
          description?: string | null;
          expected_date?: string | null;
          id?: string;
          laboratory_id?: string;
          needs_info?: boolean;
          number?: string;
          priority?: Database["public"]["Enums"]["job_priority"];
          received_date?: string;
          requested_date?: string | null;
          status?: Database["public"]["Enums"]["job_status"];
          template_id?: string | null;
          updated_at?: string;
          work_type_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "jobs_clinic_connected";
            columns: ["laboratory_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "laboratory_clinics";
            referencedColumns: ["laboratory_id", "clinic_id"];
          },
          {
            foreignKeyName: "jobs_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_dentist_in_clinic";
            columns: ["dentist_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "dentists";
            referencedColumns: ["id", "clinic_id"];
          },
          {
            foreignKeyName: "jobs_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "production_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_work_type_id_fkey";
            columns: ["work_type_id"];
            isOneToOne: false;
            referencedRelation: "work_types";
            referencedColumns: ["id"];
          },
        ];
      };
      laboratories: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          name: string;
          tier: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          tier?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          tier?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "laboratories_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      laboratory_clinics: {
        Row: {
          clinic_id: string;
          connected_at: string;
          connected_by: string | null;
          disconnected_at: string | null;
          disconnected_by: string | null;
          id: string;
          laboratory_id: string;
          shares_invoices: boolean;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          connected_at?: string;
          connected_by?: string | null;
          disconnected_at?: string | null;
          disconnected_by?: string | null;
          id?: string;
          laboratory_id: string;
          shares_invoices?: boolean;
        };
        Update: {
          clinic_id?: string;
          connected_at?: string;
          connected_by?: string | null;
          disconnected_at?: string | null;
          disconnected_by?: string | null;
          id?: string;
          laboratory_id?: string;
          shares_invoices?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "laboratory_clinics_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "laboratory_clinics_connected_by_fkey";
            columns: ["connected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "laboratory_clinics_disconnected_by_fkey";
            columns: ["disconnected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "laboratory_clinics_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      login_attempts: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          origin: string;
          subject: string;
          succeeded: boolean;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          origin: string;
          subject: string;
          succeeded: boolean;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          origin?: string;
          subject?: string;
          succeeded?: boolean;
        };
        Relationships: [];
      };
      logos: {
        Row: {
          bucket: string;
          clinic_id: string | null;
          completed_at: string | null;
          created_at: string;
          id: string;
          is_current: boolean;
          laboratory_id: string | null;
          size_bytes: number;
          status: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          bucket?: string;
          clinic_id?: string | null;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          is_current?: boolean;
          laboratory_id?: string | null;
          size_bytes: number;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          uploaded_by: string;
        };
        Update: {
          bucket?: string;
          clinic_id?: string | null;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          is_current?: boolean;
          laboratory_id?: string | null;
          size_bytes?: number;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "logos_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "logos_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "logos_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      lot_costs: {
        Row: {
          from_purchases: boolean;
          id: string;
          laboratory_id: string;
          lot_id: string;
          supplier: string | null;
          unit_cost: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          from_purchases?: boolean;
          id?: string;
          laboratory_id?: string;
          lot_id: string;
          supplier?: string | null;
          unit_cost?: number | null;
          updated_at?: string;
        };
        Update: {
          from_purchases?: boolean;
          id?: string;
          laboratory_id?: string;
          lot_id?: string;
          supplier?: string | null;
          unit_cost?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lot_costs_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lot_costs_lot_id_fkey";
            columns: ["lot_id"];
            isOneToOne: true;
            referencedRelation: "material_lots";
            referencedColumns: ["id"];
          },
        ];
      };
      material_lots: {
        Row: {
          created_at: string;
          created_by: string | null;
          expired_use_allowed: boolean;
          expiry_date: string | null;
          id: string;
          laboratory_id: string;
          lot_number: string;
          material_id: string;
          needs_review: boolean;
          negative_allowed: boolean;
          received_qty: number;
          remaining_qty: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expired_use_allowed?: boolean;
          expiry_date?: string | null;
          id?: string;
          laboratory_id?: string;
          lot_number: string;
          material_id: string;
          needs_review?: boolean;
          negative_allowed?: boolean;
          received_qty?: number;
          remaining_qty?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expired_use_allowed?: boolean;
          expiry_date?: string | null;
          id?: string;
          laboratory_id?: string;
          lot_number?: string;
          material_id?: string;
          needs_review?: boolean;
          negative_allowed?: boolean;
          received_qty?: number;
          remaining_qty?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "material_lots_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "material_lots_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "material_lots_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
        ];
      };
      material_purchases: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          laboratory_id: string;
          lot_id: string;
          purchase_date: string;
          quantity: number;
          supplier: string;
          transaction_id: string;
          unit_price: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          laboratory_id?: string;
          lot_id: string;
          purchase_date: string;
          quantity: number;
          supplier: string;
          transaction_id: string;
          unit_price: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          laboratory_id?: string;
          lot_id?: string;
          purchase_date?: string;
          quantity?: number;
          supplier?: string;
          transaction_id?: string;
          unit_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: "material_purchases_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "material_purchases_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "material_purchases_lot_id_fkey";
            columns: ["lot_id"];
            isOneToOne: false;
            referencedRelation: "material_lots";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "material_purchases_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: true;
            referencedRelation: "inventory_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      materials: {
        Row: {
          category: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          is_active: boolean;
          laboratory_id: string;
          manufacturer: string | null;
          min_stock: number | null;
          name: string;
          needs_review: boolean;
          unit: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          laboratory_id?: string;
          manufacturer?: string | null;
          min_stock?: number | null;
          name: string;
          needs_review?: boolean;
          unit: string;
          updated_at?: string;
        };
        Update: {
          category?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          laboratory_id?: string;
          manufacturer?: string | null;
          min_stock?: number | null;
          name?: string;
          needs_review?: boolean;
          unit?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "materials_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "materials_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      note_phrases: {
        Row: {
          body: string;
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          laboratory_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          laboratory_id?: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          laboratory_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "note_phrases_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "note_phrases_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          job_id: string | null;
          payload: NonNullable<Json>;
          read_at: string | null;
          recipient_id: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id?: string | null;
          payload?: NonNullable<Json>;
          read_at?: string | null;
          recipient_id: string;
          type: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id?: string | null;
          payload?: NonNullable<Json>;
          read_at?: string | null;
          recipient_id?: string;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_allocations: {
        Row: {
          amount: number;
          created_at: string;
          created_by: string | null;
          id: string;
          job_id: string;
          laboratory_id: string;
          payment_id: string;
          work_type_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          payment_id: string;
          work_type_id?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          payment_id?: string;
          work_type_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_allocations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_allocations_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_allocations_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_allocations_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_allocations_work_type_id_fkey";
            columns: ["work_type_id"];
            isOneToOne: false;
            referencedRelation: "work_types";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount: number;
          clinic_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          invoice_number: string | null;
          invoice_pending: boolean;
          kind: Database["public"]["Enums"]["payment_kind"];
          laboratory_id: string;
          method: Database["public"]["Enums"]["payment_method"];
          note: string | null;
          paid_on: string;
          request_key: string | null;
          reverses_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          clinic_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          invoice_number?: string | null;
          invoice_pending?: boolean;
          kind?: Database["public"]["Enums"]["payment_kind"];
          laboratory_id?: string;
          method: Database["public"]["Enums"]["payment_method"];
          note?: string | null;
          paid_on: string;
          request_key?: string | null;
          reverses_id?: string | null;
        };
        Update: {
          amount?: number;
          clinic_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          invoice_number?: string | null;
          invoice_pending?: boolean;
          kind?: Database["public"]["Enums"]["payment_kind"];
          laboratory_id?: string;
          method?: Database["public"]["Enums"]["payment_method"];
          note?: string | null;
          paid_on?: string;
          request_key?: string | null;
          reverses_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_clinic_connected";
            columns: ["laboratory_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "laboratory_clinics";
            referencedColumns: ["laboratory_id", "clinic_id"];
          },
          {
            foreignKeyName: "payments_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_reverses_id_fkey";
            columns: ["reverses_id"];
            isOneToOne: true;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
        ];
      };
      production_templates: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          is_active: boolean;
          laboratory_id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          laboratory_id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          laboratory_id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "production_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "production_templates_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          can_create_jobs: boolean;
          created_at: string;
          created_by: string | null;
          email: string;
          full_name: string;
          id: string;
          laboratory_id: string | null;
          phone: string | null;
          requested_clinic_name: string | null;
          role: Database["public"]["Enums"]["user_role"];
          status: Database["public"]["Enums"]["account_status"];
          updated_at: string;
          view_only: boolean;
        };
        ComputedFields: never;
        Insert: {
          can_create_jobs?: boolean;
          created_at?: string;
          created_by?: string | null;
          email: string;
          full_name: string;
          id: string;
          laboratory_id?: string | null;
          phone?: string | null;
          requested_clinic_name?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          status?: Database["public"]["Enums"]["account_status"];
          updated_at?: string;
          view_only?: boolean;
        };
        Update: {
          can_create_jobs?: boolean;
          created_at?: string;
          created_by?: string | null;
          email?: string;
          full_name?: string;
          id?: string;
          laboratory_id?: string | null;
          phone?: string | null;
          requested_clinic_name?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          status?: Database["public"]["Enums"]["account_status"];
          updated_at?: string;
          view_only?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      prototype_reviews: {
        Row: {
          clinic_id: string;
          correction_id: string | null;
          decided_at: string | null;
          decided_by: string | null;
          dentist_id: string | null;
          id: string;
          job_id: string;
          laboratory_id: string;
          note: string | null;
          requested_at: string;
          requested_by: string | null;
          result: Database["public"]["Enums"]["review_result"];
          round: number;
          source: Database["public"]["Enums"]["decision_source"] | null;
          stage_id: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          correction_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          dentist_id?: string | null;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          note?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          result?: Database["public"]["Enums"]["review_result"];
          round: number;
          source?: Database["public"]["Enums"]["decision_source"] | null;
          stage_id: string;
        };
        Update: {
          clinic_id?: string;
          correction_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          dentist_id?: string | null;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          note?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          result?: Database["public"]["Enums"]["review_result"];
          round?: number;
          source?: Database["public"]["Enums"]["decision_source"] | null;
          stage_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "prototype_reviews_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prototype_reviews_correction_fkey";
            columns: ["correction_id"];
            isOneToOne: false;
            referencedRelation: "correction_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prototype_reviews_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prototype_reviews_dentist_id_fkey";
            columns: ["dentist_id"];
            isOneToOne: false;
            referencedRelation: "dentists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prototype_reviews_job_in_clinic";
            columns: ["job_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id", "clinic_id"];
          },
          {
            foreignKeyName: "prototype_reviews_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prototype_reviews_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prototype_reviews_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "job_stages";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_documents: {
        Row: {
          bucket: string;
          completed_at: string | null;
          created_at: string;
          extension: string;
          id: string;
          laboratory_id: string;
          mime_type: string | null;
          original_name: string;
          purchase_id: string;
          size_bytes: number;
          status: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          bucket?: string;
          completed_at?: string | null;
          created_at?: string;
          extension: string;
          id?: string;
          laboratory_id?: string;
          mime_type?: string | null;
          original_name: string;
          purchase_id: string;
          size_bytes: number;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path: string;
          uploaded_by?: string | null;
        };
        Update: {
          bucket?: string;
          completed_at?: string | null;
          created_at?: string;
          extension?: string;
          id?: string;
          laboratory_id?: string;
          mime_type?: string | null;
          original_name?: string;
          purchase_id?: string;
          size_bytes?: number;
          status?: Database["public"]["Enums"]["file_upload_status"];
          storage_path?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_documents_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_documents_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "material_purchases";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_documents_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_orders: {
        Row: {
          cancelled_at: string | null;
          cancelled_by: string | null;
          clinic_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          invoice_id: string | null;
          items: Json | null;
          job_id: string | null;
          laboratory_id: string;
          number: string;
          order_date: string;
        };
        ComputedFields: never;
        Insert: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          clinic_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          invoice_id?: string | null;
          items?: Json | null;
          job_id?: string | null;
          laboratory_id?: string;
          number: string;
          order_date: string;
        };
        Update: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          clinic_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          invoice_id?: string | null;
          items?: Json | null;
          job_id?: string | null;
          laboratory_id?: string;
          number?: string;
          order_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_orders_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: true;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      retention_settings: {
        Row: {
          category: Database["public"]["Enums"]["retention_category"];
          id: string;
          laboratory_id: string;
          updated_at: string;
          updated_by: string | null;
          years: number | null;
        };
        ComputedFields: never;
        Insert: {
          category: Database["public"]["Enums"]["retention_category"];
          id?: string;
          laboratory_id?: string;
          updated_at?: string;
          updated_by?: string | null;
          years?: number | null;
        };
        Update: {
          category?: Database["public"]["Enums"]["retention_category"];
          id?: string;
          laboratory_id?: string;
          updated_at?: string;
          updated_by?: string | null;
          years?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "retention_settings_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "retention_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      salary_records: {
        Row: {
          amount: number | null;
          created_at: string;
          created_by: string | null;
          employee_id: string;
          id: string;
          laboratory_id: string;
          month: string;
          note: string | null;
          paid_out: number | null;
          updated_at: string;
          updated_by: string | null;
          working_hours: number | null;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          created_at?: string;
          created_by?: string | null;
          employee_id: string;
          id?: string;
          laboratory_id?: string;
          month: string;
          note?: string | null;
          paid_out?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          working_hours?: number | null;
        };
        Update: {
          amount?: number | null;
          created_at?: string;
          created_by?: string | null;
          employee_id?: string;
          id?: string;
          laboratory_id?: string;
          month?: string;
          note?: string | null;
          paid_out?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          working_hours?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "salary_records_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "salary_records_employee_id_fkey";
            columns: ["employee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "salary_records_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "salary_records_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      settings: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          key: string;
          laboratory_id: string;
          updated_at: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key: string;
          laboratory_id?: string;
          updated_at?: string;
          value: NonNullable<Json>;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key?: string;
          laboratory_id?: string;
          updated_at?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "settings_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "settings_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      stage_assignments: {
        Row: {
          created_at: string;
          created_by: string | null;
          from_profile_id: string | null;
          id: string;
          job_id: string;
          kind: Database["public"]["Enums"]["stage_assignment_kind"];
          laboratory_id: string;
          reason: string | null;
          stage_id: string;
          to_profile_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          from_profile_id?: string | null;
          id?: string;
          job_id: string;
          kind: Database["public"]["Enums"]["stage_assignment_kind"];
          laboratory_id?: string;
          reason?: string | null;
          stage_id: string;
          to_profile_id?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          from_profile_id?: string | null;
          id?: string;
          job_id?: string;
          kind?: Database["public"]["Enums"]["stage_assignment_kind"];
          laboratory_id?: string;
          reason?: string | null;
          stage_id?: string;
          to_profile_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "stage_assignments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_assignments_from_profile_id_fkey";
            columns: ["from_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_assignments_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_assignments_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_assignments_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "job_stages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_assignments_to_profile_id_fkey";
            columns: ["to_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      statement_jobs: {
        Row: {
          added_at: string;
          added_by: string | null;
          id: string;
          job_id: string;
          laboratory_id: string;
          removed_at: string | null;
          removed_by: string | null;
          statement_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by?: string | null;
          id?: string;
          job_id: string;
          laboratory_id?: string;
          removed_at?: string | null;
          removed_by?: string | null;
          statement_id: string;
        };
        Update: {
          added_at?: string;
          added_by?: string | null;
          id?: string;
          job_id?: string;
          laboratory_id?: string;
          removed_at?: string | null;
          removed_by?: string | null;
          statement_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "statement_jobs_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "statement_jobs_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "statement_jobs_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "statement_jobs_removed_by_fkey";
            columns: ["removed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "statement_jobs_statement_id_fkey";
            columns: ["statement_id"];
            isOneToOne: false;
            referencedRelation: "statements";
            referencedColumns: ["id"];
          },
        ];
      };
      statements: {
        Row: {
          cancelled_at: string | null;
          cancelled_by: string | null;
          clinic_id: string;
          created_at: string;
          created_by: string | null;
          dentist_id: string;
          id: string;
          laboratory_id: string;
          number: string;
          request_key: string;
        };
        ComputedFields: never;
        Insert: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          clinic_id: string;
          created_at?: string;
          created_by?: string | null;
          dentist_id: string;
          id?: string;
          laboratory_id?: string;
          number: string;
          request_key: string;
        };
        Update: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          clinic_id?: string;
          created_at?: string;
          created_by?: string | null;
          dentist_id?: string;
          id?: string;
          laboratory_id?: string;
          number?: string;
          request_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "statements_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "statements_clinic_connected";
            columns: ["laboratory_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "laboratory_clinics";
            referencedColumns: ["laboratory_id", "clinic_id"];
          },
          {
            foreignKeyName: "statements_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "statements_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "statements_dentist_in_clinic";
            columns: ["dentist_id", "clinic_id"];
            isOneToOne: false;
            referencedRelation: "dentists";
            referencedColumns: ["id", "clinic_id"];
          },
          {
            foreignKeyName: "statements_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
      template_stages: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          kind: Database["public"]["Enums"]["stage_kind"];
          laboratory_id: string;
          name: string;
          sequence: number;
          template_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["stage_kind"];
          laboratory_id?: string;
          name: string;
          sequence: number;
          template_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["stage_kind"];
          laboratory_id?: string;
          name?: string;
          sequence?: number;
          template_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "template_stages_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "template_stages_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "template_stages_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "production_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      work_types: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          laboratory_id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          laboratory_id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          laboratory_id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "work_types_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "work_types_laboratory_id_fkey";
            columns: ["laboratory_id"];
            isOneToOne: false;
            referencedRelation: "laboratories";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_inquiry: {
        Args: {
          p_expected_date?: string;
          p_job_id: string;
          p_lab_instruction?: string;
          p_priority?: Database["public"]["Enums"]["job_priority"];
          p_template_id: string;
        };
        Returns: undefined;
      };
      accept_simple_inquiry: {
        Args: {
          p_expected_date?: string;
          p_job_id: string;
          p_lab_instruction?: string;
          p_price: number;
          p_priority?: Database["public"]["Enums"]["job_priority"];
        };
        Returns: undefined;
      };
      add_external_cost: {
        Args: {
          p_amount: number;
          p_cost_date?: string;
          p_description: string;
          p_job_id: string;
        };
        Returns: string;
      };
      add_stage_material: {
        Args: { p_lot_id: string; p_quantity: number; p_stage_id: string };
        Returns: undefined;
      };
      add_statement_jobs: {
        Args: { p_job_ids: string[]; p_statement_id: string };
        Returns: undefined;
      };
      adjust_stock: {
        Args: {
          p_allow_negative?: boolean;
          p_lot_id: string;
          p_new_quantity: number;
          p_reason: string;
        };
        Returns: undefined;
      };
      allocate_credit: {
        Args: { p_allocations: Json; p_clinic_id: string };
        Returns: undefined;
      };
      answer_inquiry_info: {
        Args: { p_job_id: string; p_message: string };
        Returns: undefined;
      };
      approve_dentist: {
        Args: {
          p_clinic_id?: string;
          p_dentist_id?: string;
          p_new_clinic_name?: string;
          p_profile_id: string;
        };
        Returns: string;
      };
      approve_prototype: {
        Args: {
          p_review_id: string;
          p_source?: Database["public"]["Enums"]["decision_source"];
        };
        Returns: undefined;
      };
      archive_job: { Args: { p_job_id: string }; Returns: undefined };
      backup_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          last_error: string;
          last_ok_at: string;
          last_run_at: string;
          max_age_hours: number;
          state: string;
        }[];
      };
      before_request: { Args: Record<PropertyKey, never>; Returns: undefined };
      bootstrap_admin: { Args: { p_user_id: string }; Returns: undefined };
      bootstrap_owner: { Args: { p_user_id: string }; Returns: undefined };
      cancel_external_cost: {
        Args: { p_cost_id: string; p_reason: string };
        Returns: undefined;
      };
      cancel_file_upload: { Args: { p_version_id: string }; Returns: boolean };
      cancel_internal_file: { Args: { p_file_id: string }; Returns: undefined };
      cancel_invoice: { Args: { p_invoice_id: string }; Returns: undefined };
      cancel_job_order: { Args: { p_order_id: string }; Returns: undefined };
      cancel_purchase_document: {
        Args: { p_document_id: string };
        Returns: undefined;
      };
      cancel_statement: { Args: { p_statement_id: string }; Returns: undefined };
      cash_without_invoice: {
        Args: Record<PropertyKey, never>;
        Returns: {
          amount: number;
          clinic_id: string;
          clinic_name: string;
          job_numbers: string[];
          paid_on: string;
          payment_id: string;
        }[];
      };
      clinic_debt: {
        Args: Record<PropertyKey, never>;
        Returns: {
          due_date: string;
          job_id: string;
          job_number: string;
          laboratory_name: string;
          outstanding: number;
          overdue: boolean;
          paid: number;
          price: number;
          work_type_name: string;
        }[];
      };
      clinic_finance: {
        Args: { p_clinic_id: string };
        Returns: {
          credit: number;
          invoiced: number;
          jobs_value: number;
          outstanding: number;
          overdue: number;
          paid: number;
          unpaid_jobs: number;
          unpriced_jobs: number;
        }[];
      };
      clinic_invoice_file: {
        Args: { p_invoice_id: string };
        Returns: {
          bucket_name: string;
          file_name: string;
          object_path: string;
        }[];
      };
      clinic_invoices: {
        Args: Record<PropertyKey, never>;
        Returns: {
          amount: number;
          due_date: string;
          file_name: string;
          invoice_id: string;
          issue_date: string;
          kind: string;
          laboratory_name: string;
          number: string;
          order_number: string;
          outstanding: number;
          overdue: boolean;
          paid: number;
          payment_status: string;
          voided: boolean;
        }[];
      };
      clinic_job_price: { Args: { p_job_id: string }; Returns: number };
      clinic_open_jobs: {
        Args: { p_clinic_id: string };
        Returns: {
          due_date: string;
          is_closed: boolean;
          job_id: string;
          job_number: string;
          outstanding: number;
          overdue: boolean;
          paid: number;
          price: number;
          received_date: string;
          status: Database["public"]["Enums"]["job_status"];
          work_type_id: string;
          work_type_name: string;
        }[];
      };
      clinic_order_document: { Args: { p_invoice_id: string }; Returns: Json };
      clinic_payments: {
        Args: { p_clinic_id: string; p_limit?: number };
        Returns: {
          amount: number;
          created_at: string;
          invoice_number: string;
          invoice_pending: boolean;
          job_numbers: string[];
          method: Database["public"]["Enums"]["payment_method"];
          note: string;
          paid_on: string;
          payment_id: string;
          reversal_reason: string;
          reversed: boolean;
          reversed_on: string;
          unallocated: number;
        }[];
      };
      clinic_settled_jobs: { Args: Record<PropertyKey, never>; Returns: string[] };
      clinic_statements: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_on: string;
          dentist_name: string;
          invoice_number: string;
          invoiced: boolean;
          job_id: string;
          job_number: string;
          job_status: Database["public"]["Enums"]["job_status"];
          laboratory_name: string;
          number: string;
          order_numbers: string;
          paid: number;
          patient_name: string;
          price: number;
          statement_id: string;
          work_type: string;
          work_type_id: string;
        }[];
      };
      complete_stage: {
        Args: {
          p_materials?: Json;
          p_next_assignee_id?: string;
          p_note: string;
          p_request_id: string;
          p_stage_id: string;
          p_work_type_id?: string;
        };
        Returns: undefined;
      };
      connect_by_code: {
        Args: { p_code: string };
        Returns: {
          outcome: string;
          party_name: string;
        }[];
      };
      create_clinic: {
        Args: {
          p_address?: string;
          p_email?: string;
          p_kind: string;
          p_name: string;
          p_oib?: string;
          p_person_email: string;
          p_person_name: string;
          p_person_phone?: string;
          p_phone?: string;
          p_token_hash: string;
        };
        Returns: string;
      };
      create_invitation: {
        Args: {
          p_can_create_jobs?: boolean;
          p_clinic_id?: string;
          p_dentist_id?: string;
          p_email: string;
          p_full_name: string;
          p_laboratory_id?: string;
          p_phone?: string;
          p_role: Database["public"]["Enums"]["user_role"];
          p_token_hash: string;
        };
        Returns: string;
      };
      create_invoice: {
        Args: {
          p_delivery_date?: string;
          p_due_date?: string;
          p_job_ids: string[];
          p_note?: string;
          p_parts?: Json;
          p_request_key: string;
          p_statement_id: string;
        };
        Returns: string;
      };
      create_job: {
        Args: {
          p_case_description?: string;
          p_clinic_id: string;
          p_dentist_id: string;
          p_description?: string;
          p_expected_date?: string;
          p_lab_instruction?: string;
          p_patient_name?: string;
          p_patient_reference?: string;
          p_priority?: Database["public"]["Enums"]["job_priority"];
          p_requested_date?: string;
          p_template_id: string;
          p_work_type_id: string;
          p_work_types?: Json;
        };
        Returns: string;
      };
      create_job_order: {
        Args: { p_job_id: string; p_work_type_ids: string[] };
        Returns: string;
      };
      create_laboratory: {
        Args: {
          p_name: string;
          p_owner_email: string;
          p_owner_name: string;
          p_owner_phone?: string;
          p_tier?: string;
          p_token_hash: string;
        };
        Returns: string;
      };
      create_material: {
        Args: {
          p_category?: string;
          p_description?: string;
          p_manufacturer?: string;
          p_min_stock?: number;
          p_name: string;
          p_unit: string;
        };
        Returns: string;
      };
      create_simple_job: {
        Args: {
          p_case_description?: string;
          p_clinic_id: string;
          p_dentist_id: string;
          p_description?: string;
          p_expected_date?: string;
          p_lab_instruction?: string;
          p_patient_name?: string;
          p_patient_reference?: string;
          p_price: number;
          p_priority?: Database["public"]["Enums"]["job_priority"];
          p_requested_date?: string;
          p_work_type_id: string;
          p_work_types?: Json;
        };
        Returns: string;
      };
      create_statement: {
        Args: { p_job_ids: string[]; p_request_key: string };
        Returns: string;
      };
      current_logo: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bucket_name: string;
          logo_id: string;
          object_path: string;
        }[];
      };
      declaration_document: { Args: { p_invoice_id: string }; Returns: Json };
      delete_expired_job_files: {
        Args: { p_confirm: string; p_job_id: string };
        Returns: {
          bucket: string;
          object_path: string;
        }[];
      };
      delete_expired_patient_data: {
        Args: { p_confirm: string; p_job_id: string };
        Returns: undefined;
      };
      duplicate_template: {
        Args: { p_name: string; p_template_id: string };
        Returns: string;
      };
      end_connection: { Args: { p_connection_id: string }; Returns: undefined };
      external_conversations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          job_id: string;
          job_number: string;
          last_at: string;
          last_body: string;
          last_from_laboratory: boolean;
          unread_count: number;
        }[];
      };
      fail_invoice_email: {
        Args: { p_email_id: string; p_failure: string };
        Returns: undefined;
      };
      finance_clinics: {
        Args: Record<PropertyKey, never>;
        Returns: {
          clinic_id: string;
          clinic_name: string;
          credit: number;
          outstanding: number;
          overdue: number;
          unpaid_jobs: number;
        }[];
      };
      finance_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          cash_without_invoice: number;
          credit: number;
          outstanding: number;
          overdue: number;
          overdue_jobs: number;
          unpaid_jobs: number;
          unpriced_jobs: number;
        }[];
      };
      finish_file_upload: { Args: { p_version_id: string }; Returns: undefined };
      finish_internal_file: { Args: { p_file_id: string }; Returns: undefined };
      finish_invoice: { Args: { p_invoice_id: string }; Returns: undefined };
      finish_invoice_email: {
        Args: { p_email_id: string; p_provider_id?: string };
        Returns: undefined;
      };
      finish_logo: { Args: { p_logo_id: string }; Returns: undefined };
      finish_purchase_document: {
        Args: { p_document_id: string };
        Returns: undefined;
      };
      get_invitation: {
        Args: { p_token_hash: string };
        Returns: {
          clinic_kind: string;
          clinic_name: string;
          email: string;
          full_name: string;
          phone: string;
          role: Database["public"]["Enums"]["user_role"];
          state: string;
        }[];
      };
      invoice_clinics: {
        Args: Record<PropertyKey, never>;
        Returns: {
          clinic_id: string;
          clinic_name: string;
        }[];
      };
      invoice_document: { Args: { p_invoice_id: string }; Returns: Json };
      invoice_email_history: {
        Args: { p_invoice_ids: string[] };
        Returns: {
          invoice_id: string;
          recipient: string;
          sent_at: string;
        }[];
      };
      invoice_payment_states: {
        Args: { p_invoice_ids: string[] };
        Returns: {
          invoice_id: string;
          outstanding: number;
          overdue: boolean;
          paid: number;
          payment_status: string;
        }[];
      };
      job_finance: {
        Args: { p_job_id: string };
        Returns: {
          clinic_id: string;
          due_date: string;
          list_price: number;
          outstanding: number;
          overdue: boolean;
          paid: number;
          payment_status: string;
          price: number;
          price_source: Database["public"]["Enums"]["price_source"];
        }[];
      };
      job_form_options: { Args: Record<PropertyKey, never>; Returns: Json };
      job_history_for_dentist: {
        Args: { p_job_id: string };
        Returns: {
          actor_name: string;
          by_laboratory: boolean;
          created_at: string;
          details: Json;
          id: string;
          type: string;
        }[];
      };
      job_invoices: {
        Args: { p_job_id: string };
        Returns: {
          amount: number;
          due_date: string;
          invoice_id: string;
          issue_date: string;
          number: string;
          ready: boolean;
          voided: boolean;
        }[];
      };
      job_material_costs: {
        Args: { p_job_id: string };
        Returns: {
          cost: number;
          is_complete: boolean;
          lot_number: string;
          material_name: string;
          quantity: number;
          total_cost: number;
          unit: string;
          unit_cost: number;
        }[];
      };
      job_names: {
        Args: { p_job_ids: string[] };
        Returns: {
          clinic_name: string;
          dentist_name: string;
          job_id: string;
        }[];
      };
      job_order_document: { Args: { p_order_id: string }; Returns: Json };
      job_orders: {
        Args: { p_job_id: string };
        Returns: {
          cancelled: boolean;
          items: string;
          number: string;
          order_date: string;
          order_id: string;
          work_type_ids: string[];
        }[];
      };
      job_patient_names: {
        Args: { p_job_ids?: string[]; p_job_numbers?: string[] };
        Returns: {
          job_id: string;
          job_number: string;
          patient_name: string;
        }[];
      };
      job_payments: {
        Args: { p_job_id: string };
        Returns: {
          amount: number;
          method: Database["public"]["Enums"]["payment_method"];
          paid_on: string;
          payment_id: string;
          reversed: boolean;
        }[];
      };
      job_price_lines: {
        Args: { p_job_id: string };
        Returns: {
          amount: number;
          list_amount: number;
          name: string;
          quantity: number;
          work_type_id: string;
        }[];
      };
      jobs_without_price: {
        Args: Record<PropertyKey, never>;
        Returns: {
          clinic_name: string;
          job_id: string;
          job_number: string;
          received_date: string;
          work_type_name: string;
        }[];
      };
      login_wait: {
        Args: { p_kind: string; p_origin: string; p_subject: string };
        Returns: number;
      };
      make_demo_viewer: { Args: { p_user_id: string }; Returns: undefined };
      mark_delivered: {
        Args: {
          p_job_id: string;
          p_method?: Database["public"]["Enums"]["delivery_method"];
        };
        Returns: undefined;
      };
      mark_external_comments_read: {
        Args: { p_job_id: string };
        Returns: undefined;
      };
      mark_internal_comments_read: {
        Args: { p_job_id: string };
        Returns: undefined;
      };
      mark_prototype_ready: {
        Args: { p_note?: string; p_stage_id: string };
        Returns: string;
      };
      monthly_results: {
        Args: { p_year: number };
        Returns: {
          collected: number;
          external_costs: number;
          invoiced: number;
          materials: number;
          materials_incomplete: boolean;
          month: string;
          paid_out: number;
          salaries: number;
        }[];
      };
      my_activity: {
        Args: { p_limit?: number };
        Returns: {
          completed_at: string;
          job_number: string;
          materials: Json;
          note: string;
          stage_id: string;
          stage_name: string;
        }[];
      };
      my_connection_code: { Args: Record<PropertyKey, never>; Returns: string };
      overdue_invoices: { Args: Record<PropertyKey, never>; Returns: string[] };
      owner_dashboard: { Args: Record<PropertyKey, never>; Returns: Json };
      owner_jobs: {
        Args: {
          p_assignee_id?: string;
          p_clinic_id?: string;
          p_completed_from?: string;
          p_deadline_from?: string;
          p_deadline_to?: string;
          p_delivery?: string;
          p_descending?: boolean;
          p_due?: string;
          p_limit?: number;
          p_offset?: number;
          p_priority?: Database["public"]["Enums"]["job_priority"];
          p_query?: string;
          p_scope?: string;
          p_sort?: string;
          p_stage_key?: string;
          p_statuses?: Database["public"]["Enums"]["job_status"][];
          p_work_type_id?: string;
        };
        Returns: {
          archived_at: string;
          assignee_id: string;
          assignee_name: string;
          clinic_id: string;
          clinic_name: string;
          closed_reason: Database["public"]["Enums"]["job_closed_reason"];
          completed_at: string;
          current_stage_name: string;
          deadline: string;
          delivery_method: Database["public"]["Enums"]["delivery_method"];
          delivery_status: Database["public"]["Enums"]["delivery_status"];
          dentist_name: string;
          id: string;
          needs_info: boolean;
          number: string;
          patient_name: string;
          priority: Database["public"]["Enums"]["job_priority"];
          received_date: string;
          stage_key: string;
          stage_sequence: number;
          stage_status: Database["public"]["Enums"]["stage_status"];
          status: Database["public"]["Enums"]["job_status"];
          total: number;
          work_type_name: string;
        }[];
      };
      owner_statements: {
        Args: { p_clinic_id?: string; p_scope?: string };
        Returns: {
          cancelled: boolean;
          clinic_id: string;
          clinic_kind: string;
          clinic_name: string;
          created_on: string;
          dentist_name: string;
          invoiceable_count: number;
          job_count: number;
          number: string;
          open_count: number;
          patient_name: string;
          payable_count: number;
          statement_id: string;
        }[];
      };
      production_staff: {
        Args: Record<PropertyKey, never>;
        Returns: {
          full_name: string;
          id: string;
          is_active: boolean;
          role: Database["public"]["Enums"]["user_role"];
        }[];
      };
      reassign_stage: {
        Args: { p_assignee_id?: string; p_reason?: string; p_stage_id: string };
        Returns: undefined;
      };
      receive_material: {
        Args: {
          p_expiry_date?: string;
          p_lot_number: string;
          p_material_id: string;
          p_purchase_date?: string;
          p_quantity: number;
          p_supplier?: string;
          p_unit_price?: number;
        };
        Returns: {
          received_lot_id: string;
          recorded_purchase_id: string;
        }[];
      };
      record_backup_run: {
        Args: {
          p_byte_count?: number;
          p_destination?: string;
          p_error?: string;
          p_file_count?: number;
          p_row_count?: number;
          p_started_at: string;
          p_status: string;
          p_table_count?: number;
        };
        Returns: string;
      };
      record_export: {
        Args: { p_details?: Json; p_kind: string };
        Returns: undefined;
      };
      record_login_attempt: {
        Args: {
          p_kind: string;
          p_origin: string;
          p_subject: string;
          p_succeeded: boolean;
        };
        Returns: undefined;
      };
      record_payment: {
        Args: {
          p_allocations: Json;
          p_amount: number;
          p_clinic_id: string;
          p_invoice_number?: string;
          p_invoice_pending?: boolean;
          p_method: Database["public"]["Enums"]["payment_method"];
          p_note?: string;
          p_paid_on: string;
          p_request_key: string;
        };
        Returns: string;
      };
      redeem_invitation: {
        Args: {
          p_full_name?: string;
          p_phone?: string;
          p_token_hash: string;
          p_user_id: string;
        };
        Returns: Database["public"]["Enums"]["user_role"];
      };
      reject_dentist: { Args: { p_profile_id: string }; Returns: undefined };
      reject_inquiry: {
        Args: { p_job_id: string; p_reason: string };
        Returns: undefined;
      };
      remove_invoice_email_address: {
        Args: { p_address_id: string };
        Returns: undefined;
      };
      remove_logo: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_statement_job: {
        Args: { p_job_id: string; p_statement_id: string };
        Returns: undefined;
      };
      rename_laboratory: {
        Args: { p_laboratory_id: string; p_name: string };
        Returns: undefined;
      };
      renew_invitation: {
        Args: { p_invitation_id: string; p_token_hash: string };
        Returns: undefined;
      };
      replace_connection_code: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      request_correction: {
        Args: {
          p_description: string;
          p_job_id: string;
          p_request_key: string;
          p_source?: Database["public"]["Enums"]["decision_source"];
        };
        Returns: string;
      };
      request_inquiry_info: {
        Args: { p_job_id: string; p_message: string };
        Returns: undefined;
      };
      request_is_read_only: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      resolve_correction: {
        Args: {
          p_assignee_id?: string;
          p_correction_id: string;
          p_decision: string;
          p_explanation?: string;
          p_instruction?: string;
          p_stage_id?: string;
        };
        Returns: undefined;
      };
      restore_job: { Args: { p_job_id: string }; Returns: undefined };
      retention_jobs: {
        Args: { p_category: Database["public"]["Enums"]["retention_category"] };
        Returns: {
          clinic_name: string;
          closed_on: string;
          expired: boolean;
          expires_on: string;
          job_id: string;
          job_number: string;
        }[];
      };
      retention_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          category: Database["public"]["Enums"]["retention_category"];
          expired_count: number;
          soon_count: number;
          years: number;
        }[];
      };
      reverse_inventory_transaction: {
        Args: {
          p_allow_negative?: boolean;
          p_reason: string;
          p_transaction_id: string;
        };
        Returns: undefined;
      };
      reverse_payment: {
        Args: { p_payment_id: string; p_reason: string };
        Returns: string;
      };
      revoke_invitation: {
        Args: { p_invitation_id: string };
        Returns: undefined;
      };
      run_deadline_check: { Args: Record<PropertyKey, never>; Returns: number };
      salary_month: {
        Args: { p_month: string };
        Returns: {
          amount: number;
          employee_id: string;
          full_name: string;
          is_active: boolean;
          note: string;
          paid_out: number;
          working_hours: number;
        }[];
      };
      save_clinic_prices: {
        Args: { p_clinic_id: string; p_prices: Json };
        Returns: number;
      };
      save_declaration: {
        Args: {
          p_invoice_id: string;
          p_issued_on?: string;
          p_number: number;
        };
        Returns: number;
      };
      save_invoice_email_address: { Args: { p_email: string }; Returns: string };
      save_job_stages: {
        Args: { p_job_id: string; p_stages: Json };
        Returns: undefined;
      };
      save_salary_month: {
        Args: { p_month: string; p_rows: Json };
        Returns: number;
      };
      save_template: {
        Args: {
          p_description?: string;
          p_name?: string;
          p_stages?: Json;
          p_template_id?: string;
        };
        Returns: string;
      };
      send_external_comment: {
        Args: { p_body: string; p_job_id: string };
        Returns: string;
      };
      send_internal_comment: {
        Args: { p_body: string; p_job_id: string };
        Returns: string;
      };
      set_clinic_invoice_sharing: {
        Args: { p_clinic_id: string; p_shared: boolean };
        Returns: undefined;
      };
      set_deadline_warning_days: {
        Args: { p_days: number };
        Returns: undefined;
      };
      set_delivery_status: {
        Args: {
          p_job_id: string;
          p_method?: Database["public"]["Enums"]["delivery_method"];
          p_status?: Database["public"]["Enums"]["delivery_status"];
        };
        Returns: undefined;
      };
      set_file_shared: {
        Args: { p_file_id: string; p_shared: boolean };
        Returns: undefined;
      };
      set_final_version: {
        Args: { p_final: boolean; p_version_id: string };
        Returns: undefined;
      };
      set_invoice_settings: {
        Args: {
          p_footer_note?: string;
          p_issuer_address: string;
          p_issuer_contact?: string;
          p_issuer_iban?: string;
          p_issuer_name: string;
          p_issuer_oib: string;
          p_number_format?: string;
          p_payment_days?: number;
        };
        Returns: undefined;
      };
      set_job_creation: {
        Args: { p_allowed: boolean; p_profile_id: string };
        Returns: undefined;
      };
      set_job_price: {
        Args: { p_due_date?: string; p_job_id: string; p_price?: number };
        Returns: undefined;
      };
      set_job_price_lines: {
        Args: { p_due_date?: string; p_job_id: string; p_lines: Json };
        Returns: undefined;
      };
      set_lot_cost: {
        Args: { p_lot_id: string; p_supplier?: string; p_unit_cost: number };
        Returns: undefined;
      };
      set_payment_invoice: {
        Args: { p_invoice_number: string; p_payment_id: string };
        Returns: undefined;
      };
      set_retention_period: {
        Args: {
          p_category: Database["public"]["Enums"]["retention_category"];
          p_years?: number;
        };
        Returns: undefined;
      };
      set_user_active: {
        Args: { p_active: boolean; p_profile_id: string };
        Returns: undefined;
      };
      start_file_upload: {
        Args: {
          p_category: Database["public"]["Enums"]["file_category"];
          p_description?: string;
          p_file_id?: string;
          p_job_id: string;
          p_mime_type?: string;
          p_original_name: string;
          p_size_bytes: number;
        };
        Returns: {
          bucket_name: string;
          object_path: string;
          parent_file_id: string;
          version_id: string;
        }[];
      };
      start_internal_file: {
        Args: {
          p_job_id: string;
          p_mime_type?: string;
          p_original_name: string;
          p_size_bytes: number;
        };
        Returns: {
          bucket_name: string;
          file_id: string;
          object_path: string;
        }[];
      };
      start_invoice: {
        Args: {
          p_amount: number;
          p_clinic_id: string;
          p_due_date?: string;
          p_issue_date: string;
          p_mime_type?: string;
          p_note?: string;
          p_number: string;
          p_original_name: string;
          p_size_bytes: number;
        };
        Returns: {
          bucket_name: string;
          invoice_id: string;
          object_path: string;
        }[];
      };
      start_invoice_email: {
        Args: {
          p_invoice_ids: string[];
          p_note?: string;
          p_recipient: string;
          p_request_key: string;
        };
        Returns: {
          id: string;
          made: boolean;
          status: string;
        }[];
      };
      start_logo: {
        Args: { p_size_bytes: number };
        Returns: {
          bucket_name: string;
          logo_id: string;
          object_path: string;
        }[];
      };
      start_purchase_document: {
        Args: {
          p_mime_type?: string;
          p_original_name: string;
          p_purchase_id: string;
          p_size_bytes: number;
        };
        Returns: {
          bucket_name: string;
          document_id: string;
          object_path: string;
        }[];
      };
      start_work: { Args: { p_job_id: string }; Returns: undefined };
      statement_candidates: {
        Args: { p_clinic_id: string };
        Returns: {
          dentist_id: string;
          dentist_name: string;
          job_id: string;
          job_number: string;
          job_status: Database["public"]["Enums"]["job_status"];
          paid: number;
          patient_key: string;
          patient_name: string;
          price: number;
          work_type: string;
        }[];
      };
      statement_detail: {
        Args: { p_statement_id: string };
        Returns: {
          invoice_id: string;
          invoice_number: string;
          job_id: string;
          job_number: string;
          job_status: Database["public"]["Enums"]["job_status"];
          order_numbers: string;
          paid: number;
          patient_key: string;
          patient_name: string;
          price: number;
          work_type: string;
          work_type_id: string;
        }[];
      };
      submit_inquiry: {
        Args: {
          p_case_description?: string;
          p_description?: string;
          p_patient_name?: string;
          p_patient_reference?: string;
          p_requested_date?: string;
          p_work_type_id: string;
          p_work_types?: Json;
        };
        Returns: string;
      };
      take_over_stage: {
        Args: { p_reason: string; p_stage_id: string };
        Returns: undefined;
      };
      take_stage: {
        Args: { p_stage_id: string };
        Returns: {
          assignee_name: string;
          taken: boolean;
        }[];
      };
      unlock_laboratory: {
        Args: { p_laboratory_id: string };
        Returns: undefined;
      };
      update_inquiry: {
        Args: {
          p_case_description?: string;
          p_description?: string;
          p_job_id: string;
          p_patient_name?: string;
          p_patient_reference?: string;
          p_requested_date?: string;
          p_work_type_id: string;
          p_work_types?: Json;
        };
        Returns: undefined;
      };
      update_invoice: {
        Args: {
          p_amount: number;
          p_due_date?: string;
          p_invoice_id: string;
          p_issue_date: string;
          p_note?: string;
          p_number: string;
        };
        Returns: undefined;
      };
      update_job: {
        Args: {
          p_case_description?: string;
          p_dentist_id: string;
          p_description?: string;
          p_expected_date?: string;
          p_job_id: string;
          p_lab_instruction?: string;
          p_patient_name?: string;
          p_patient_reference?: string;
          p_priority?: Database["public"]["Enums"]["job_priority"];
          p_requested_date?: string;
          p_work_type_id: string;
          p_work_types?: Json;
        };
        Returns: undefined;
      };
      update_lot: {
        Args: {
          p_expired_use_allowed?: boolean;
          p_expiry_date?: string;
          p_lot_id: string;
        };
        Returns: undefined;
      };
      update_material: {
        Args: {
          p_category?: string;
          p_description?: string;
          p_manufacturer?: string;
          p_material_id: string;
          p_min_stock?: number;
          p_name: string;
          p_unit: string;
        };
        Returns: undefined;
      };
      update_my_clinic: {
        Args: {
          p_address?: string;
          p_email?: string;
          p_name: string;
          p_oib?: string;
          p_phone?: string;
        };
        Returns: undefined;
      };
      void_invoice: {
        Args: { p_invoice_id: string; p_reason: string };
        Returns: undefined;
      };
    };
    Enums: {
      account_status: "pending" | "active" | "rejected" | "deactivated";
      comment_channel: "external" | "internal";
      correction_status: "open" | "returned" | "declined";
      decision_source: "portal" | "phone" | "email" | "in_person";
      delivery_method: "collection" | "owner_delivery" | "courier";
      delivery_status:
        "waiting" | "completed" | "ready_for_collection" | "out_for_delivery" | "delivered";
      file_category: "stl" | "photo" | "attachment";
      file_upload_status: "pending" | "ready";
      file_visibility: "private" | "clinic";
      inquiry_message_kind: "info_request" | "info_answer" | "rejection";
      inventory_transaction_type: "receipt" | "consumption" | "adjustment" | "reversal";
      job_closed_reason: "rejected" | "cancelled";
      job_priority: "normal" | "high" | "urgent";
      job_status: "inquiry" | "started" | "correction" | "done";
      payment_kind: "payment" | "reversal";
      payment_method: "cash" | "bank_transfer";
      price_source: "price_list" | "manual";
      retention_category: "patient_data" | "job_files";
      review_result: "pending" | "approved" | "correction_requested";
      stage_assignment_kind:
        "taken" | "assigned" | "handed_over" | "taken_over" | "reassigned" | "released";
      stage_kind: "production" | "prototype_approval";
      stage_status:
        | "pending"
        | "available"
        | "in_progress"
        | "awaiting_owner"
        | "awaiting_dentist"
        | "paused"
        | "completed"
        | "superseded";
      user_role: "owner" | "employee" | "dentist" | "accountant" | "admin";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      account_status: ["pending", "active", "rejected", "deactivated"],
      comment_channel: ["external", "internal"],
      correction_status: ["open", "returned", "declined"],
      decision_source: ["portal", "phone", "email", "in_person"],
      delivery_method: ["collection", "owner_delivery", "courier"],
      delivery_status: [
        "waiting",
        "completed",
        "ready_for_collection",
        "out_for_delivery",
        "delivered",
      ],
      file_category: ["stl", "photo", "attachment"],
      file_upload_status: ["pending", "ready"],
      file_visibility: ["private", "clinic"],
      inquiry_message_kind: ["info_request", "info_answer", "rejection"],
      inventory_transaction_type: ["receipt", "consumption", "adjustment", "reversal"],
      job_closed_reason: ["rejected", "cancelled"],
      job_priority: ["normal", "high", "urgent"],
      job_status: ["inquiry", "started", "correction", "done"],
      payment_kind: ["payment", "reversal"],
      payment_method: ["cash", "bank_transfer"],
      price_source: ["price_list", "manual"],
      retention_category: ["patient_data", "job_files"],
      review_result: ["pending", "approved", "correction_requested"],
      stage_assignment_kind: [
        "taken",
        "assigned",
        "handed_over",
        "taken_over",
        "reassigned",
        "released",
      ],
      stage_kind: ["production", "prototype_approval"],
      stage_status: [
        "pending",
        "available",
        "in_progress",
        "awaiting_owner",
        "awaiting_dentist",
        "paused",
        "completed",
        "superseded",
      ],
      user_role: ["owner", "employee", "dentist", "accountant", "admin"],
    },
  },
} as const;
