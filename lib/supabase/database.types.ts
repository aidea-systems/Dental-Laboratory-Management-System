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
      notifications: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          payload: Json;
          read_at: string | null;
          recipient_id: string;
          type: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          payload?: Json;
          read_at?: string | null;
          recipient_id: string;
          type: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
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
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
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
      set_user_active: {
        Args: { p_active: boolean; p_profile_id: string };
        Returns: undefined;
      };
    };
    Enums: {
      account_status: "pending" | "active" | "rejected" | "deactivated";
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
