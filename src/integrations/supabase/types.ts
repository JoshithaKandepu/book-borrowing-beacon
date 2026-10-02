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
      book_copies: {
        Row: {
          accession: string
          book_id: string
          created_at: string
          id: string
          status: Database["public"]["Enums"]["copy_status"]
        }
        Insert: {
          accession: string
          book_id: string
          created_at?: string
          id?: string
          status?: Database["public"]["Enums"]["copy_status"]
        }
        Update: {
          accession?: string
          book_id?: string
          created_at?: string
          id?: string
          status?: Database["public"]["Enums"]["copy_status"]
        }
        Relationships: [
          {
            foreignKeyName: "book_copies_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      books: {
        Row: {
          author: string
          barcode: string
          category: string | null
          class_level: string | null
          created_at: string
          id: string
          location: string
          price: number
          published_year: number | null
          source: string
          subject: string | null
          threshold: number
          title: string
        }
        Insert: {
          author?: string
          barcode: string
          category?: string | null
          class_level?: string | null
          created_at?: string
          id?: string
          location?: string
          price?: number
          published_year?: number | null
          source?: string
          subject?: string | null
          threshold?: number
          title: string
        }
        Update: {
          author?: string
          barcode?: string
          category?: string | null
          class_level?: string | null
          created_at?: string
          id?: string
          location?: string
          price?: number
          published_year?: number | null
          source?: string
          subject?: string | null
          threshold?: number
          title?: string
        }
        Relationships: []
      }
      holds: {
        Row: {
          book_id: string
          copy_id: string | null
          created_at: string
          expires_at: string | null
          id: string
          member_id: string
          ready_at: string | null
          status: Database["public"]["Enums"]["hold_status"]
        }
        Insert: {
          book_id: string
          copy_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          member_id: string
          ready_at?: string | null
          status?: Database["public"]["Enums"]["hold_status"]
        }
        Update: {
          book_id?: string
          copy_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          member_id?: string
          ready_at?: string | null
          status?: Database["public"]["Enums"]["hold_status"]
        }
        Relationships: [
          {
            foreignKeyName: "holds_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "holds_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: false
            referencedRelation: "book_copies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "holds_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      library_settings: {
        Row: {
          fine_per_day: number
          hold_percent: number
          hold_pickup_days: number
          id: number
          scarce_days: number
          staff_days: number
          staff_limit: number
          student_days: number
          student_limit: number
          updated_at: string
        }
        Insert: {
          fine_per_day?: number
          hold_percent?: number
          hold_pickup_days?: number
          id?: number
          scarce_days?: number
          staff_days?: number
          staff_limit?: number
          student_days?: number
          student_limit?: number
          updated_at?: string
        }
        Update: {
          fine_per_day?: number
          hold_percent?: number
          hold_pickup_days?: number
          id?: number
          scarce_days?: number
          staff_days?: number
          staff_limit?: number
          student_days?: number
          student_limit?: number
          updated_at?: string
        }
        Relationships: []
      }
      loans: {
        Row: {
          book_id: string
          copy_id: string
          due_at: string
          fine_amount: number
          fine_status: string
          id: string
          issued_at: string
          issued_by: string | null
          member_id: string
          override_note: string | null
          returned_at: string | null
        }
        Insert: {
          book_id: string
          copy_id: string
          due_at: string
          fine_amount?: number
          fine_status?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          member_id: string
          override_note?: string | null
          returned_at?: string | null
        }
        Update: {
          book_id?: string
          copy_id?: string
          due_at?: string
          fine_amount?: number
          fine_status?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          member_id?: string
          override_note?: string | null
          returned_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loans_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loans_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: false
            referencedRelation: "book_copies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loans_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          class_name: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          member_code: string
          member_type: Database["public"]["Enums"]["member_type"]
        }
        Insert: {
          active?: boolean
          class_name?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id: string
          member_code?: string
          member_type?: Database["public"]["Enums"]["member_type"]
        }
        Update: {
          active?: boolean
          class_name?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          member_code?: string
          member_type?: Database["public"]["Enums"]["member_type"]
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      allocate_holds: { Args: { _book: string }; Returns: undefined }
      book_availability: {
        Args: never
        Returns: {
          active_holds: number
          available: number
          book_id: string
          issued: number
          on_hold: number
          total: number
        }[]
      }
      cancel_hold: { Args: { _hold: string }; Returns: undefined }
      expire_holds: { Args: never; Returns: undefined }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_librarian: { Args: never; Returns: boolean }
      issue_book: {
        Args: {
          _copy_code: string
          _member_code: string
          _note?: string
          _override?: boolean
        }
        Returns: Json
      }
      member_limit: { Args: { _member: string }; Returns: number }
      place_hold: {
        Args: { _book: string; _member?: string }
        Returns: {
          book_id: string
          copy_id: string | null
          created_at: string
          expires_at: string | null
          id: string
          member_id: string
          ready_at: string | null
          status: Database["public"]["Enums"]["hold_status"]
        }
        SetofOptions: {
          from: "*"
          to: "holds"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      return_book: { Args: { _copy_code: string }; Returns: Json }
    }
    Enums: {
      app_role: "librarian" | "admin"
      copy_status:
        | "available"
        | "issued"
        | "on_hold"
        | "lost"
        | "damaged"
        | "withdrawn"
      hold_status: "waiting" | "ready" | "collected" | "expired" | "cancelled"
      member_type: "student" | "staff"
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
      app_role: ["librarian", "admin"],
      copy_status: [
        "available",
        "issued",
        "on_hold",
        "lost",
        "damaged",
        "withdrawn",
      ],
      hold_status: ["waiting", "ready", "collected", "expired", "cancelled"],
      member_type: ["student", "staff"],
    },
  },
} as const
