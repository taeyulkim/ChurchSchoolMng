export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          name: string
          role: 'admin' | 'teacher' | null
          department: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부' | null
          status: 'pending' | 'approved' | 'rejected' | 'deactivated' | null
          permissions: Json | null
          birth_date: string | null
          photo_path: string | null
          gender: 'male' | 'female' | null
          created_at: string | null
        }
        Insert: {
          id: string
          name: string
          role?: 'admin' | 'teacher' | null
          department?: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부' | null
          status?: 'pending' | 'approved' | 'rejected' | 'deactivated' | null
          permissions?: Json | null
          birth_date?: string | null
          photo_path?: string | null
          gender?: 'male' | 'female' | null
          created_at?: string | null
        }
        Update: {
          id?: string
          name?: string
          role?: 'admin' | 'teacher' | null
          department?: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부' | null
          status?: 'pending' | 'approved' | 'rejected' | 'deactivated' | null
          permissions?: Json | null
          birth_date?: string | null
          photo_path?: string | null
          gender?: 'male' | 'female' | null
          created_at?: string | null
        }
      }
      students: {
        Row: {
          id: number
          name: string
          gender: 'male' | 'female'
          department: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          birth_date: string | null
          school: string | null
          grade: string | null
          parent_name: string | null
          parent_contact: string | null
          total_talents: number | null
          qr_token: string | null
          is_active: boolean
          photo_path: string | null
          recorded_by: string | null
          created_at: string | null
          updated_at: string | null
        }
        Insert: {
          id?: number
          name: string
          gender: 'male' | 'female'
          department: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          birth_date?: string | null
          school?: string | null
          grade?: string | null
          parent_name?: string | null
          parent_contact?: string | null
          total_talents?: number | null
          qr_token?: string | null
          is_active?: boolean
          photo_path?: string | null
          recorded_by?: string | null
          created_at?: string | null
          updated_at?: string | null
        }
        Update: {
          id?: number
          name?: string
          gender?: 'male' | 'female'
          department?: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          birth_date?: string | null
          school?: string | null
          grade?: string | null
          parent_name?: string | null
          parent_contact?: string | null
          total_talents?: number | null
          qr_token?: string | null
          is_active?: boolean
          photo_path?: string | null
          recorded_by?: string | null
          created_at?: string | null
          updated_at?: string | null
        }
      }
      attendance: {
        Row: {
          id: number
          student_id: number | null
          attendance_date: string
          is_present: boolean | null
          recorded_by: string | null
          created_at: string | null
          talent_granted_at: string | null
        }
        Insert: {
          id?: number
          student_id?: number | null
          attendance_date: string
          is_present?: boolean | null
          recorded_by?: string | null
          created_at?: string | null
          talent_granted_at?: string | null
        }
        Update: {
          id?: number
          student_id?: number | null
          attendance_date?: string
          is_present?: boolean | null
          recorded_by?: string | null
          created_at?: string | null
          talent_granted_at?: string | null
        }
      }
      talent_transactions: {
        Row: {
          id: number
          student_id: number | null
          type: 'grant' | 'deduct'
          amount: number
          reason: string
          recorded_by: string | null
          created_at: string | null
          category: string | null
          corrects_id: number | null
        }
        Insert: {
          id?: number
          student_id?: number | null
          type: 'grant' | 'deduct'
          amount: number
          reason: string
          recorded_by?: string | null
          created_at?: string | null
          category?: string | null
          corrects_id?: number | null
        }
        Update: {
          id?: number
          student_id?: number | null
          type?: 'grant' | 'deduct'
          amount?: number
          reason?: string
          recorded_by?: string | null
          created_at?: string | null
          category?: string | null
          corrects_id?: number | null
        }
      }
      talent_rules: {
        Row: {
          category: string
          label: string
          amount: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          category: string
          label: string
          amount: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          category?: string
          label?: string
          amount?: number
          sort_order?: number
          updated_at?: string
        }
      }
      events: {
        Row: {
          id: number
          title: string
          event_date: string
          end_date: string | null
          location: string | null
          type: 'special' | 'meeting' | 'worship'
          department: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부' | null
          plan_kind: 'weekly' | 'event' | null
          plan_key: string | null
          created_at: string | null
        }
        Insert: {
          id?: number
          title: string
          event_date: string
          end_date?: string | null
          location?: string | null
          type: 'special' | 'meeting' | 'worship'
          department?: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부' | null
          plan_kind?: 'weekly' | 'event' | null
          plan_key?: string | null
          created_at?: string | null
        }
        Update: {
          id?: number
          title?: string
          event_date?: string
          end_date?: string | null
          location?: string | null
          type?: 'special' | 'meeting' | 'worship'
          department?: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부' | null
          plan_kind?: 'weekly' | 'event' | null
          plan_key?: string | null
          created_at?: string | null
        }
      }
      budget_transactions: {
        Row: {
          id: number
          transaction_date: string
          type: 'income' | 'expense'
          category: string
          description: string
          amount: number
          department: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          recorded_by: string | null
          created_at: string | null
        }
        Insert: {
          id?: number
          transaction_date: string
          type: 'income' | 'expense'
          category: string
          description: string
          amount: number
          department: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          recorded_by?: string | null
          created_at?: string | null
        }
        Update: {
          id?: number
          transaction_date?: string
          type?: 'income' | 'expense'
          category?: string
          description?: string
          amount?: number
          department?: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          recorded_by?: string | null
          created_at?: string | null
        }
      }
      items: {
        Row: {
          id: number
          name: string
          category: string
          quantity: number | null
          location: string | null
          status: 'good' | 'missing' | 'repair' | null
          department: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          created_at: string | null
          updated_at: string | null
        }
        Insert: {
          id?: number
          name: string
          category: string
          quantity?: number | null
          location?: string | null
          status?: 'good' | 'missing' | 'repair' | null
          department: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          created_at?: string | null
          updated_at?: string | null
        }
        Update: {
          id?: number
          name?: string
          category?: string
          quantity?: number | null
          location?: string | null
          status?: 'good' | 'missing' | 'repair' | null
          department?: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
          created_at?: string | null
          updated_at?: string | null
        }
      }
      counseling_records: {
        Row: {
          id: string
          student_id: number
          counselor_id: string | null
          counseling_date: string
          content: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          student_id: number
          counselor_id?: string | null
          counseling_date?: string
          content: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          student_id?: number
          counselor_id?: string | null
          counseling_date?: string
          content?: string
          created_at?: string
          updated_at?: string
        }
      }
      posts: {
        Row: {
          id: number
          title: string
          content: string
          file_path: string | null
          file_name: string | null
          author_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          title: string
          content: string
          file_path?: string | null
          file_name?: string | null
          author_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          title?: string
          content?: string
          file_path?: string | null
          file_name?: string | null
          author_id?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      class_groups: {
        Row: {
          id: number
          year: number
          department: '유치부' | '어린이부' | '청소년부'
          kind: 'class' | 'team'
          name: string
          sort_order: number
          teachers: { profile_id: string | null; name: string }[]
          created_at: string
        }
        Insert: {
          id?: number
          year: number
          department: '유치부' | '어린이부' | '청소년부'
          kind: 'class' | 'team'
          name: string
          sort_order?: number
          teachers?: { profile_id: string | null; name: string }[]
          created_at?: string
        }
        Update: {
          id?: number
          year?: number
          department?: '유치부' | '어린이부' | '청소년부'
          kind?: 'class' | 'team'
          name?: string
          sort_order?: number
          teachers?: { profile_id: string | null; name: string }[]
          created_at?: string
        }
      }
      class_group_members: {
        Row: {
          student_id: number
          year: number
          kind: 'class' | 'team'
          group_id: number
        }
        Insert: {
          student_id: number
          year: number
          kind: 'class' | 'team'
          group_id: number
        }
        Update: {
          student_id?: number
          year?: number
          kind?: 'class' | 'team'
          group_id?: number
        }
      }
      worship_duties: {
        Row: {
          id: number
          department: '유치부' | '어린이부' | '청소년부'
          duty_date: string
          role: 'prayer' | 'offering' | 'sermon' | 'benediction' | 'announcement'
          profile_id: string | null
          student_id: number | null
          name: string
          updated_at: string
        }
        Insert: {
          id?: number
          department: '유치부' | '어린이부' | '청소년부'
          duty_date: string
          role: 'prayer' | 'offering' | 'sermon' | 'benediction' | 'announcement'
          profile_id?: string | null
          student_id?: number | null
          name: string
          updated_at?: string
        }
        Update: {
          id?: number
          department?: '유치부' | '어린이부' | '청소년부'
          duty_date?: string
          role?: 'prayer' | 'offering' | 'sermon' | 'benediction' | 'announcement'
          profile_id?: string | null
          student_id?: number | null
          name?: string
          updated_at?: string
        }
      }
      weekly_plans: {
        Row: {
          id: number
          department: '유치부' | '어린이부' | '청소년부'
          plan_date: string
          start_time: string
          end_time: string | null
          season: string | null
          sermon_title: string
          scripture: string | null
          memory_verse: string | null
          level: string | null
          material: string | null
          note: string | null
          updated_at: string
        }
        Insert: {
          id?: number
          department: '유치부' | '어린이부' | '청소년부'
          plan_date: string
          start_time?: string
          end_time?: string | null
          season?: string | null
          sermon_title: string
          scripture?: string | null
          memory_verse?: string | null
          level?: string | null
          material?: string | null
          note?: string | null
          updated_at?: string
        }
        Update: {
          id?: number
          department?: '유치부' | '어린이부' | '청소년부'
          plan_date?: string
          start_time?: string
          end_time?: string | null
          season?: string | null
          sermon_title?: string
          scripture?: string | null
          memory_verse?: string | null
          level?: string | null
          material?: string | null
          note?: string | null
          updated_at?: string
        }
      }
      dp_rules: {
        Row: {
          code: string
          label: string
          min_points: number
          max_points: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          label: string
          min_points: number
          max_points: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          label?: string
          min_points?: number
          max_points?: number
          sort_order?: number
          updated_at?: string
        }
      }
      dp_transactions: {
        Row: {
          id: number
          student_id: number
          activity_date: string
          year: number
          code: string
          points: number
          kind: 'grant' | 'correct' | 'use'
          reason: string
          ref: string | null
          corrects_id: number | null
          recorded_by: string | null
          created_at: string
        }
        Insert: {
          id?: number
          student_id: number
          activity_date: string
          year?: number
          code: string
          points: number
          kind: 'grant' | 'correct' | 'use'
          reason: string
          ref?: string | null
          corrects_id?: number | null
          recorded_by?: string | null
          created_at?: string
        }
        Update: {
          id?: number
          student_id?: number
          activity_date?: string
          year?: number
          code?: string
          points?: number
          kind?: 'grant' | 'correct' | 'use'
          reason?: string
          ref?: string | null
          corrects_id?: number | null
          recorded_by?: string | null
          created_at?: string
        }
      }
      dp_missions: {
        Row: {
          student_id: number
          year: number
          level: number
          mission: 'A' | 'B' | 'C'
          track: 'basic' | 'challenger'
          completed_on: string
          recorded_by: string | null
        }
        Insert: {
          student_id: number
          year: number
          level: number
          mission: 'A' | 'B' | 'C'
          track: 'basic' | 'challenger'
          completed_on: string
          recorded_by?: string | null
        }
        Update: {
          student_id?: number
          year?: number
          level?: number
          mission?: 'A' | 'B' | 'C'
          track?: 'basic' | 'challenger'
          completed_on?: string
          recorded_by?: string | null
        }
      }
      dp_promotions: {
        Row: {
          student_id: number
          year: number
          level: number
          promoted_on: string
          recorded_by: string | null
        }
        Insert: {
          student_id: number
          year: number
          level: number
          promoted_on: string
          recorded_by?: string | null
        }
        Update: {
          student_id?: number
          year?: number
          level?: number
          promoted_on?: string
          recorded_by?: string | null
        }
      }
      export_keys: {
        Row: {
          id: number
          label: string
          key_hash: string
          created_by: string | null
          created_at: string
          last_used_at: string | null
          revoked_at: string | null
        }
        Insert: {
          id?: number
          label: string
          key_hash: string
          created_by?: string | null
          created_at?: string
          last_used_at?: string | null
          revoked_at?: string | null
        }
        Update: {
          id?: number
          label?: string
          key_hash?: string
          created_by?: string | null
          created_at?: string
          last_used_at?: string | null
          revoked_at?: string | null
        }
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      user_role: 'admin' | 'teacher'
      department_type: '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부'
      gender_type: 'male' | 'female'
      transaction_type: 'grant' | 'deduct'
      event_type: 'special' | 'meeting' | 'worship'
      budget_type: 'income' | 'expense'
      item_status: 'good' | 'missing' | 'repair'
      profile_status: 'pending' | 'approved' | 'rejected'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
