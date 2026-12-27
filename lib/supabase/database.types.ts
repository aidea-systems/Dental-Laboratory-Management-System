// HAND-WRITTEN in the shape `supabase gen types typescript` produces, because the generator
// needs a running Supabase (Docker), which the build machine does not have yet.
//
// Once Docker is available, replace this file with the generated one:
//   npm run db:start && npm run db:types
// and commit the result. The two must describe the same schema; if `npm run typecheck`
// fails after regenerating, this file had drifted from the migrations.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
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
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: string;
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
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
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
          is_active: boolean;
          name: string;
          oib: string | null;
          phone: string | null;
          updated_at: string;
        };
        Insert: {
          address?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          is_active?: boolean;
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
          is_active?: boolean;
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
      counters: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          key: string;
          updated_at: string;
          value: number;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key: string;
          updated_at?: string;
          value?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key?: string;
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
      invitations: {
        Row: {
          clinic_id: string | null;
          created_at: string;
          created_by: string | null;
          dentist_id: string | null;
          email: string;
          expires_at: string;
          full_name: string;
          id: string;
          phone: string | null;
          revoked_at: string | null;
          role: Database["public"]["Enums"]["user_role"];
          token_hash: string;
          used_at: string | null;
          used_by: string | null;
        };
        Insert: {
          clinic_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          dentist_id?: string | null;
          email: string;
          expires_at: string;
          full_name: string;
          id?: string;
          phone?: string | null;
          revoked_at?: string | null;
          role: Database["public"]["Enums"]["user_role"];
          token_hash: string;
          used_at?: string | null;
          used_by?: string | null;
        };
        Update: {
          clinic_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          dentist_id?: string | null;
          email?: string;
          expires_at?: string;
          full_name?: string;
          id?: string;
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
            foreignKeyName: "invitations_used_by_fkey";
            columns: ["used_by"];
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
          details: Json;
          id: string;
          job_id: string;
          type: string;
          visible_to_dentist: boolean;
          visible_to_employees: boolean;
        };
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          job_id: string;
          type: string;
          visible_to_dentist?: boolean;
          visible_to_employees?: boolean;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          job_id?: string;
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
        ];
      };
      job_lab_instructions: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          instruction: string | null;
          job_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instruction?: string | null;
          job_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instruction?: string | null;
          job_id?: string;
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
        ];
      };
      job_patient_data: {
        Row: {
          case_description: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          job_id: string;
          patient_name: string | null;
          patient_reference: string | null;
          updated_at: string;
        };
        Insert: {
          case_description?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id: string;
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
        ];
      };
      job_stages: {
        Row: {
          assignee_id: string | null;
          completed_at: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          job_id: string;
          kind: Database["public"]["Enums"]["stage_kind"];
          name: string;
          note: string | null;
          round: number;
          sequence: number;
          started_at: string | null;
          status: Database["public"]["Enums"]["stage_status"];
          updated_at: string;
        };
        Insert: {
          assignee_id?: string | null;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          job_id: string;
          kind?: Database["public"]["Enums"]["stage_kind"];
          name: string;
          note?: string | null;
          round?: number;
          sequence: number;
          started_at?: string | null;
          status?: Database["public"]["Enums"]["stage_status"];
          updated_at?: string;
        };
        Update: {
          assignee_id?: string | null;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          job_id?: string;
          kind?: Database["public"]["Enums"]["stage_kind"];
          name?: string;
          note?: string | null;
          round?: number;
          sequence?: number;
          started_at?: string | null;
          status?: Database["public"]["Enums"]["stage_status"];
          updated_at?: string;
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
        ];
      };
      jobs: {
        Row: {
          archived_at: string | null;
          clinic_id: string;
          closed_at: string | null;
          closed_reason: Database["public"]["Enums"]["job_closed_reason"] | null;
          completed_at: string | null;
          created_at: string;
          created_by: string | null;
          current_stage_name: string | null;
          deadline: string | null;
          dentist_id: string;
          description: string | null;
          expected_date: string | null;
          id: string;
          number: string;
          priority: Database["public"]["Enums"]["job_priority"];
          received_date: string;
          requested_date: string | null;
          status: Database["public"]["Enums"]["job_status"];
          template_id: string | null;
          updated_at: string;
          work_type_id: string;
        };
        Insert: {
          archived_at?: string | null;
          clinic_id: string;
          closed_at?: string | null;
          closed_reason?: Database["public"]["Enums"]["job_closed_reason"] | null;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          current_stage_name?: string | null;
          deadline?: never;
          dentist_id: string;
          description?: string | null;
          expected_date?: string | null;
          id?: string;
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
          created_at?: string;
          created_by?: string | null;
          current_stage_name?: string | null;
          deadline?: never;
          dentist_id?: string;
          description?: string | null;
          expected_date?: string | null;
          id?: string;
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
      notifications: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          job_id: string | null;
          payload: Json;
          read_at: string | null;
          recipient_id: string;
          type: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id?: string | null;
          payload?: Json;
          read_at?: string | null;
          recipient_id: string;
          type: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          job_id?: string | null;
          payload?: Json;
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
      production_templates: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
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
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          created_by: string | null;
          email: string;
          full_name: string;
          id: string;
          phone: string | null;
          requested_clinic_name: string | null;
          role: Database["public"]["Enums"]["user_role"];
          status: Database["public"]["Enums"]["account_status"];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          email: string;
          full_name: string;
          id: string;
          phone?: string | null;
          requested_clinic_name?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          status?: Database["public"]["Enums"]["account_status"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          email?: string;
          full_name?: string;
          id?: string;
          phone?: string | null;
          requested_clinic_name?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          status?: Database["public"]["Enums"]["account_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_created_by_fkey";
            columns: ["created_by"];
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
          updated_at: string;
          value: Json;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key: string;
          updated_at?: string;
          value: Json;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key?: string;
          updated_at?: string;
          value?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "settings_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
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
          name: string;
          sequence: number;
          template_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["stage_kind"];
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
          name: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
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
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      approve_dentist: {
        Args: {
          p_clinic_id?: string | null;
          p_dentist_id?: string | null;
          p_new_clinic_name?: string | null;
          p_profile_id: string;
        };
        Returns: string;
      };
      bootstrap_owner: {
        Args: { p_user_id: string };
        Returns: undefined;
      };
      create_invitation: {
        Args: {
          p_clinic_id?: string | null;
          p_dentist_id?: string | null;
          p_email: string;
          p_full_name: string;
          p_phone?: string | null;
          p_role: Database["public"]["Enums"]["user_role"];
          p_token_hash: string;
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
        };
        Returns: string;
      };
      duplicate_template: {
        Args: { p_name: string; p_template_id: string };
        Returns: string;
      };
      get_invitation: {
        Args: { p_token_hash: string };
        Returns: {
          clinic_name: string | null;
          email: string;
          full_name: string;
          phone: string | null;
          role: Database["public"]["Enums"]["user_role"];
          state: string;
        }[];
      };
      redeem_invitation: {
        Args: {
          p_full_name?: string | null;
          p_phone?: string | null;
          p_token_hash: string;
          p_user_id: string;
        };
        Returns: Database["public"]["Enums"]["user_role"];
      };
      reject_dentist: {
        Args: { p_profile_id: string };
        Returns: undefined;
      };
      renew_invitation: {
        Args: { p_invitation_id: string; p_token_hash: string };
        Returns: undefined;
      };
      revoke_invitation: {
        Args: { p_invitation_id: string };
        Returns: undefined;
      };
      save_job_stages: {
        Args: { p_job_id: string; p_stages: Json };
        Returns: undefined;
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
      set_user_active: {
        Args: { p_active: boolean; p_profile_id: string };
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
        };
        Returns: undefined;
      };
    };
    Enums: {
      account_status: "pending" | "active" | "rejected" | "deactivated";
      job_closed_reason: "rejected" | "cancelled";
      job_priority: "normal" | "high" | "urgent";
      job_status: "inquiry" | "started" | "correction" | "done";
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
      user_role: "owner" | "employee" | "dentist" | "accountant";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type PublicSchema = Database["public"];

export type Tables<Name extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][Name]["Row"];
export type TablesInsert<Name extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][Name]["Insert"];
export type TablesUpdate<Name extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][Name]["Update"];
export type Enums<Name extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][Name];
