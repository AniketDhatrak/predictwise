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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      ai_usage_events: {
        Row: {
          client_session_id: string | null
          conversation_id: string | null
          created_at: string
          event_type: string
          id: string
          latency_ms: number
          model: string
          request_tokens: number
          response_tokens: number
          user_id: string | null
        }
        Insert: {
          client_session_id?: string | null
          conversation_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          latency_ms?: number
          model?: string
          request_tokens?: number
          response_tokens?: number
          user_id?: string | null
        }
        Update: {
          client_session_id?: string | null
          conversation_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          latency_ms?: number
          model?: string
          request_tokens?: number
          response_tokens?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_events_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_conversations: {
        Row: {
          client_session_id: string
          created_at: string
          id: string
          title: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          client_session_id: string
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          client_session_id?: string
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
        }
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      model_weights: {
        Row: {
          cumulative_error: number
          id: string
          last_updated: string
          model_name: string
          prediction_count: number
          symbol: string
          weight: number
        }
        Insert: {
          cumulative_error?: number
          id?: string
          last_updated?: string
          model_name: string
          prediction_count?: number
          symbol?: string
          weight?: number
        }
        Update: {
          cumulative_error?: number
          id?: string
          last_updated?: string
          model_name?: string
          prediction_count?: number
          symbol?: string
          weight?: number
        }
        Relationships: []
      }
      prediction_metrics: {
        Row: {
          avg_mae: number | null
          avg_mape: number | null
          avg_rmse: number | null
          best_model: string | null
          calculated_at: string
          id: string
          period: string
          symbol: string
          total_predictions: number
          worst_model: string | null
        }
        Insert: {
          avg_mae?: number | null
          avg_mape?: number | null
          avg_rmse?: number | null
          best_model?: string | null
          calculated_at?: string
          id?: string
          period?: string
          symbol: string
          total_predictions?: number
          worst_model?: string | null
        }
        Update: {
          avg_mae?: number | null
          avg_mape?: number | null
          avg_rmse?: number | null
          best_model?: string | null
          calculated_at?: string
          id?: string
          period?: string
          symbol?: string
          total_predictions?: number
          worst_model?: string | null
        }
        Relationships: []
      }
      predictions: {
        Row: {
          actual_price: number | null
          actual_recorded_at: string | null
          confidence: number | null
          created_at: string
          ensemble_weights: Json
          horizon_days: number
          id: string
          mae: number | null
          mape: number | null
          market_regime: string | null
          model_breakdown: Json
          predicted_at: string
          predicted_price: number
          signal: string | null
          symbol: string
        }
        Insert: {
          actual_price?: number | null
          actual_recorded_at?: string | null
          confidence?: number | null
          created_at?: string
          ensemble_weights?: Json
          horizon_days?: number
          id?: string
          mae?: number | null
          mape?: number | null
          market_regime?: string | null
          model_breakdown?: Json
          predicted_at?: string
          predicted_price: number
          signal?: string | null
          symbol: string
        }
        Update: {
          actual_price?: number | null
          actual_recorded_at?: string | null
          confidence?: number | null
          created_at?: string
          ensemble_weights?: Json
          horizon_days?: number
          id?: string
          mae?: number | null
          mape?: number | null
          market_regime?: string | null
          model_breakdown?: Json
          predicted_at?: string
          predicted_price?: number
          signal?: string | null
          symbol?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
